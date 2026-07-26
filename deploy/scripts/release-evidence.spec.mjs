import assert from 'node:assert/strict'
import { link, mkdir, mkdtemp, readFile, rename, symlink, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import {
  REQUIRED_GATES,
  createReleaseEvidenceManifest,
  evaluateReleaseEvidence,
  readGitHead,
  renderReleaseEvidenceSummary,
} from './release-evidence-lib.mjs'

const REQUIRED_GATE_IDS = [
  'CQ-01', 'CQ-02', 'CQ-03', 'CQ-04', 'CQ-05', 'CQ-06',
  'DQ-01', 'DQ-05',
  'API-01', 'API-02', 'API-03', 'API-04', 'API-05',
  'PF-01', 'PF-02', 'PF-03',
  'ST-04', 'ST-06',
  'SEC-01', 'SEC-02', 'SEC-03', 'SEC-04', 'SEC-05',
  'UX-01', 'UX-02', 'UX-03', 'UX-04',
]

test('release evidence template contains every G0/G1 gate from the quality standard', async () => {
  const standard = await readFile(new URL('../../docs/项目质量保证与验收标准.md', import.meta.url), 'utf8')
  const documentedGateIds = standard.split(/\r?\n/u).flatMap((line) => {
    const cells = line.split('|').map(cell => cell.trim()).filter(Boolean)
    if (!/^[A-Z]+-\d+$/u.test(cells[0] ?? '')) return []
    const level = cells.find(cell => /^G\d(?:\/G\d)?(?:；.*)?$/u.test(cell))
    return level && /(?:^|\/)G[01](?:\/|$|；)/u.test(level) ? [cells[0]] : []
  })
  assert.deepEqual(documentedGateIds, REQUIRED_GATE_IDS)
  assert.deepEqual(REQUIRED_GATES.map(([id]) => id), documentedGateIds)
})

test('reads the full HEAD without spawning git in normal and linked worktrees', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'ym-git-head-'))
  const directRepository = path.join(root, 'direct')
  await mkdir(path.join(directRepository, '.git'), { recursive: true })
  await writeFile(path.join(directRepository, '.git', 'HEAD'), `${'1'.repeat(40)}\n`, 'utf8')
  assert.equal(await readGitHead(directRepository), '1'.repeat(40))

  const sha256Repository = path.join(root, 'sha256-direct')
  await mkdir(path.join(sha256Repository, '.git'), { recursive: true })
  await writeFile(path.join(sha256Repository, '.git', 'HEAD'), `${'3'.repeat(64)}\n`, 'utf8')
  assert.equal(await readGitHead(sha256Repository), '3'.repeat(64))

  const invalidRepository = path.join(root, 'invalid-direct')
  await mkdir(path.join(invalidRepository, '.git'), { recursive: true })
  await writeFile(path.join(invalidRepository, '.git', 'HEAD'), `${'4'.repeat(63)}\n`, 'utf8')
  await assert.rejects(readGitHead(invalidRepository), /HEAD 不是完整提交号或有效引用/u)

  const symlinkRepository = path.join(root, 'symlink-head')
  await mkdir(path.join(symlinkRepository, '.git'), { recursive: true })
  await writeFile(path.join(symlinkRepository, 'actual-head'), `${'5'.repeat(40)}\n`, 'utf8')
  await symlink(path.join(symlinkRepository, 'actual-head'), path.join(symlinkRepository, '.git', 'HEAD'))
  await assert.rejects(readGitHead(symlinkRepository), /符号链接/u)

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

  const sha256Manifest = createReleaseEvidenceManifest({
    candidateSha: 'f'.repeat(64),
    environment: 'acceptance-local',
    owner: 'LJD',
    createdAt: '2026-07-18T00:00:00.000Z',
  })
  const sha256Evaluation = await evaluateReleaseEvidence(sha256Manifest, {
    expectedSha: 'f'.repeat(64),
    artifactsRoot: os.tmpdir(),
  })
  assert.ok(!sha256Evaluation.errors.some(error => error.includes('candidateSha 必须是完整提交号')))
})

test('formal release workflow keeps the same-SHA summary under ignored artifacts', async () => {
  const releaseGuide = await readFile(new URL('../../docs/release-evidence/README.md', import.meta.url), 'utf8')
  const qualityStandard = await readFile(new URL('../../docs/项目质量保证与验收标准.md', import.meta.url), 'utf8')
  const gitignore = await readFile(new URL('../../.gitignore', import.meta.url), 'utf8')
  const qualityReleaseSection = qualityStandard.slice(
    qualityStandard.indexOf('### 10.2 发布候选'),
    qualityStandard.indexOf('### 10.3 发布证据包最小字段'),
  )

  for (const document of [releaseGuide, qualityReleaseSection]) {
    assert.match(document, /--summary-root\s+\.artifacts\/release-summaries/u)
    assert.match(document, /--summary\s+\.artifacts\/release-summaries\/<完整SHA>\.md/u)
    assert.match(document, /工作树.*干净|干净.*工作树/su)
    assert.match(document, /tracked.*summary|受跟踪.*摘要|跟踪摘要/u)
  }
  assert.match(gitignore, /^\/\.artifacts\/$/mu)
  const initialize = qualityReleaseSection.indexOf('--summary-root .artifacts/release-summaries')
  const acceptance = qualityReleaseSection.indexOf('acceptance 环境')
  const verify = qualityReleaseSection.indexOf('--summary .artifacts/release-summaries/<完整SHA>.md')
  assert.ok(initialize >= 0 && initialize < acceptance && acceptance < verify)
})

test('PASS requires same SHA, environment, zero exit code, evidence file and complete ratio', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'ym-release-evidence-'))
  const candidateSha = 'b'.repeat(40)
  const releaseDir = path.join(root, 'release', candidateSha)
  await mkdir(releaseDir, { recursive: true })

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
  base.gates = await Promise.all(base.gates.map(async gate => {
    const logPath = path.join(releaseDir, 'gates', gate.id, 'gate.log')
    await mkdir(path.dirname(logPath), { recursive: true })
    await writeFile(logPath, `${gate.id} verified\n`, 'utf8')
    return {
      ...gate,
      status: 'PASS',
      target: '1/1',
      actual: '1/1',
      targetMet: true,
      command: 'safe-verification-command',
      exitCode: 0,
      numerator: 1,
      denominator: 1,
      rawEvidencePaths: [path.relative(root, logPath)],
    }
  }))

  const passed = await evaluateReleaseEvidence(base, {
    expectedSha: candidateSha,
    artifactsRoot: root,
  })
  assert.equal(passed.ok, true)
  assert.deepEqual(passed.errors, [])

  const firstPerformanceBaseline = structuredClone(base)
  const pf03 = firstPerformanceBaseline.gates.find(gate => gate.id === 'PF-03')
  Object.assign(pf03, {
    status: 'N/A',
    target: '同规格最近一次通过基线 P95 回退不超过 20%',
    actual: 'N/A: FIRST_BASELINE',
    reason: 'FIRST_BASELINE',
    baselineCandidateSha: null,
    regressionRatio: null,
    targetMet: null,
    numerator: null,
    denominator: null,
  })
  assert.equal((await evaluateReleaseEvidence(firstPerformanceBaseline, {
    expectedSha: candidateSha,
    artifactsRoot: root,
  })).ok, true)

  for (const [label, mutate] of [
    ['other gate N/A', value => {
      const api04 = value.gates.find(gate => gate.id === 'API-04')
      api04.status = 'N/A'
      api04.actual = 'N/A: FIRST_BASELINE'
      api04.targetMet = null
      api04.numerator = null
      api04.denominator = null
    }],
    ['PF-03 wrong N/A text', value => {
      value.gates.find(gate => gate.id === 'PF-03').actual = 'N/A'
    }],
    ['PF-03 wrong N/A target', value => {
      value.gates.find(gate => gate.id === 'PF-03').target = 'N/A'
    }],
    ['PF-03 wrong N/A reason', value => {
      value.gates.find(gate => gate.id === 'PF-03').reason = 'FIRST'
    }],
    ['PF-03 fake baseline candidate', value => {
      value.gates.find(gate => gate.id === 'PF-03').baselineCandidateSha = '1'.repeat(40)
    }],
    ['PF-03 fake regression ratio', value => {
      value.gates.find(gate => gate.id === 'PF-03').regressionRatio = 0
    }],
    ['PF-03 disguised N/A PASS', value => {
      const gate = value.gates.find(candidate => candidate.id === 'PF-03')
      gate.status = 'PASS'
      gate.actual = 'P95 regression=0.00%'
      gate.targetMet = true
      gate.numerator = 1
      gate.denominator = 1
    }],
    ['PF-03 fake ratio', value => {
      const gate = value.gates.find(candidate => candidate.id === 'PF-03')
      gate.numerator = 1
      gate.denominator = 1
    }],
    ['PF-03 missing evidence', value => {
      value.gates.find(gate => gate.id === 'PF-03').rawEvidencePaths = []
    }],
    ['PF-03 without PF-01 PASS', value => {
      value.gates.find(gate => gate.id === 'PF-01').status = 'FAIL'
    }],
    ['PF-03 without PF-02 PASS', value => {
      value.gates.find(gate => gate.id === 'PF-02').status = 'FAIL'
    }],
  ]) {
    const invalid = structuredClone(firstPerformanceBaseline)
    mutate(invalid)
    assert.equal((await evaluateReleaseEvidence(invalid, {
      expectedSha: candidateSha,
      artifactsRoot: root,
    })).ok, false, label)
  }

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
    ['zero of thirteen', value => {
      value.gates[0].actual = '0/13'
      value.gates[0].numerator = 0
      value.gates[0].denominator = 13
    }],
    ['incomplete ratio', value => {
      value.gates[0].actual = '12/13'
      value.gates[0].numerator = 12
      value.gates[0].denominator = 13
    }],
    ['actual ratio mismatch', value => { value.gates[0].actual = '0/13' }],
    ['bare zero actual', value => { value.gates[0].actual = '0' }],
    ['target not met', value => { value.gates[0].targetMet = false }],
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

  const missingGate = structuredClone(base)
  missingGate.gates = missingGate.gates.filter(gate => gate.id !== 'API-05')
  assert.equal((await evaluateReleaseEvidence(missingGate, {
    expectedSha: candidateSha,
    artifactsRoot: root,
  })).ok, false)

  const reusedEvidence = structuredClone(base)
  reusedEvidence.gates[1].rawEvidencePaths = reusedEvidence.gates[0].rawEvidencePaths
  const reusedResult = await evaluateReleaseEvidence(reusedEvidence, {
    expectedSha: candidateSha,
    artifactsRoot: root,
  })
  assert.equal(reusedResult.ok, false)
  assert.ok(reusedResult.errors.some(error => error.includes('门禁专属目录')))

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
  const linkPath = path.join(releaseDir, 'gates', base.gates[0].id, 'outside-link.log')
  await mkdir(path.dirname(linkPath), { recursive: true })
  await symlink(outsideLog, linkPath)
  symlinked.gates[0].rawEvidencePaths = [path.relative(root, linkPath)]
  const symlinkedResult = await evaluateReleaseEvidence(symlinked, {
    expectedSha: candidateSha,
    artifactsRoot: root,
  })
  assert.equal(symlinkedResult.ok, false)

  const crossGate = structuredClone(base)
  const otherGateLog = path.join(releaseDir, 'gates', base.gates[1].id, 'gate.log')
  const crossGateLink = path.join(releaseDir, 'gates', base.gates[0].id, 'cross-gate-link.log')
  await symlink(otherGateLog, crossGateLink)
  crossGate.gates[0].rawEvidencePaths = [path.relative(root, crossGateLink)]
  const crossGateResult = await evaluateReleaseEvidence(crossGate, {
    expectedSha: candidateSha,
    artifactsRoot: root,
  })
  assert.equal(crossGateResult.ok, false)
  assert.ok(crossGateResult.errors.some(error => error.includes('实际文件') && error.includes('门禁专属目录')))

  const crossGateHardLinked = structuredClone(base)
  const crossGateHardLink = path.join(releaseDir, 'gates', base.gates[0].id, 'cross-gate-hard-link.log')
  await link(otherGateLog, crossGateHardLink)
  crossGateHardLinked.gates[0].rawEvidencePaths = [path.relative(root, crossGateHardLink)]
  const crossGateHardLinkedResult = await evaluateReleaseEvidence(crossGateHardLinked, {
    expectedSha: candidateSha,
    artifactsRoot: root,
  })
  assert.equal(crossGateHardLinkedResult.ok, false)
  assert.ok(crossGateHardLinkedResult.errors.some(error => error.includes('硬链接')))

  const symlinkedGateRoot = structuredClone(base)
  const originalGateRoot = path.join(releaseDir, 'gates', base.gates[0].id)
  const replacedGateRoot = `${originalGateRoot}-original`
  await rename(originalGateRoot, replacedGateRoot)
  await symlink(path.join(releaseDir, 'gates', base.gates[1].id), originalGateRoot, 'dir')
  symlinkedGateRoot.gates[0].rawEvidencePaths = [path.join(
    'release', candidateSha, 'gates', base.gates[0].id, 'gate.log',
  )]
  const symlinkedGateRootResult = await evaluateReleaseEvidence(symlinkedGateRoot, {
    expectedSha: candidateSha,
    artifactsRoot: root,
  })
  assert.equal(symlinkedGateRootResult.ok, false)
  assert.ok(symlinkedGateRootResult.errors.some(error => error.includes('门禁根目录')))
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
