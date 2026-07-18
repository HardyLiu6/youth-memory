import assert from 'node:assert/strict'
import { mkdir, mkdtemp, symlink, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import {
  createReleaseEvidenceManifest,
  evaluateReleaseEvidence,
  readGitHead,
  renderReleaseEvidenceSummary,
} from './release-evidence-lib.mjs'

test('reads the full HEAD without spawning git in normal and linked worktrees', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'ym-git-head-'))
  const directRepository = path.join(root, 'direct')
  await mkdir(path.join(directRepository, '.git'), { recursive: true })
  await writeFile(path.join(directRepository, '.git', 'HEAD'), `${'1'.repeat(40)}\n`, 'utf8')
  assert.equal(await readGitHead(directRepository), '1'.repeat(40))

  const linkedRepository = path.join(root, 'linked')
  const commonGitDirectory = path.join(root, 'main.git')
  const worktreeGitDirectory = path.join(commonGitDirectory, 'worktrees', 'linked')
  await mkdir(linkedRepository, { recursive: true })
  await mkdir(worktreeGitDirectory, { recursive: true })
  await mkdir(path.join(commonGitDirectory, 'refs', 'heads', 'feature'), { recursive: true })
  await writeFile(path.join(linkedRepository, '.git'), `gitdir: ${worktreeGitDirectory}\n`, 'utf8')
  await writeFile(path.join(worktreeGitDirectory, 'HEAD'), 'ref: refs/heads/feature/release\n', 'utf8')
  await writeFile(path.join(worktreeGitDirectory, 'commondir'), '../..\n', 'utf8')
  await writeFile(path.join(commonGitDirectory, 'refs', 'heads', 'feature', 'release'), `${'2'.repeat(40)}\n`, 'utf8')
  assert.equal(await readGitHead(linkedRepository), '2'.repeat(40))
})

test('new evidence manifest is NOT_RUN and never inherits a passing result', async () => {
  const manifest = createReleaseEvidenceManifest({
    candidateSha: 'a'.repeat(40),
    environment: 'acceptance-local',
    owner: 'LJD',
    createdAt: '2026-07-18T00:00:00.000Z',
  })

  assert.equal(manifest.overallStatus, 'NOT_RUN')
  assert.ok(manifest.gates.length > 0)
  assert.ok(manifest.gates.every(gate => gate.status === 'NOT_RUN'))
  assert.ok(manifest.gates.every(gate => gate.exitCode === null))
  assert.ok(manifest.gates.every(gate => gate.rawEvidencePaths.length === 0))
  assert.deepEqual(manifest.defects, {
    S0: null,
    S1: null,
    S2: null,
    S3: null,
    unresolved: [],
  })
  const evaluation = await evaluateReleaseEvidence(manifest, {
    expectedSha: 'a'.repeat(40),
    artifactsRoot: os.tmpdir(),
  })
  assert.equal(evaluation.ok, false)
  assert.equal(evaluation.status, 'NOT_RUN')
})

test('PASS requires same SHA, environment, zero exit code, evidence file and complete ratio', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'ym-release-evidence-'))
  const candidateSha = 'b'.repeat(40)
  const releaseDir = path.join(root, 'release', candidateSha)
  await mkdir(releaseDir, { recursive: true })
  const logPath = path.join(releaseDir, 'gate.log')
  await writeFile(logPath, 'verified\n', 'utf8')

  const base = createReleaseEvidenceManifest({
    candidateSha,
    environment: 'acceptance-local',
    owner: 'LJD',
    createdAt: '2026-07-18T00:00:00.000Z',
  })
  base.overallStatus = 'PASS'
  base.buildId = 'candidate-1'
  base.defects = { S0: 0, S1: 0, S2: 0, S3: 0, unresolved: [] }
  base.dataEvidence = {
    backupAt: '2026-07-18T00:10:00.000Z',
    recoveryDurationSeconds: 60,
    recoveryPoint: 'acceptance-fixture-1',
    consistencyStatus: 'PASS',
  }
  base.release = {
    healthCheckStatus: 'PASS',
    deploymentSteps: ['按照候选编排启动'],
    rollbackTriggers: ['核心健康检查失败'],
    rollbackSteps: ['恢复上一个已验收镜像与演练备份'],
  }
  base.gates = base.gates.map(gate => ({
    ...gate,
    status: 'PASS',
    target: '1/1',
    actual: '1/1',
    command: 'safe-verification-command',
    exitCode: 0,
    numerator: 1,
    denominator: 1,
    rawEvidencePaths: [path.relative(root, logPath)],
  }))

  const passed = await evaluateReleaseEvidence(base, {
    expectedSha: candidateSha,
    artifactsRoot: root,
  })
  assert.equal(passed.ok, true)
  assert.deepEqual(passed.errors, [])

  const acceptedS2 = structuredClone(base)
  acceptedS2.defects = {
    S0: 0,
    S1: 0,
    S2: 1,
    S3: 0,
    unresolved: [{
      id: 'YM-17',
      severity: 'S2',
      impact: '非核心筛选需重新选择',
      mitigation: '保持默认筛选即可安全绕行',
      owner: 'LJD',
      dueAt: '2026-07-25T00:00:00.000Z',
    }],
  }
  assert.equal((await evaluateReleaseEvidence(acceptedS2, {
    expectedSha: candidateSha,
    artifactsRoot: root,
  })).ok, true)

  for (const [field, mutate] of [
    ['SHA', value => { value.candidateSha = 'c'.repeat(40) }],
    ['environment', value => { value.environment = '' }],
    ['exit code', value => { value.gates[0].exitCode = 1 }],
    ['raw evidence', value => { value.gates[0].rawEvidencePaths = [] }],
    ['numerator', value => { value.gates[0].numerator = null }],
    ['denominator', value => { value.gates[0].denominator = 0 }],
    ['build id', value => { value.buildId = 'NOT_SET' }],
    ['S0 defects', value => { value.defects.S0 = 1 }],
    ['S2 limit', value => { value.defects.S2 = 4 }],
    ['unresolved defect count', value => { value.defects.S2 = 1 }],
    ['unresolved defect detail', value => {
      value.defects.S2 = 1
      value.defects.unresolved = [{ id: 'YM-17', severity: 'S2' }]
    }],
    ['recovery evidence', value => { value.dataEvidence.consistencyStatus = 'NOT_RUN' }],
    ['rollback evidence', value => { value.release.rollbackSteps = [] }],
  ]) {
    const invalid = structuredClone(base)
    mutate(invalid)
    const result = await evaluateReleaseEvidence(invalid, {
      expectedSha: candidateSha,
      artifactsRoot: root,
    })
    assert.equal(result.ok, false, `${field} must block PASS`)
  }

  const escaped = structuredClone(base)
  const outsideLog = path.join(root, '..', 'outside.log')
  await writeFile(outsideLog, 'not acceptable\n', 'utf8')
  escaped.gates[0].rawEvidencePaths = [path.relative(root, outsideLog)]
  const escapedResult = await evaluateReleaseEvidence(escaped, {
    expectedSha: candidateSha,
    artifactsRoot: root,
  })
  assert.equal(escapedResult.ok, false)

  const symlinked = structuredClone(base)
  const linkPath = path.join(releaseDir, 'outside-link.log')
  await symlink(outsideLog, linkPath)
  symlinked.gates[0].rawEvidencePaths = [path.relative(root, linkPath)]
  const symlinkedResult = await evaluateReleaseEvidence(symlinked, {
    expectedSha: candidateSha,
    artifactsRoot: root,
  })
  assert.equal(symlinkedResult.ok, false)
})

test('summary is a redacted status index and does not inline raw log contents', () => {
  const manifest = createReleaseEvidenceManifest({
    candidateSha: 'd'.repeat(40),
    environment: 'acceptance-local',
    owner: 'LJD',
    createdAt: '2026-07-18T00:00:00.000Z',
  })
  manifest.gates[0].notes = 'Bearer secret-token password=hunter2'
  manifest.defects = {
    S0: 0,
    S1: 0,
    S2: 1,
    S3: 0,
    unresolved: [{
      id: 'YM-17',
      severity: 'S2',
      impact: '联系 private@example.test 处理',
      mitigation: '使用默认筛选',
      owner: 'LJD',
      dueAt: '2026-07-25T00:00:00.000Z',
    }],
  }
  const summary = renderReleaseEvidenceSummary(manifest)

  assert.match(summary, /NOT_RUN/u)
  assert.match(summary, /\.artifacts\/release/u)
  assert.match(summary, /YM-17/u)
  assert.match(summary, /使用默认筛选/u)
  assert.doesNotMatch(summary, /\| 0 \| 0 \| 0 \| 0 \| 0 \|/u)
  assert.doesNotMatch(summary, /private@example\.test/u)
  assert.doesNotMatch(summary, /secret-token|hunter2/u)
  assert.doesNotMatch(summary, /Bearer\s+/u)
})
