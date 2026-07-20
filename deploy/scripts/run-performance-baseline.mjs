#!/usr/bin/env node

import { execFile } from 'node:child_process'
import os from 'node:os'
import path from 'node:path'
import { performance } from 'node:perf_hooks'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

import {
  assertStablePerformanceInputs,
  buildOperation,
  createConfigFingerprint,
  createPerformanceAccumulator,
  evaluatePerformanceMetrics,
  evaluatePf03,
  hasPriorComparableCandidate,
  normalizePerformanceConfig,
  parsePerformanceArgs,
  performOperation,
  performanceWriterEmail,
  publishPerformanceArtifacts,
  readCandidatePerformanceInputs,
  readPriorPerformanceReports,
  responseJson,
  selectComparisonBaseline,
  validatePerformanceReport,
} from './performance-lib.mjs'
import { readGitHead } from './release-evidence-lib.mjs'

const execFileAsync = promisify(execFile)
const scriptDirectory = path.dirname(fileURLToPath(import.meta.url))
const repositoryRoot = path.resolve(scriptDirectory, '..', '..')
const gateIds = Object.freeze(['API-04', 'PF-01', 'PF-02', 'PF-03'])

function assertNode20OrNewer() {
  const major = Number(process.versions.node.split('.')[0])
  if (!Number.isInteger(major) || major < 20) throw new Error('Node.js 20 or newer is required')
}

async function assertCleanCandidate() {
  const { stdout } = await execFileAsync(
    'git',
    ['status', '--porcelain=v1', '--untracked-files=all'],
    { cwd: repositoryRoot, encoding: 'utf8' },
  )
  if (stdout.trim()) throw new Error('baseline mode requires a clean candidate worktree')
}

async function assertStableFormalInputs(startCandidateSha, configPath, startHashes) {
  await assertCleanCandidate()
  const endCandidateSha = await readGitHead(repositoryRoot)
  const endInputs = await readCandidatePerformanceInputs({
    repositoryRoot,
    candidateSha: endCandidateSha,
    configPath,
  })
  assertStablePerformanceInputs({
    startCandidateSha,
    endCandidateSha,
    startHashes,
    endHashes: endInputs.hashes,
  })
}

async function loginWriter(baseUrl, writerIndex, password, requestTimeoutMs) {
  const email = performanceWriterEmail(writerIndex)
  const response = await fetch(`${baseUrl}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password }),
    signal: AbortSignal.timeout(requestTimeoutMs),
  })
  const payload = await responseJson(response)
  if (response.status !== 200 || payload?.code !== 0 || typeof payload?.data?.accessToken !== 'string') {
    throw new Error(`writer login preflight failed with HTTP ${response.status}`)
  }
  return payload.data.accessToken
}

async function authenticatedJson(baseUrl, token, requestPath, requestTimeoutMs) {
  const response = await fetch(`${baseUrl}${requestPath}`, {
    headers: { authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(requestTimeoutMs),
  })
  const payload = await responseJson(response)
  if (response.status !== 200 || payload?.code !== 0) {
    throw new Error(`authenticated preflight failed with HTTP ${response.status}`)
  }
  return payload.data
}

async function verifyDataset(baseUrl, tokens, config) {
  const accounts = await Promise.all(tokens.map(token => authenticatedJson(
    baseUrl,
    token,
    '/api/v1/auth/me',
    config.load.requestTimeoutMs,
  )))
  const accountIds = new Set(accounts.map(account => account?.userId))
  const allActive = accounts.every(account => account?.accountStatus === 'ACTIVE')
  const directory = await authenticatedJson(
    baseUrl,
    tokens[0],
    `/api/v1/users?page=1&pageSize=${config.dataset.pageSize}`,
    config.load.requestTimeoutMs,
  )
  const pass = accountIds.size === config.dataset.writerAccounts
    && allActive
    && directory?.total === config.dataset.activeUsers
    && directory?.pageSize === config.dataset.pageSize
    && Array.isArray(directory?.items)
    && directory.items.length === config.dataset.pageSize
  if (!pass) throw new Error('dataset preflight did not prove 1000 ACTIVE users, 20 independent writers and page size 20')
  return {
    expectedActiveUsers: config.dataset.activeUsers,
    authenticatedWriterAccounts: accounts.length,
    independentWriterAccounts: accountIds.size,
    observedDirectoryTotal: directory.total,
    observedPageSize: directory.pageSize,
    status: 'PASS',
  }
}

async function runPhase({ baseUrl, tokens, config, seconds, accumulator = null }) {
  const deadline = performance.now() + seconds * 1000
  await Promise.all(tokens.slice(0, config.load.concurrency).map(async (token, workerIndex) => {
    let sequence = 0
    while (performance.now() < deadline) {
      const operation = buildOperation({ sequence, workerIndex, config })
      const sample = await performOperation(baseUrl, token, operation, config)
      accumulator?.add(sample)
      sequence += 1
    }
  }))
}

function reportId(now, candidateSha) {
  return `${now.toISOString().replace(/[-:.]/gu, '')}-${candidateSha.slice(0, 12)}`
}

function environmentMetadata(args, freeBytesAtStart) {
  const cpu = os.cpus()[0]
  return {
    cpu: { model: cpu?.model?.trim() || 'unknown CPU', logicalCores: os.cpus().length },
    memory: { totalBytes: os.totalmem(), freeBytesAtStart },
    nodeVersion: process.version,
    platform: `${process.platform}-${process.arch}`,
    jvmArguments: args.jvmArguments ?? 'NOT_RECORDED',
    databaseState: args.databaseState ?? 'NOT_RECORDED',
    cacheState: args.cacheState ?? 'NOT_RECORDED',
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
  }
}

function workloadSnapshot(config) {
  return { ...config.dataset, ...config.load }
}

function smokeConfig(formal) {
  const config = structuredClone(formal)
  config.dataset.writerAccounts = 2
  config.load.warmupSeconds = 1
  config.load.durationSeconds = 5
  config.load.concurrency = 2
  return config
}

function evidencePaths(evidenceRoot, candidateSha, id) {
  const normalizedRoot = path.normalize(evidenceRoot).split(path.sep).join('/')
  const expectedRoot = `.artifacts/release/${candidateSha}`
  if (normalizedRoot !== expectedRoot) {
    throw new Error(`release evidence root must be exactly ${expectedRoot}`)
  }
  return gateIds.map(gateId => `${expectedRoot}/gates/${gateId}/${id}.json`)
}

async function main() {
  assertNode20OrNewer()
  const args = parsePerformanceArgs(process.argv.slice(2))
  if (args.mode === 'baseline') await assertCleanCandidate()
  let password = process.env.PERFORMANCE_BASELINE_PASSWORD
  if (typeof password !== 'string' || password.length < 12) {
    throw new Error('PERFORMANCE_BASELINE_PASSWORD must be supplied through the environment and contain at least 12 characters')
  }

  const configPath = path.normalize(args.config).split(path.sep).join('/')
  const candidateSha = await readGitHead(repositoryRoot)
  const candidateInputs = await readCandidatePerformanceInputs({
    repositoryRoot,
    candidateSha,
    configPath,
  })
  const rawConfig = JSON.parse(candidateInputs.contents.config.toString('utf8'))
  const formalConfig = normalizePerformanceConfig(rawConfig, 'baseline')
  const config = args.mode === 'baseline' ? formalConfig : smokeConfig(formalConfig)
  const hashes = candidateInputs.hashes
  const fingerprint = createConfigFingerprint(formalConfig)
  const freeBytesAtStart = os.freemem()

  const tokens = await Promise.all(Array.from(
    { length: config.dataset.writerAccounts },
    (_, index) => loginWriter(args.baseUrl, index, password, config.load.requestTimeoutMs),
  ))
  password = ''
  const datasetAssertions = await verifyDataset(args.baseUrl, tokens, config)

  await runPhase({
    baseUrl: args.baseUrl,
    tokens,
    config,
    seconds: config.load.warmupSeconds,
  })
  const started = new Date()
  const measuredStart = performance.now()
  const accumulator = createPerformanceAccumulator(config)
  await runPhase({
    baseUrl: args.baseUrl,
    tokens,
    config,
    seconds: config.load.durationSeconds,
    accumulator,
  })
  const measuredWallSeconds = Number(((performance.now() - measuredStart) / 1000).toFixed(3))
  const completed = new Date()
  const metrics = accumulator.summarize()
  const gates = evaluatePerformanceMetrics(metrics, formalConfig)
  if (args.mode === 'baseline') await assertStableFormalInputs(candidateSha, configPath, hashes)
  const id = reportId(started, candidateSha)
  const baseReport = {
    schemaVersion: 1,
    reportId: id,
    mode: args.mode,
    evidenceEligible: args.mode === 'baseline',
    candidateSha,
    startedAt: started.toISOString(),
    completedAt: completed.toISOString(),
    elapsedSeconds: config.load.durationSeconds,
    measuredWallSeconds,
    configFingerprint: fingerprint,
    scriptHashes: hashes,
    workload: workloadSnapshot(config),
    environment: environmentMetadata(args, freeBytesAtStart),
    datasetAssertions,
    metrics,
  }

  let report
  let comparison = null
  if (args.mode === 'baseline') {
    const priorReports = await readPriorPerformanceReports(repositoryRoot)
    comparison = selectComparisonBaseline(baseReport, priorReports)
    report = {
      ...baseReport,
      gates: {
        ...gates,
        PF03: evaluatePf03(metrics, comparison, args.fastExceptionReason, {
          hasPriorComparable: hasPriorComparableCandidate(baseReport, priorReports),
        }),
      },
    }
  } else {
    report = {
      ...baseReport,
      smokeStatus: gates.PF01.status === 'PASS'
        && gates.PF02.status === 'PASS'
        && gates.API04.status === 'PASS'
        ? 'PASS'
        : 'FAIL',
      gates: {
        API04: { status: 'NOT_RUN', actual: 'NOT_RUN: SMOKE_MODE', target: '<1%' },
        PF01: { status: 'NOT_RUN', actual: 'NOT_RUN: SMOKE_MODE', target: 'P95<=800ms; P99<=1500ms' },
        PF02: { status: 'NOT_RUN', actual: 'NOT_RUN: SMOKE_MODE', target: 'failure<1%; assertions=0' },
        PF03: { status: 'NOT_RUN', actual: 'NOT_RUN: SMOKE_MODE', target: 'same-fingerprint P95 regression<=20%' },
      },
    }
  }

  const validationErrors = args.mode === 'baseline'
    ? validatePerformanceReport(report, { expectedCandidateSha: candidateSha })
    : []
  const defaultOutput = `.artifacts/performance/runs/${id}.json`
  const runPath = args.output ?? defaultOutput
  const archivedPath = args.mode === 'baseline'
    ? `${args.baselineDirectory}/${id}.json`
    : null
  const writtenEvidence = args.mode === 'baseline'
    ? evidencePaths(args.evidenceRoot, candidateSha, id)
    : []
  const publication = await publishPerformanceArtifacts({
    repositoryRoot,
    report,
    runPath,
    archivePath: archivedPath,
    evidencePaths: writtenEvidence,
    validationErrors,
  })

  console.log(JSON.stringify({
    mode: report.mode,
    candidateSha: report.candidateSha,
    reportId: report.reportId,
    outputPath: publication.runPath,
    evidencePaths: publication.evidencePaths,
    archivedPath: publication.archivePath,
    validRequests: metrics.validRequests,
    p95Ms: metrics.p95Ms,
    p99Ms: metrics.p99Ms,
    successful2xx: metrics.successful2xx,
    http4xx: metrics.http4xx,
    timeouts: metrics.timeouts,
    transportErrors: metrics.transportErrors,
    unexpected5xx: metrics.unexpected5xx,
    businessAssertionFailures: metrics.businessAssertionFailures,
    gates: report.gates,
    validationErrors,
  }, null, 2))

  if (args.mode === 'smoke' && report.smokeStatus !== 'PASS') process.exitCode = 1
}

main().catch((error) => {
  console.error(`Performance run failed: ${error instanceof Error ? error.message : 'unknown error'}`)
  process.exitCode = 1
})
