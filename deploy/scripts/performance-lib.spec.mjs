import assert from 'node:assert/strict'
import { access, link, mkdir, mkdtemp, readFile, stat, symlink, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

import * as performanceModule from './performance-lib.mjs'

import {
  FIRST_BASELINE_ACTUAL,
  PERFORMANCE_BASELINE_DIRECTORY,
  PERFORMANCE_PRIVACY_POLICY_VERSION,
  assertStablePerformanceInputs,
  buildOperation,
  createConfigFingerprint,
  evaluatePerformanceMetrics,
  evaluatePf03,
  hasPriorComparableCandidate,
  normalizePerformanceConfig,
  parsePerformanceArgs,
  performOperation,
  performanceWriterEmail,
  publishPerformanceArtifacts,
  readPriorPerformanceReports,
  readSafeRepositoryFile,
  selectComparisonBaseline,
  summarizeSamples,
  validatePerformanceReport,
} from './performance-lib.mjs'

const candidateSha = 'a'.repeat(40)
const endpointAttemptCounts = Object.freeze({
  'profile-read': 2400,
  'directory-page': 2400,
  'food-map-cities': 2400,
  'food-map-members': 2400,
  'food-map-me': 1200,
  'profile-write': 600,
  'food-map-write': 600,
})

function passingEndpoint(attemptedRequests) {
  return {
    attemptedRequests,
    validRequests: attemptedRequests,
    p50Ms: 40,
    p95Ms: 100,
    p99Ms: 180,
    successful2xx: attemptedRequests,
    http4xx: 0,
    timeouts: 0,
    transportErrors: 0,
    unexpected5xx: 0,
    otherHttp: 0,
    unexpectedFailures: 0,
    businessAssertionFailures: 0,
  }
}

async function baselineConfig() {
  const source = await readFile(
    path.resolve(import.meta.dirname, '../../config/performance/p0-baseline.json'),
    'utf8',
  )
  return normalizePerformanceConfig(JSON.parse(source), 'baseline')
}

function passingReport(overrides = {}) {
  return {
    schemaVersion: 1,
    reportId: '20260718T010203000Z-aaaaaaaaaaaa',
    mode: 'baseline',
    evidenceEligible: true,
    candidateSha,
    startedAt: '2026-07-18T01:02:03.000Z',
    completedAt: '2026-07-18T01:12:03.000Z',
    elapsedSeconds: 600,
    measuredWallSeconds: 600.25,
    configFingerprint: 'b'.repeat(64),
    scriptHashes: {
      runner: 'c'.repeat(64),
      library: 'd'.repeat(64),
      seedSql: 'e'.repeat(64),
      config: 'f'.repeat(64),
    },
    workload: {
      activeUsers: 1000,
      writerAccounts: 20,
      pageSize: 20,
      warmupSeconds: 120,
      durationSeconds: 600,
      concurrency: 20,
      readWeight: 9,
      writeWeight: 1,
      requestTimeoutMs: 5000,
    },
    environment: {
      cpu: { model: 'test cpu', logicalCores: 8 },
      memory: { totalBytes: 16_000_000_000, freeBytesAtStart: 8_000_000_000 },
      nodeVersion: 'v20.19.0',
      platform: 'linux-x64',
      jvmArguments: '-Xms256m -Xmx512m',
      databaseState: 'fresh acceptance seed; Flyway V1-V4; PostgreSQL 16',
      cacheState: 'cold application cache before warmup',
      timeZone: 'Asia/Shanghai',
    },
    datasetAssertions: {
      expectedActiveUsers: 1000,
      authenticatedWriterAccounts: 20,
      independentWriterAccounts: 20,
      observedDirectoryTotal: 1000,
      observedPageSize: 20,
      status: 'PASS',
    },
    metrics: {
      attemptedRequests: 12000,
      validRequests: 12000,
      readRequests: 10800,
      writeRequests: 1200,
      p95Ms: 100,
      p99Ms: 180,
      successful2xx: 12000,
      http4xx: 0,
      timeouts: 0,
      transportErrors: 0,
      unexpected5xx: 0,
      otherHttp: 0,
      unexpectedFailures: 0,
      unexpectedFailureRate: 0,
      businessAssertionFailures: 0,
      latencyResolutionMs: 1,
      latencyOverflowBucketMs: 5001,
      endpoints: Object.fromEntries(Object.entries(endpointAttemptCounts)
        .map(([endpointId, attemptedRequests]) => [endpointId, passingEndpoint(attemptedRequests)])),
    },
    gates: {
      API04: { status: 'PASS', actual: '0.0000% (0/12000)', target: '<1%' },
      PF01: { status: 'PASS', actual: 'P95=100.00ms; P99=180.00ms', target: 'P95<=800ms; P99<=1500ms' },
      PF02: { status: 'PASS', actual: 'failure=0.0000%; assertions=0', target: 'failure<1%; assertions=0' },
      PF03: {
        status: 'N/A',
        actual: FIRST_BASELINE_ACTUAL,
        target: 'same-fingerprint P95 regression<=20%',
        reason: 'FIRST_BASELINE',
        baselineCandidateSha: null,
        baselineReportId: null,
        regressionRatio: null,
        targetMet: null,
        numerator: null,
        denominator: null,
        fastException: { applied: false, reason: null },
      },
    },
    ...overrides,
  }
}

test('formal baseline config fixes the complete P0 load shape', async () => {
  const config = await baselineConfig()

  assert.deepEqual(config.dataset, {
    activeUsers: 1000,
    writerAccounts: 20,
    pageSize: 20,
  })
  assert.deepEqual(config.load, {
    warmupSeconds: 120,
    durationSeconds: 600,
    concurrency: 20,
    readWeight: 9,
    writeWeight: 1,
    requestTimeoutMs: 5000,
  })
  assert.deepEqual(config.thresholds, {
    p95Ms: 800,
    p99Ms: 1500,
    unexpectedFailureRate: 0.01,
    regressionLimit: 0.2,
    fastExceptionP95Ms: 400,
    fastExceptionP99Ms: 750,
  })
  assert.match(createConfigFingerprint(config), /^[0-9a-f]{64}$/u)

  const drifted = structuredClone(config)
  drifted.load.durationSeconds = 599
  assert.throws(
    () => normalizePerformanceConfig(drifted, 'baseline'),
    /durationSeconds must be exactly 600/u,
  )

  const timeoutDrift = structuredClone(config)
  timeoutDrift.load.requestTimeoutMs = 1
  assert.throws(
    () => normalizePerformanceConfig(timeoutDrift, 'baseline'),
    /requestTimeoutMs must be exactly 5000/u,
  )
})

test('fixed histogram keeps bounded storage and computes conservative nearest-rank milliseconds', async () => {
  const config = await baselineConfig()
  const accumulator = performanceModule.createPerformanceAccumulator(config)
  const sample = (elapsedMs, endpointId = 'profile-read') => ({
    endpointId,
    kind: 'read',
    elapsedMs,
    httpStatus: 200,
    timeout: false,
    transportError: false,
    unexpected5xx: false,
    businessAssertionFailure: false,
  })

  for (let index = 0; index < 100_000; index += 1) accumulator.add(sample(100.1))
  accumulator.add(sample(100.9))
  accumulator.add(sample(6_000))
  const metrics = accumulator.summarize()

  assert.equal(accumulator.histogramBucketCount, 5002)
  assert.equal(metrics.attemptedRequests, 100_002)
  assert.equal(metrics.p95Ms, 101)
  assert.equal(metrics.p99Ms, 101)
  assert.equal(metrics.latencyResolutionMs, 1)
  assert.equal(metrics.latencyOverflowBucketMs, 5001)
  assert.equal(metrics.endpoints['profile-read'].p95Ms, 101)
})

test('versioned seed reuses the isolated admin hash without handling plaintext and asserts exactly 1000 ACTIVE users', async () => {
  const sql = await readFile(
    path.resolve(import.meta.dirname, '../performance/p0-baseline.sql'),
    'utf8',
  )

  assert.match(sql, /SELECT\s+password_hash[\s\S]+role\s*=\s*'ADMIN'/u)
  assert.match(sql, /generate_series\(1,\s*1000\)/u)
  assert.match(sql, /md5\('ym-p0-performance-user-'\s*\|\|\s*seed_no\)/u)
  assert.match(sql, /account_status\s*=\s*'ACTIVE'/u)
  assert.match(sql, /synthetic_active_users\s*<>\s*1000/u)
  assert.match(sql, /writer_accounts\s*<>\s*20/u)
  assert.match(sql, /current_database\(\)\s*!~\s*'\^youth_memory_acc_\[0-9a-f\]\{8\}_\[0-9a-f\]\+\$'/u)
  assert.match(sql, /UPDATE\s+food_map_profile_tags[\s\S]+id\s*<>\s*md5\('ym-p0-performance-tag-'/u)
  assert.doesNotMatch(sql, /\\getenv|crypt\(|performance_password|password\s*:\s*['"]/u)
  const foodMapProperties = await readFile(
    path.resolve(import.meta.dirname, '../../backend/src/main/java/com/youthmemory/modules/foodmap/config/FoodMapProperties.java'),
    'utf8',
  )
  const backendVersion = foodMapProperties.match(/DEFAULT_VERSION\s*=\s*"([^"]+)"/u)?.[1]
  assert.equal(PERFORMANCE_PRIVACY_POLICY_VERSION, backendVersion)
  assert.match(sql, new RegExp(`'${PERFORMANCE_PRIVACY_POLICY_VERSION}'`, 'u'))
  assert.equal(performanceWriterEmail(0), 'ym-p0-perf-writer-01@performance.invalid')
  assert.equal(performanceWriterEmail(19), 'ym-p0-perf-writer-20@performance.invalid')
  assert.throws(() => performanceWriterEmail(20), /writer index/u)
})

test('operation plan is deterministic, uses page size 20, and has an exact 9:1 cycle', async () => {
  const config = await baselineConfig()
  const operations = Array.from({ length: 200 }, (_, index) => buildOperation({
    sequence: index,
    workerIndex: index % 20,
    config,
  }))

  assert.equal(operations.filter(operation => operation.kind === 'read').length, 180)
  assert.equal(operations.filter(operation => operation.kind === 'write').length, 20)
  assert.ok(operations.filter(operation => operation.kind === 'write')
    .every(operation => operation.writerIndex >= 0 && operation.writerIndex < 20))
  assert.ok(operations.filter(operation => operation.id.includes('directory') || operation.id.includes('members'))
    .every(operation => operation.path.includes('pageSize=20')))
  assert.deepEqual(buildOperation({ sequence: 9, workerIndex: 3, config }),
    buildOperation({ sequence: 9, workerIndex: 3, config }))
})

test('response-body timeout and stream disconnect remain transport classifications, while invalid JSON is a business assertion', async () => {
  const config = await baselineConfig()
  const operation = buildOperation({ sequence: 0, workerIndex: 0, config })
  const responseWithBodyError = name => async () => ({
    status: 200,
    async json() {
      const error = new Error(`${name} while reading response body`)
      error.name = name
      throw error
    },
  })

  for (const name of ['AbortError', 'TimeoutError']) {
    const sample = await performOperation('http://127.0.0.1:18080', 'token', operation, config, {
      fetchImpl: responseWithBodyError(name),
    })
    assert.equal(sample.httpStatus, null, name)
    assert.equal(sample.timeout, true, name)
    assert.equal(sample.transportError, false, name)
    assert.equal(sample.businessAssertionFailure, false, name)
  }

  const disconnected = await performOperation('http://127.0.0.1:18080', 'token', operation, config, {
    fetchImpl: responseWithBodyError('TypeError'),
  })
  assert.equal(disconnected.httpStatus, null)
  assert.equal(disconnected.timeout, false)
  assert.equal(disconnected.transportError, true)
  assert.equal(disconnected.businessAssertionFailure, true)

  const invalidJson = await performOperation('http://127.0.0.1:18080', 'token', operation, config, {
    fetchImpl: responseWithBodyError('SyntaxError'),
  })
  assert.equal(invalidJson.timeout, false)
  assert.equal(invalidJson.transportError, false)
  assert.equal(invalidJson.businessAssertionFailure, true)
})

test('sample summary reports union failures, business assertions, percentiles, and endpoints', () => {
  const samples = [
    { endpointId: 'profile-read', kind: 'read', elapsedMs: 100, httpStatus: 200, timeout: false, transportError: false, unexpected5xx: false, businessAssertionFailure: false },
    { endpointId: 'profile-read', kind: 'read', elapsedMs: 200, httpStatus: 500, timeout: false, transportError: false, unexpected5xx: true, businessAssertionFailure: false },
    { endpointId: 'profile-write', kind: 'write', elapsedMs: 300, httpStatus: null, timeout: true, transportError: false, unexpected5xx: false, businessAssertionFailure: false },
    { endpointId: 'profile-write', kind: 'write', elapsedMs: 400, httpStatus: 400, timeout: false, transportError: false, unexpected5xx: false, businessAssertionFailure: true },
    { endpointId: 'profile-write', kind: 'write', elapsedMs: 500, httpStatus: null, timeout: false, transportError: true, unexpected5xx: false, businessAssertionFailure: true },
  ]

  const metrics = summarizeSamples(samples)

  assert.equal(metrics.attemptedRequests, 5)
  assert.equal(metrics.validRequests, 4)
  assert.equal(metrics.readRequests, 2)
  assert.equal(metrics.writeRequests, 3)
  assert.equal(metrics.p95Ms, 400)
  assert.equal(metrics.p99Ms, 400)
  assert.equal(metrics.successful2xx, 1)
  assert.equal(metrics.http4xx, 1)
  assert.equal(metrics.timeouts, 1)
  assert.equal(metrics.transportErrors, 1)
  assert.equal(metrics.unexpected5xx, 1)
  assert.equal(metrics.otherHttp, 0)
  assert.equal(metrics.unexpectedFailures, 2)
  assert.equal(metrics.unexpectedFailureRate, 0.5)
  assert.equal(metrics.businessAssertionFailures, 2)
  assert.equal(metrics.endpoints['profile-read'].validRequests, 2)
  assert.equal(metrics.endpoints['profile-write'].p99Ms, 400)
})

test('PF-01, PF-02 and API-04 use the documented thresholds and valid-request denominator', async () => {
  const config = await baselineConfig()
  const pass = evaluatePerformanceMetrics({
    validRequests: 1000,
    p95Ms: 800,
    p99Ms: 1500,
    unexpectedFailures: 9,
    unexpectedFailureRate: 0.009,
    businessAssertionFailures: 0,
  }, config)
  assert.equal(pass.PF01.status, 'PASS')
  assert.equal(pass.PF02.status, 'PASS')
  assert.equal(pass.API04.status, 'PASS')

  const fail = evaluatePerformanceMetrics({
    validRequests: 1000,
    p95Ms: 801,
    p99Ms: 1501,
    unexpectedFailures: 10,
    unexpectedFailureRate: 0.01,
    businessAssertionFailures: 1,
  }, config)
  assert.equal(fail.PF01.status, 'FAIL')
  assert.equal(fail.PF02.status, 'FAIL')
  assert.equal(fail.API04.status, 'FAIL')

  const transportMustNotDilute = evaluatePerformanceMetrics({
    attemptedRequests: 1000,
    validRequests: 999,
    p95Ms: 100,
    p99Ms: 180,
    unexpectedFailures: 0,
    transportErrors: 1,
    businessAssertionFailures: 1,
  }, config)
  assert.equal(transportMustNotDilute.API04.status, 'PASS')
  assert.equal(transportMustNotDilute.API04.actual, '0.0000% (0/999)')
  assert.equal(transportMustNotDilute.PF02.status, 'FAIL')
})

test('formal inputs reject symlinks and candidate or script drift', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'ym-performance-input-'))
  await mkdir(path.join(root, 'config'), { recursive: true })
  await writeFile(path.join(root, 'real.json'), '{}', 'utf8')
  await symlink(path.join(root, 'real.json'), path.join(root, 'config', 'linked.json'))
  await assert.rejects(
    readSafeRepositoryFile(root, 'config/linked.json'),
    /symbolic link/u,
  )

  const hashes = { runner: 'a'.repeat(64), library: 'b'.repeat(64) }
  assert.doesNotThrow(() => assertStablePerformanceInputs({
    startCandidateSha: '1'.repeat(40),
    endCandidateSha: '1'.repeat(40),
    startHashes: hashes,
    endHashes: { ...hashes },
  }))
  assert.throws(() => assertStablePerformanceInputs({
    startCandidateSha: '1'.repeat(40),
    endCandidateSha: '2'.repeat(40),
    startHashes: hashes,
    endHashes: { ...hashes },
  }), /candidate changed/u)
  assert.throws(() => assertStablePerformanceInputs({
    startCandidateSha: '1'.repeat(40),
    endCandidateSha: '1'.repeat(40),
    startHashes: hashes,
    endHashes: { ...hashes, runner: 'c'.repeat(64) },
  }), /input changed/u)
})

test('formal baseline history uses the fixed directory and rejects a symlink in any ancestor', async () => {
  const baselineArgs = [
    '--mode', 'baseline',
    '--base-url', 'http://127.0.0.1:18080',
    '--jvm-arguments', '-Xmx512m',
    '--database-state', 'fresh acceptance database',
    '--cache-state', 'cold before warmup',
    '--release-evidence-root', `.artifacts/release/${candidateSha}`,
  ]
  assert.equal(parsePerformanceArgs(baselineArgs).baselineDirectory, PERFORMANCE_BASELINE_DIRECTORY)
  assert.equal(parsePerformanceArgs([
    ...baselineArgs,
    '--baseline-dir', PERFORMANCE_BASELINE_DIRECTORY,
  ]).baselineDirectory, PERFORMANCE_BASELINE_DIRECTORY)
  assert.throws(
    () => parsePerformanceArgs([...baselineArgs, '--baseline-dir', '.artifacts/performance/other']),
    /baseline directory must be exactly/u,
  )
  assert.throws(
    () => parsePerformanceArgs([...baselineArgs, '--baseline-dir', './.artifacts/performance/baselines']),
    /baseline directory must be exactly/u,
  )

  const root = await mkdtemp(path.join(os.tmpdir(), 'ym-performance-baseline-dir-'))
  const outside = await mkdtemp(path.join(os.tmpdir(), 'ym-performance-baseline-outside-'))
  await mkdir(path.join(root, '.artifacts'))
  await symlink(outside, path.join(root, '.artifacts', 'performance'), 'dir')
  await assert.rejects(readPriorPerformanceReports(root), /symbolic link/u)
})

test('formal baseline history rejects hard links and bounded-file/count abuse', async () => {
  const hardLinkRoot = await mkdtemp(path.join(os.tmpdir(), 'ym-performance-hardlink-'))
  const hardLinkDirectory = path.join(hardLinkRoot, PERFORMANCE_BASELINE_DIRECTORY)
  await mkdir(hardLinkDirectory, { recursive: true })
  const outside = path.join(hardLinkRoot, 'outside.json')
  await writeFile(outside, '{}', 'utf8')
  await link(outside, path.join(hardLinkDirectory, 'linked.json'))
  await assert.rejects(readPriorPerformanceReports(hardLinkRoot), /hard link|link count/u)

  const oversizedRoot = await mkdtemp(path.join(os.tmpdir(), 'ym-performance-oversized-'))
  const oversizedDirectory = path.join(oversizedRoot, PERFORMANCE_BASELINE_DIRECTORY)
  await mkdir(oversizedDirectory, { recursive: true })
  await writeFile(path.join(oversizedDirectory, 'large.json'), Buffer.alloc(5 * 1024 * 1024 + 1, 0x20))
  await assert.rejects(readPriorPerformanceReports(oversizedRoot), /5 MiB|size limit/u)

  const crowdedRoot = await mkdtemp(path.join(os.tmpdir(), 'ym-performance-crowded-'))
  const crowdedDirectory = path.join(crowdedRoot, PERFORMANCE_BASELINE_DIRECTORY)
  await mkdir(crowdedDirectory, { recursive: true })
  await Promise.all(Array.from({ length: 101 }, (_, index) => writeFile(
    path.join(crowdedDirectory, `${String(index).padStart(3, '0')}.json`),
    '{}',
    'utf8',
  )))
  await assert.rejects(readPriorPerformanceReports(crowdedRoot), /100 files|file count/u)
})

test('candidate input snapshot hashes Git blobs and rejects worktree drift', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'ym-performance-candidate-inputs-'))
  const paths = {
    runner: 'deploy/scripts/run-performance-baseline.mjs',
    library: 'deploy/scripts/performance-lib.mjs',
    seedSql: 'deploy/performance/p0-baseline.sql',
    config: 'config/performance/p0-baseline.json',
  }
  const blobs = new Map()
  for (const [name, relativePath] of Object.entries(paths)) {
    const absolute = path.join(root, relativePath)
    await mkdir(path.dirname(absolute), { recursive: true })
    const bytes = Buffer.from(`${name}-candidate\n`)
    blobs.set(relativePath, bytes)
    await writeFile(absolute, bytes)
  }
  const calls = []
  const gitShow = async ({ repositoryRoot, candidateSha: sha, relativePath }) => {
    calls.push({ repositoryRoot, sha, relativePath })
    return blobs.get(relativePath)
  }

  const snapshot = await performanceModule.readCandidatePerformanceInputs({
    repositoryRoot: root,
    candidateSha,
    configPath: paths.config,
    gitShow,
  })
  assert.deepEqual(Object.keys(snapshot.hashes).sort(), Object.keys(paths).sort())
  assert.equal(snapshot.contents.config.toString('utf8'), 'config-candidate\n')
  assert.deepEqual(calls.map(call => call.relativePath).sort(), Object.values(paths).sort())

  await writeFile(path.join(root, paths.config), 'dirty-worktree\n', 'utf8')
  await assert.rejects(performanceModule.readCandidatePerformanceInputs({
    repositoryRoot: root,
    candidateSha,
    configPath: paths.config,
    gitShow,
  }), /does not match candidate Git blob/u)
})

test('performance publication preserves an invalid run but never publishes baseline or gates', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'ym-performance-publish-invalid-'))
  const runPath = '.artifacts/performance/runs/invalid.json'
  const archivePath = `${PERFORMANCE_BASELINE_DIRECTORY}/invalid.json`
  const evidencePaths = ['API-04', 'PF-01', 'PF-02', 'PF-03']
    .map(gateId => `.artifacts/release/${candidateSha}/gates/${gateId}/invalid.json`)

  await assert.rejects(publishPerformanceArtifacts({
    repositoryRoot: root,
    report: { reportId: 'invalid' },
    runPath,
    archivePath,
    evidencePaths,
    validationErrors: ['PF01 must PASS'],
  }), /formal performance report validation failed/u)

  assert.deepEqual(JSON.parse(await readFile(path.join(root, runPath), 'utf8')), { reportId: 'invalid' })
  assert.equal((await stat(path.join(root, runPath))).mode & 0o777, 0o600)
  await assert.rejects(access(path.join(root, archivePath)))
  for (const evidencePath of evidencePaths) await assert.rejects(access(path.join(root, evidencePath)))
})

test('performance publication preflights every target and rolls archive plus four gates back as one unit', async () => {
  const successfulRoot = await mkdtemp(path.join(os.tmpdir(), 'ym-performance-publish-success-'))
  const runPath = '.artifacts/performance/runs/success.json'
  const archivePath = `${PERFORMANCE_BASELINE_DIRECTORY}/success.json`
  const evidencePaths = ['API-04', 'PF-01', 'PF-02', 'PF-03']
    .map(gateId => `.artifacts/release/${candidateSha}/gates/${gateId}/success.json`)
  const published = await publishPerformanceArtifacts({
    repositoryRoot: successfulRoot,
    report: { reportId: 'success' },
    runPath,
    archivePath,
    evidencePaths,
    validationErrors: [],
  })
  assert.deepEqual(published, { runPath, archivePath, evidencePaths })
  for (const target of [runPath, archivePath, ...evidencePaths]) {
    assert.deepEqual(JSON.parse(await readFile(path.join(successfulRoot, target), 'utf8')), { reportId: 'success' })
    assert.equal((await stat(path.join(successfulRoot, target))).mode & 0o777, 0o600)
  }

  const conflictRoot = await mkdtemp(path.join(os.tmpdir(), 'ym-performance-publish-conflict-'))
  await mkdir(path.join(conflictRoot, path.dirname(evidencePaths[2])), { recursive: true })
  await writeFile(path.join(conflictRoot, evidencePaths[2]), 'existing\n', 'utf8')
  await assert.rejects(publishPerformanceArtifacts({
    repositoryRoot: conflictRoot,
    report: { reportId: 'conflict' },
    runPath,
    archivePath,
    evidencePaths,
    validationErrors: [],
  }), /already exists/u)
  await assert.rejects(access(path.join(conflictRoot, runPath)))
  assert.equal(await readFile(path.join(conflictRoot, evidencePaths[2]), 'utf8'), 'existing\n')

  const rollbackRoot = await mkdtemp(path.join(os.tmpdir(), 'ym-performance-publish-rollback-'))
  let publications = 0
  await assert.rejects(publishPerformanceArtifacts({
    repositoryRoot: rollbackRoot,
    report: { reportId: 'rollback' },
    runPath,
    archivePath,
    evidencePaths,
    validationErrors: [],
    linkFile: async (source, target) => {
      publications += 1
      if (publications === 4) throw new Error('injected gate publication failure')
      const { link } = await import('node:fs/promises')
      await link(source, target)
    },
  }), /injected gate publication failure/u)
  assert.deepEqual(JSON.parse(await readFile(path.join(rollbackRoot, runPath), 'utf8')), { reportId: 'rollback' })
  await assert.rejects(access(path.join(rollbackRoot, archivePath)))
  for (const evidencePath of evidencePaths) await assert.rejects(access(path.join(rollbackRoot, evidencePath)))
})

test('comparison selects the latest qualified prior candidate with the same fingerprint', () => {
  const current = passingReport({
    candidateSha: '9'.repeat(40),
    reportId: 'current',
    completedAt: '2026-07-18T04:00:00.000Z',
  })
  const candidates = [
    passingReport({ candidateSha: '1'.repeat(40), reportId: 'older', completedAt: '2026-07-18T01:00:00.000Z' }),
    passingReport({ candidateSha: '2'.repeat(40), reportId: 'latest', completedAt: '2026-07-18T03:00:00.000Z' }),
    passingReport({ candidateSha: '3'.repeat(40), reportId: 'wrong-fingerprint', configFingerprint: '0'.repeat(64), completedAt: '2026-07-18T03:30:00.000Z' }),
    passingReport({ candidateSha: '4'.repeat(40), reportId: 'failed', completedAt: '2026-07-18T03:45:00.000Z', gates: { ...passingReport().gates, PF01: { status: 'FAIL' } } }),
    passingReport({ candidateSha: '5'.repeat(40), reportId: 'api-failed', completedAt: '2026-07-18T03:46:00.000Z', gates: { ...passingReport().gates, API04: { status: 'FAIL' } } }),
    passingReport({ candidateSha: '9'.repeat(40), reportId: 'same-candidate', completedAt: '2026-07-18T03:50:00.000Z' }),
  ]

  assert.equal(selectComparisonBaseline(current, candidates)?.reportId, 'latest')
  assert.equal(hasPriorComparableCandidate(current, candidates), true)
})

test('PF-03 permits only a first-baseline N/A, normal <=20% pass, or reasoned fast exception', () => {
  const first = evaluatePf03({ p95Ms: 300, p99Ms: 500 }, null)
  assert.deepEqual(first, {
    status: 'N/A',
    actual: FIRST_BASELINE_ACTUAL,
    target: 'same-fingerprint P95 regression<=20%',
    reason: 'FIRST_BASELINE',
    baselineCandidateSha: null,
    baselineReportId: null,
    regressionRatio: null,
    targetMet: null,
    numerator: null,
    denominator: null,
    fastException: { applied: false, reason: null },
  })
  assert.deepEqual(
    evaluatePf03({ p95Ms: 300, p99Ms: 500 }, null, '', { hasPriorComparable: true }),
    {
      status: 'FAIL',
      actual: 'NO_QUALIFIED_BASELINE',
      target: 'same-fingerprint P95 regression<=20%',
      reason: 'NO_QUALIFIED_BASELINE',
      baselineCandidateSha: null,
      baselineReportId: null,
      regressionRatio: null,
      targetMet: false,
      numerator: 0,
      denominator: 1,
      fastException: { applied: false, reason: null },
    },
  )

  const baseline = passingReport({
    candidateSha: '1'.repeat(40),
    reportId: 'prior',
    metrics: { ...passingReport().metrics, p95Ms: 100 },
  })
  assert.equal(evaluatePf03({ p95Ms: 120, p99Ms: 700 }, baseline).status, 'PASS')
  assert.equal(evaluatePf03({ p95Ms: 121, p99Ms: 751 }, baseline).status, 'FAIL')
  assert.equal(evaluatePf03({ p95Ms: 350, p99Ms: 700 }, baseline).status, 'FAIL')

  const exception = evaluatePf03(
    { p95Ms: 350, p99Ms: 700 },
    baseline,
    '绝对延迟仍显著低于快速放行阈值；本次切换为隔离容器 CPU 配额',
  )
  assert.equal(exception.status, 'PASS')
  assert.equal(exception.fastException.applied, true)
  assert.match(exception.fastException.reason, /CPU/u)

  const rounded = evaluatePf03({ p95Ms: 100.00496, p99Ms: 200 }, baseline)
  assert.equal(rounded.actual, `P95 regression=${(rounded.regressionRatio * 100).toFixed(2)}%`)
})

test('CLI defaults to non-evidence smoke and rejects smoke release-gate output', () => {
  const smoke = parsePerformanceArgs(['--base-url', 'http://127.0.0.1:18080'])
  assert.equal(smoke.mode, 'smoke')
  assert.equal(smoke.evidenceRoot, null)

  assert.throws(
    () => parsePerformanceArgs([
      '--mode', 'smoke',
      '--base-url', 'http://127.0.0.1:18080',
      '--output', `.artifacts/release/${candidateSha}/gates/PF-01/report.json`,
    ]),
    /smoke mode cannot write PF or API-04 release evidence/u,
  )
  assert.throws(
    () => parsePerformanceArgs(['--mode', 'baseline', '--base-url', 'https://example.com']),
    /loopback HTTP/u,
  )
  assert.throws(
    () => parsePerformanceArgs(['--base-url', 'http://127.0.0.1:18080/api']),
    /loopback HTTP/u,
  )
  assert.throws(
    () => parsePerformanceArgs([
      '--mode', 'baseline',
      '--base-url', 'http://127.0.0.1:18080',
      '--jvm-arguments', '-Dpassword=hunter2',
      '--database-state', 'fresh database',
      '--cache-state', 'cold cache',
    ]),
    /must not contain credentials/u,
  )
  assert.throws(
    () => parsePerformanceArgs([
      '--mode', 'baseline',
      '--base-url', 'http://127.0.0.1:18080',
      '--jvm-arguments', '-Xmx512m',
      '--database-state', 'fresh database',
      '--cache-state', 'cold cache',
      '--output', `.artifacts/release/${candidateSha}/gates/PF-01/manual.json`,
    ]),
    /release evidence must use --release-evidence-root/u,
  )
  assert.throws(
    () => parsePerformanceArgs([
      '--base-url', 'http://127.0.0.1:18080',
      '--output', `${PERFORMANCE_BASELINE_DIRECTORY}/smoke.json`,
    ]),
    /diagnostic output cannot use the formal baseline directory/u,
  )
  assert.throws(
    () => parsePerformanceArgs([
      '--mode', 'baseline',
      '--base-url', 'http://127.0.0.1:18080',
      '--jvm-arguments', '-Xmx512m',
      '--database-state', 'fresh database',
      '--cache-state', 'cold cache',
      '--release-evidence-root', `.artifacts/release/${candidateSha}`,
      '--output', `${PERFORMANCE_BASELINE_DIRECTORY}/failed-run.json`,
    ]),
    /diagnostic output cannot use the formal baseline directory/u,
  )
})

test('runner stays Node 20 compatible, uses native fetch/perf_hooks, and keeps credentials out of argv', async () => {
  const source = await readFile(
    path.resolve(import.meta.dirname, 'run-performance-baseline.mjs'),
    'utf8',
  )

  assert.match(source, /from 'node:perf_hooks'/u)
  assert.match(source, /performOperation/u)
  assert.match(source, /process\.env\.PERFORMANCE_BASELINE_PASSWORD/u)
  assert.match(await readFile(path.resolve(import.meta.dirname, 'performance-lib.mjs'), 'utf8'), /AbortSignal\.timeout/u)
  assert.match(source, /gates.*API-04|API-04.*gates/su)
  assert.match(source, /gates.*PF-01|PF-01.*gates/su)
  assert.match(source, /await assertStableFormalInputs\(candidateSha, configPath, hashes\)[\s\S]+validatePerformanceReport\(report[\s\S]+publishPerformanceArtifacts/u)
  assert.doesNotMatch(source, /from ['"](?:axios|k6|node-fetch|undici)['"]/u)
  assert.doesNotMatch(source, /--password/u)

  const documentation = await readFile(
    path.resolve(import.meta.dirname, '../../docs/P0性能基线.md'),
    'utf8',
  )
  assert.match(documentation, /候选 Git blob/u)
  assert.match(documentation, /1 ms/u)
  assert.match(documentation, /100 个文件/u)
  assert.match(documentation, /单文件 5 MiB/u)
  assert.match(documentation, /总计 50 MiB/u)
})

test('report validator requires candidate, hashes, environment, dataset and exact first baseline shape', () => {
  assert.deepEqual(validatePerformanceReport(passingReport(), { expectedCandidateSha: candidateSha }), [])
  const sha256Candidate = 'a'.repeat(64)
  const sha256Report = passingReport({ candidateSha: sha256Candidate })
  assert.deepEqual(validatePerformanceReport(sha256Report, { expectedCandidateSha: sha256Candidate }), [])

  for (const [label, mutate] of [
    ['candidate', report => { report.candidateSha = 'b'.repeat(40) }],
    ['candidate length', report => { report.candidateSha = 'b'.repeat(63) }],
    ['hashes', report => { report.scriptHashes.runner = 'not-a-hash' }],
    ['JVM', report => { report.environment.jvmArguments = 'NOT_RECORDED' }],
    ['JVM secret', report => { report.environment.jvmArguments = '-Dtoken=secret-value' }],
    ['database', report => { report.environment.databaseState = '' }],
    ['cache', report => { report.environment.cacheState = '' }],
    ['time', report => { report.completedAt = report.startedAt }],
    ['dataset', report => { report.datasetAssertions.authenticatedWriterAccounts = 19 }],
    ['page', report => { report.workload.pageSize = 19 }],
    ['duration', report => { report.workload.durationSeconds = 599 }],
    ['request timeout', report => { report.workload.requestTimeoutMs = 4999 }],
    ['measured wall', report => { report.measuredWallSeconds = 599 }],
    ['failure rate', report => { report.metrics.unexpectedFailureRate = 0.5 }],
    ['histogram resolution', report => { report.metrics.latencyResolutionMs = 2 }],
    ['histogram overflow', report => { report.metrics.latencyOverflowBucketMs = 5000 }],
    ['endpoint totals', report => { report.metrics.endpoints['profile-read'].validRequests = 11999 }],
    ['missing endpoint', report => { delete report.metrics.endpoints['food-map-me'] }],
    ['extra endpoint', report => { report.metrics.endpoints['invented-endpoint'] = passingEndpoint(1) }],
    ['empty endpoint', report => {
      report.metrics.endpoints['food-map-me'] = passingEndpoint(0)
    }],
    ['read write ratio', report => { report.metrics.readRequests = 10000; report.metrics.writeRequests = 2000 }],
    ['PF01 actual drift', report => { report.gates.PF01.actual = 'P95=1ms; P99=1ms' }],
    ['PF01', report => { report.gates.PF01.status = 'FAIL' }],
    ['PF02', report => { report.gates.PF02.status = 'FAIL' }],
    ['first baseline text', report => { report.gates.PF03.actual = 'N/A' }],
    ['first baseline reason', report => { report.gates.PF03.reason = 'FIRST' }],
    ['first baseline regression', report => { report.gates.PF03.regressionRatio = 0 }],
    ['first baseline reference', report => { report.gates.PF03.baselineReportId = 'self' }],
  ]) {
    const report = passingReport()
    mutate(report)
    assert.ok(validatePerformanceReport(report, { expectedCandidateSha: candidateSha }).length > 0, label)
  }

  const normalComparison = passingReport()
  normalComparison.gates.PF03 = {
    status: 'PASS',
    actual: 'P95 regression=20.00%',
    target: 'same-fingerprint P95 regression<=20%',
    reason: null,
    baselineCandidateSha: '1'.repeat(40),
    baselineReportId: 'qualified-prior',
    regressionRatio: 0.2,
    targetMet: true,
    numerator: 1,
    denominator: 1,
    fastException: { applied: false, reason: null },
  }
  assert.deepEqual(validatePerformanceReport(normalComparison, { expectedCandidateSha: candidateSha }), [])

  const fabricatedException = structuredClone(normalComparison)
  fabricatedException.gates.PF03.actual = 'P95 regression=21.00%'
  fabricatedException.gates.PF03.regressionRatio = 0.21
  assert.ok(validatePerformanceReport(fabricatedException, { expectedCandidateSha: candidateSha })
    .some(error => error.includes('fast exception')))

  fabricatedException.gates.PF03.reason = '容器 CPU 配额调整，绝对延迟仍在快速阈值内'
  fabricatedException.gates.PF03.fastException = {
    applied: true,
    reason: '容器 CPU 配额调整，绝对延迟仍在快速阈值内',
  }
  assert.deepEqual(validatePerformanceReport(fabricatedException, { expectedCandidateSha: candidateSha }), [])
})
