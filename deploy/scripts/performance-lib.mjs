import { createHash } from 'node:crypto'
import { execFile as execFileCallback } from 'node:child_process'
import { constants as fsConstants } from 'node:fs'
import {
  chmod,
  link,
  lstat,
  mkdir,
  mkdtemp,
  open,
  readFile,
  readdir,
  rm,
  unlink,
  writeFile,
} from 'node:fs/promises'
import path from 'node:path'
import { performance } from 'node:perf_hooks'
import { promisify } from 'node:util'

export const FIRST_BASELINE_ACTUAL = 'N/A: FIRST_BASELINE'
export const PERFORMANCE_BASELINE_DIRECTORY = '.artifacts/performance/baselines'
export const PERFORMANCE_PRIVACY_POLICY_VERSION = '2026-07-v1'
export const PERFORMANCE_HISTORY_MAX_FILES = 100
export const PERFORMANCE_HISTORY_MAX_FILE_BYTES = 5 * 1024 * 1024
export const PERFORMANCE_HISTORY_MAX_TOTAL_BYTES = 50 * 1024 * 1024

export const PERFORMANCE_ENDPOINT_IDS = Object.freeze([
  'profile-read',
  'directory-page',
  'food-map-cities',
  'food-map-members',
  'food-map-me',
  'profile-write',
  'food-map-write',
])

const FORMAL_SHAPE = Object.freeze({
  activeUsers: 1000,
  writerAccounts: 20,
  pageSize: 20,
  warmupSeconds: 120,
  durationSeconds: 600,
  concurrency: 20,
  readWeight: 9,
  writeWeight: 1,
  requestTimeoutMs: 5000,
  p95Ms: 800,
  p99Ms: 1500,
  unexpectedFailureRate: 0.01,
  regressionLimit: 0.2,
  fastExceptionP95Ms: 400,
  fastExceptionP99Ms: 750,
})

const GIT_OBJECT_ID = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/u
const SHA256 = /^[0-9a-f]{64}$/u
const execFileAsync = promisify(execFileCallback)
const CANDIDATE_INPUT_PATHS = Object.freeze({
  runner: 'deploy/scripts/run-performance-baseline.mjs',
  library: 'deploy/scripts/performance-lib.mjs',
  seedSql: 'deploy/performance/p0-baseline.sql',
  config: 'config/performance/p0-baseline.json',
})
const CONFIG_SECTIONS = Object.freeze({
  dataset: ['activeUsers', 'writerAccounts', 'pageSize'],
  load: [
    'warmupSeconds',
    'durationSeconds',
    'concurrency',
    'readWeight',
    'writeWeight',
    'requestTimeoutMs',
  ],
  thresholds: [
    'p95Ms',
    'p99Ms',
    'unexpectedFailureRate',
    'regressionLimit',
    'fastExceptionP95Ms',
    'fastExceptionP99Ms',
  ],
})

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function configuredText(value) {
  return typeof value === 'string'
    && value.trim().length > 0
    && !['NOT_RUN', 'NOT_RECORDED', 'NOT_SET'].includes(value.trim())
}

function containsCredential(value) {
  const text = String(value ?? '')
  return /(?:Bearer\s+\S+|(?:-D|\b)(?:password|passwd|secret|token|credential|api[-_]?key|private[-_]?key)\s*[=:]\s*\S+|:\/\/[^/\s:@]+:[^@\s]+@)/iu.test(text)
}

function exactKeys(record, expected, label) {
  const actual = Object.keys(record ?? {}).sort()
  const wanted = [...expected].sort()
  if (JSON.stringify(actual) !== JSON.stringify(wanted)) {
    throw new Error(`${label} keys do not match the fixed schema`)
  }
}

/** Return a JSON string whose object keys are recursively sorted. */
export function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`
  if (isRecord(value)) {
    return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(',')}}`
  }
  return JSON.stringify(value)
}

/** Validate and freeze the versioned P0 performance configuration. */
export function normalizePerformanceConfig(input, mode = 'baseline') {
  if (!['baseline', 'smoke'].includes(mode)) throw new Error('mode must be baseline or smoke')
  if (!isRecord(input) || input.schemaVersion !== 1 || input.profile !== 'p0-baseline') {
    throw new Error('performance config must be schemaVersion 1 and profile p0-baseline')
  }
  exactKeys(input, ['schemaVersion', 'profile', ...Object.keys(CONFIG_SECTIONS)], 'config')
  for (const [section, keys] of Object.entries(CONFIG_SECTIONS)) {
    if (!isRecord(input[section])) throw new Error(`${section} must be an object`)
    exactKeys(input[section], keys, section)
    for (const key of keys) {
      if (!Number.isFinite(input[section][key]) || input[section][key] <= 0) {
        throw new Error(`${section}.${key} must be a positive number`)
      }
    }
  }
  if (!Number.isInteger(input.dataset.activeUsers)
      || !Number.isInteger(input.dataset.writerAccounts)
      || !Number.isInteger(input.dataset.pageSize)
      || !Number.isInteger(input.load.warmupSeconds)
      || !Number.isInteger(input.load.durationSeconds)
      || !Number.isInteger(input.load.concurrency)
      || !Number.isInteger(input.load.readWeight)
      || !Number.isInteger(input.load.writeWeight)
      || !Number.isInteger(input.load.requestTimeoutMs)) {
    throw new Error('dataset and load counts must be integers')
  }
  if (mode === 'baseline') {
    for (const [key, expected] of Object.entries(FORMAL_SHAPE)) {
      const section = Object.values(CONFIG_SECTIONS).find((keys) => keys.includes(key))
      const sectionName = Object.entries(CONFIG_SECTIONS).find(([, keys]) => keys === section)?.[0]
      const actual = input[sectionName][key]
      if (actual !== expected) throw new Error(`${key} must be exactly ${expected} for baseline mode`)
    }
  }
  return structuredClone(input)
}

export function createConfigFingerprint(config) {
  return createHash('sha256').update(canonicalJson(config)).digest('hex')
}

export function performanceWriterEmail(writerIndex) {
  if (!Number.isInteger(writerIndex) || writerIndex < 0 || writerIndex >= FORMAL_SHAPE.writerAccounts) {
    throw new Error('writer index must be between 0 and 19')
  }
  return `ym-p0-perf-writer-${String(writerIndex + 1).padStart(2, '0')}@performance.invalid`
}

/** Nearest-rank percentile: empty samples have no measurable percentile. */
export function percentile(values, quantile) {
  if (!Array.isArray(values) || values.length === 0) return null
  if (!(quantile > 0 && quantile <= 1)) throw new Error('quantile must be in (0, 1]')
  const sorted = values.map(Number).filter(Number.isFinite).sort((left, right) => left - right)
  if (sorted.length === 0) return null
  return sorted[Math.max(0, Math.ceil(sorted.length * quantile) - 1)]
}

function createGroupAccumulator(requestTimeoutMs) {
  const overflowBucket = requestTimeoutMs + 1
  const histogram = new Float64Array(overflowBucket + 1)
  const counters = {
    attemptedRequests: 0,
    validRequests: 0,
    successful2xx: 0,
    http4xx: 0,
    timeouts: 0,
    transportErrors: 0,
    unexpected5xx: 0,
    otherHttp: 0,
    unexpectedFailures: 0,
    businessAssertionFailures: 0,
  }

  return {
    add(sample) {
      counters.attemptedRequests += 1
      if (sample.transportError) counters.transportErrors += 1
      else {
        counters.validRequests += 1
        if (!Number.isFinite(sample.elapsedMs) || sample.elapsedMs < 0) {
          throw new Error('sample elapsedMs must be a finite non-negative number')
        }
        const bucket = Math.min(overflowBucket, Math.ceil(sample.elapsedMs))
        histogram[bucket] += 1
      }
      if (Number.isInteger(sample.httpStatus) && sample.httpStatus >= 200 && sample.httpStatus <= 299) {
        counters.successful2xx += 1
      } else if (Number.isInteger(sample.httpStatus) && sample.httpStatus >= 400 && sample.httpStatus <= 499) {
        counters.http4xx += 1
      } else if (sample.timeout) {
        counters.timeouts += 1
      } else if (sample.unexpected5xx) {
        counters.unexpected5xx += 1
      } else if (Number.isInteger(sample.httpStatus)) {
        counters.otherHttp += 1
      }
      if (sample.timeout || sample.unexpected5xx) counters.unexpectedFailures += 1
      if (sample.businessAssertionFailure) counters.businessAssertionFailures += 1
    },
    summarize() {
      const percentileFromHistogram = (quantile) => {
        if (counters.validRequests === 0) return null
        const rank = Math.ceil(counters.validRequests * quantile)
        let observed = 0
        for (let bucket = 0; bucket < histogram.length; bucket += 1) {
          observed += histogram[bucket]
          if (observed >= rank) return bucket
        }
        throw new Error('latency histogram is inconsistent with valid request count')
      }
      return {
        ...counters,
        p50Ms: percentileFromHistogram(0.5),
        p95Ms: percentileFromHistogram(0.95),
        p99Ms: percentileFromHistogram(0.99),
      }
    },
    histogramBucketCount: histogram.length,
  }
}

/** Fixed-memory, one-pass accumulator for the overall workload and seven endpoints. */
export function createPerformanceAccumulator(config) {
  const timeout = config?.load?.requestTimeoutMs
  if (!Number.isInteger(timeout) || timeout <= 0) throw new Error('request timeout must be a positive integer')
  const overall = createGroupAccumulator(timeout)
  const endpointGroups = Object.fromEntries(PERFORMANCE_ENDPOINT_IDS.map(endpointId => [
    endpointId,
    createGroupAccumulator(timeout),
  ]))
  let readRequests = 0
  let writeRequests = 0
  return {
    add(sample) {
      const endpoint = endpointGroups[sample?.endpointId]
      if (!endpoint) throw new Error(`unknown performance endpoint: ${sample?.endpointId}`)
      if (sample.kind === 'read') readRequests += 1
      else if (sample.kind === 'write') writeRequests += 1
      else throw new Error('sample kind must be read or write')
      overall.add(sample)
      endpoint.add(sample)
    },
    summarize() {
      const summary = overall.summarize()
      return {
        ...summary,
        readRequests,
        writeRequests,
        latencyResolutionMs: 1,
        latencyOverflowBucketMs: timeout + 1,
        unexpectedFailureRate: summary.validRequests > 0
          ? summary.unexpectedFailures / summary.validRequests
          : 1,
        endpoints: Object.fromEntries(PERFORMANCE_ENDPOINT_IDS.map(endpointId => [
          endpointId,
          endpointGroups[endpointId].summarize(),
        ])),
      }
    },
    histogramBucketCount: timeout + 2,
  }
}

/** Aggregate only measured, valid workload requests; setup and warmup never enter the denominator. */
export function summarizeSamples(samples) {
  if (!Array.isArray(samples) || samples.length === 0) throw new Error('measured samples must not be empty')
  const maximumElapsed = samples.reduce((maximum, sample) => (
    Number.isFinite(sample.elapsedMs) ? Math.max(maximum, Math.ceil(sample.elapsedMs)) : maximum
  ), 1)
  const accumulator = createPerformanceAccumulator({ load: { requestTimeoutMs: maximumElapsed } })
  for (const sample of samples) accumulator.add(sample)
  return accumulator.summarize()
}

function gate(status, actual, target) {
  return { status, actual, target }
}

/** Apply PF-01, PF-02 and API-04 to a single shared valid-request denominator. */
export function evaluatePerformanceMetrics(metrics, config) {
  const thresholds = config.thresholds
  const pf01Pass = metrics.p95Ms !== null && metrics.p99Ms !== null
    && metrics.p95Ms <= thresholds.p95Ms && metrics.p99Ms <= thresholds.p99Ms
  const failureRate = metrics.validRequests > 0
    ? metrics.unexpectedFailures / metrics.validRequests
    : 1
  const pf02Pass = failureRate < thresholds.unexpectedFailureRate
    && metrics.businessAssertionFailures === 0
  const rate = `${(failureRate * 100).toFixed(4)}%`
  return {
    API04: gate(
      failureRate < thresholds.unexpectedFailureRate ? 'PASS' : 'FAIL',
      `${rate} (${metrics.unexpectedFailures}/${metrics.validRequests})`,
      '<1%',
    ),
    PF01: gate(
      pf01Pass ? 'PASS' : 'FAIL',
      `P95=${Number(metrics.p95Ms).toFixed(2)}ms; P99=${Number(metrics.p99Ms).toFixed(2)}ms`,
      'P95<=800ms; P99<=1500ms',
    ),
    PF02: gate(
      pf02Pass ? 'PASS' : 'FAIL',
      `failure=${rate}; assertions=${metrics.businessAssertionFailures}`,
      'failure<1%; assertions=0',
    ),
  }
}

function isQualifiedComparison(report) {
  return isRecord(report)
    && report.schemaVersion === 1
    && report.mode === 'baseline'
    && report.evidenceEligible === true
    && report.datasetAssertions?.status === 'PASS'
    && report.gates?.PF01?.status === 'PASS'
    && report.gates?.PF02?.status === 'PASS'
    && Number.isFinite(report.metrics?.p95Ms)
    && report.metrics.p95Ms > 0
    && Number.isFinite(Date.parse(report.completedAt))
    && validatePerformanceReport(report, { expectedCandidateSha: report.candidateSha }).length === 0
}

/** Choose the newest qualified report for the same load fingerprint from a prior candidate. */
export function selectComparisonBaseline(current, candidates) {
  if (!isRecord(current) || !Array.isArray(candidates)) return null
  return candidates
    .filter(isQualifiedComparison)
    .filter(candidate => candidate.configFingerprint === current.configFingerprint)
    .filter(candidate => candidate.candidateSha !== current.candidateSha)
    .filter(candidate => candidate.reportId !== current.reportId)
    .filter(candidate => Date.parse(candidate.completedAt) < Date.parse(current.completedAt))
    .sort((left, right) => Date.parse(right.completedAt) - Date.parse(left.completedAt))[0] ?? null
}

export function hasPriorComparableCandidate(current, candidates) {
  if (!isRecord(current) || !Array.isArray(candidates)) return false
  return candidates.some(candidate => isRecord(candidate)
    && candidate.mode === 'baseline'
    && candidate.configFingerprint === current.configFingerprint
    && candidate.candidateSha !== current.candidateSha
    && candidate.reportId !== current.reportId
    && Number.isFinite(Date.parse(candidate.completedAt))
    && Date.parse(candidate.completedAt) < Date.parse(current.completedAt))
}

/** Evaluate regression without ever comparing a report with itself. */
export function evaluatePf03(metrics, baseline, fastExceptionReason = '', { hasPriorComparable = false } = {}) {
  const target = 'same-fingerprint P95 regression<=20%'
  if (!baseline) {
    if (hasPriorComparable) {
      return {
        status: 'FAIL',
        actual: 'NO_QUALIFIED_BASELINE',
        target,
        reason: 'NO_QUALIFIED_BASELINE',
        baselineCandidateSha: null,
        baselineReportId: null,
        regressionRatio: null,
        targetMet: false,
        numerator: 0,
        denominator: 1,
        fastException: { applied: false, reason: null },
      }
    }
    return {
      status: 'N/A',
      actual: FIRST_BASELINE_ACTUAL,
      target,
      reason: 'FIRST_BASELINE',
      baselineCandidateSha: null,
      baselineReportId: null,
      regressionRatio: null,
      targetMet: null,
      numerator: null,
      denominator: null,
      fastException: { applied: false, reason: null },
    }
  }
  if (!Number.isFinite(baseline.metrics?.p95Ms) || baseline.metrics.p95Ms <= 0) {
    throw new Error('comparison baseline P95 must be positive')
  }
  const regression = (metrics.p95Ms - baseline.metrics.p95Ms) / baseline.metrics.p95Ms
  const normalPass = regression <= FORMAL_SHAPE.regressionLimit
  const reason = typeof fastExceptionReason === 'string' ? fastExceptionReason.trim() : ''
  const fastEnough = metrics.p95Ms <= FORMAL_SHAPE.fastExceptionP95Ms
    && metrics.p99Ms <= FORMAL_SHAPE.fastExceptionP99Ms
  const exceptionApplied = !normalPass && fastEnough && reason.length > 0
  return {
    status: normalPass || exceptionApplied ? 'PASS' : 'FAIL',
    actual: `P95 regression=${(regression * 100).toFixed(2)}%`,
    target,
    reason: exceptionApplied ? reason : null,
    baselineCandidateSha: baseline.candidateSha,
    baselineReportId: baseline.reportId,
    regressionRatio: regression,
    targetMet: normalPass || exceptionApplied,
    numerator: normalPass || exceptionApplied ? 1 : 0,
    denominator: 1,
    fastException: {
      applied: exceptionApplied,
      reason: exceptionApplied ? reason : null,
    },
  }
}

const READ_OPERATIONS = Object.freeze([
  { id: 'profile-read', method: 'GET', path: '/api/v1/users/me' },
  { id: 'directory-page', method: 'GET', path: '/api/v1/users?page=1&pageSize={pageSize}' },
  { id: 'food-map-cities', method: 'GET', path: '/api/v1/food-map/cities' },
  { id: 'food-map-members', method: 'GET', path: '/api/v1/food-map/members?cityCode=310100&page=1&pageSize={pageSize}' },
  { id: 'profile-read', method: 'GET', path: '/api/v1/users/me' },
  { id: 'directory-page', method: 'GET', path: '/api/v1/users?cityCode=310100&page=1&pageSize={pageSize}' },
  { id: 'food-map-cities', method: 'GET', path: '/api/v1/food-map/cities?status=OPEN_TO_MEET' },
  { id: 'food-map-members', method: 'GET', path: '/api/v1/food-map/members?cityCode=310100&tag=COFFEE&page=1&pageSize={pageSize}' },
  { id: 'food-map-me', method: 'GET', path: '/api/v1/food-map/me' },
])

/** Produce one deterministic operation; each ten-operation cycle is exactly nine reads and one write. */
export function buildOperation({ sequence, workerIndex, config }) {
  if (!Number.isInteger(sequence) || sequence < 0) throw new Error('sequence must be a non-negative integer')
  if (!Number.isInteger(workerIndex) || workerIndex < 0 || workerIndex >= config.dataset.writerAccounts) {
    throw new Error('workerIndex must select an independent writer account')
  }
  const slot = sequence % (config.load.readWeight + config.load.writeWeight)
  if (slot < config.load.readWeight) {
    const operation = READ_OPERATIONS[slot]
    return {
      ...operation,
      path: operation.path.replaceAll('{pageSize}', String(config.dataset.pageSize)),
      kind: 'read',
      writerIndex: workerIndex,
      body: null,
    }
  }
  const writeSequence = Math.floor(sequence / 10)
  if ((writeSequence + workerIndex) % 2 === 0) {
    return {
      id: 'profile-write',
      kind: 'write',
      method: 'PUT',
      path: '/api/v1/users/me',
      writerIndex: workerIndex,
      body: {
        nickname: `性能写账号${String(workerIndex + 1).padStart(2, '0')}`,
        realName: `性能成员${String(workerIndex + 1).padStart(2, '0')}`,
        className: `P0性能${(workerIndex % 5) + 1}班`,
        major: '软件工程',
        graduationYear: 2026,
        currentCityCode: ['310100', '110100', '440300', '330100'][workerIndex % 4],
        currentStatus: 'WORKING',
        bio: `P0基线写入序号${writeSequence % 2}`,
        directoryVisible: true,
        showRealName: workerIndex % 2 === 0,
        showAvatar: false,
      },
    }
  }
  return {
    id: 'food-map-write',
    kind: 'write',
    method: 'PUT',
    path: '/api/v1/food-map/me',
    writerIndex: workerIndex,
    body: {
      cityCode: ['310100', '110100', '440300', '330100'][workerIndex % 4],
      locationLat: null,
      locationLng: null,
      locationText: null,
      locationPrecision: 'CITY',
      availabilityStatus: ['OPEN_TO_MEET', 'LIMITED_AVAILABILITY', 'PASSING_BY'][workerIndex % 3],
      foodTags: [['COFFEE'], ['HOT_POT'], ['CITY_WALK'], ['WEEKEND_MEAL']][workerIndex % 4],
      message: `P0性能基线写入${writeSequence % 2}`,
      visible: true,
      privacyPolicyVersion: PERFORMANCE_PRIVACY_POLICY_VERSION,
    },
  }
}

function assertBusinessResponse(operation, status, payload, config) {
  if (status !== 200 || payload?.code !== 0 || payload?.data === undefined) return false
  const data = payload.data
  if (operation.id === 'profile-read') return typeof data?.realName === 'string' && data.realName.length > 0
  if (operation.id === 'directory-page') {
    return Array.isArray(data?.items)
      && data.page === 1
      && data.pageSize === config.dataset.pageSize
      && data.items.length <= config.dataset.pageSize
      && Number.isInteger(data.total)
      && data.total >= 0
  }
  if (operation.id === 'food-map-cities') return Array.isArray(data) && data.length > 0
  if (operation.id === 'food-map-members') {
    return Array.isArray(data?.items)
      && data.page === 1
      && data.pageSize === config.dataset.pageSize
      && data.items.length <= config.dataset.pageSize
      && Number.isInteger(data.total)
  }
  if (operation.id === 'food-map-me') return typeof data?.cityCode === 'string'
  if (operation.id === 'profile-write') {
    return data?.nickname === operation.body.nickname
      && data?.realName === operation.body.realName
      && data?.directoryVisible === true
  }
  if (operation.id === 'food-map-write') {
    return data?.cityCode === operation.body.cityCode
      && data?.availabilityStatus === operation.body.availabilityStatus
      && data?.visible === true
  }
  return false
}

/** Parse JSON without converting response-stream transport failures into assertion failures. */
export async function responseJson(response) {
  try {
    return await response.json()
  } catch (error) {
    if (error?.name === 'SyntaxError') return null
    throw error
  }
}

/** Execute and classify one measured request, including failures while consuming the body. */
export async function performOperation(
  baseUrl,
  token,
  operation,
  config,
  { fetchImpl = globalThis.fetch, now = () => performance.now() } = {},
) {
  if (typeof fetchImpl !== 'function') throw new Error('native fetch is required')
  const started = now()
  let status = null
  let payload = null
  let timeout = false
  let transportError = false
  try {
    const response = await fetchImpl(`${baseUrl}${operation.path}`, {
      method: operation.method,
      headers: {
        authorization: `Bearer ${token}`,
        ...(operation.body ? { 'content-type': 'application/json' } : {}),
      },
      ...(operation.body ? { body: JSON.stringify(operation.body) } : {}),
      signal: AbortSignal.timeout(config.load.requestTimeoutMs),
    })
    status = response.status
    payload = await responseJson(response)
  } catch (error) {
    // A response is not complete until its JSON body is consumed. Keep the
    // terminal classification mutually exclusive when that stream fails.
    status = null
    timeout = error?.name === 'TimeoutError' || error?.name === 'AbortError'
    transportError = !timeout
  }
  const unexpected5xx = Number.isInteger(status) && status >= 500 && status <= 599
  const businessAssertionFailure = !timeout
    && !unexpected5xx
    && (transportError || !assertBusinessResponse(operation, status, payload, config))
  return {
    endpointId: operation.id,
    kind: operation.kind,
    elapsedMs: Number((now() - started).toFixed(3)),
    httpStatus: status,
    timeout,
    transportError,
    unexpected5xx,
    businessAssertionFailure,
  }
}

function requireValue(argv, index, name) {
  const value = argv[index + 1]
  if (!value || value.startsWith('--')) throw new Error(`${name} requires a value`)
  return value
}

function isLoopbackBaseUrl(raw) {
  try {
    const url = new URL(raw)
    return url.protocol === 'http:'
      && ['127.0.0.1', 'localhost', '::1', '[::1]'].includes(url.hostname)
      && url.pathname === '/'
      && !url.username && !url.password && !url.search && !url.hash
  } catch {
    return false
  }
}

/** Parse the safe CLI surface. Passwords are intentionally environment-only. */
export function parsePerformanceArgs(argv) {
  const result = {
    mode: 'smoke',
    baseUrl: null,
    config: 'config/performance/p0-baseline.json',
    output: null,
    baselineDirectory: PERFORMANCE_BASELINE_DIRECTORY,
    evidenceRoot: null,
    fastExceptionReason: '',
    jvmArguments: null,
    databaseState: null,
    cacheState: null,
  }
  const options = new Map([
    ['--mode', 'mode'],
    ['--base-url', 'baseUrl'],
    ['--config', 'config'],
    ['--output', 'output'],
    ['--baseline-dir', 'baselineDirectory'],
    ['--release-evidence-root', 'evidenceRoot'],
    ['--fast-exception-reason', 'fastExceptionReason'],
    ['--jvm-arguments', 'jvmArguments'],
    ['--database-state', 'databaseState'],
    ['--cache-state', 'cacheState'],
  ])
  for (let index = 0; index < argv.length; index += 1) {
    const key = options.get(argv[index])
    if (!key) throw new Error(`unknown argument: ${argv[index]}`)
    result[key] = requireValue(argv, index, argv[index])
    index += 1
  }
  if (!['baseline', 'smoke'].includes(result.mode)) throw new Error('--mode must be baseline or smoke')
  if (!result.baseUrl || !isLoopbackBaseUrl(result.baseUrl)) {
    throw new Error('--base-url must be a credential-free loopback HTTP URL')
  }
  result.baseUrl = result.baseUrl.replace(/\/$/u, '')
  const normalizedOutput = result.output
    ? path.posix.normalize(String(result.output).replaceAll('\\', '/'))
    : ''
  const outputSegments = normalizedOutput.split('/')
  const protectedGate = outputSegments.some(segment => ['PF-01', 'PF-02', 'PF-03', 'API-04'].includes(segment))
  if (result.mode === 'smoke' && (result.evidenceRoot || protectedGate)) {
    throw new Error('smoke mode cannot write PF or API-04 release evidence')
  }
  const releaseOutput = outputSegments.some((segment, index) => segment === '.artifacts'
    && outputSegments[index + 1] === 'release')
  if (result.mode === 'baseline' && releaseOutput) {
    throw new Error('release evidence must use --release-evidence-root')
  }
  if (normalizedOutput === PERFORMANCE_BASELINE_DIRECTORY
      || normalizedOutput.startsWith(`${PERFORMANCE_BASELINE_DIRECTORY}/`)) {
    throw new Error('diagnostic output cannot use the formal baseline directory')
  }
  if (result.mode === 'baseline') {
    if (result.baselineDirectory !== PERFORMANCE_BASELINE_DIRECTORY) {
      throw new Error(`baseline directory must be exactly ${PERFORMANCE_BASELINE_DIRECTORY}`)
    }
    for (const [key, label] of [
      ['jvmArguments', '--jvm-arguments'],
      ['databaseState', '--database-state'],
      ['cacheState', '--cache-state'],
    ]) {
      if (!configuredText(result[key])) throw new Error(`${label} is required in baseline mode`)
    }
    for (const key of ['jvmArguments', 'databaseState', 'cacheState', 'fastExceptionReason']) {
      if (containsCredential(result[key])) throw new Error(`${key} must not contain credentials`)
    }
    if (!configuredText(result.evidenceRoot)) {
      throw new Error('--release-evidence-root is required in baseline mode')
    }
  }
  return result
}

function validateWorkload(workload, errors) {
  for (const [key, expected] of Object.entries({
    activeUsers: 1000,
    writerAccounts: 20,
    pageSize: 20,
    warmupSeconds: 120,
    durationSeconds: 600,
    concurrency: 20,
    readWeight: 9,
    writeWeight: 1,
  })) {
    if (workload?.[key] !== expected) errors.push(`workload.${key} must be ${expected}`)
  }
  if (workload?.requestTimeoutMs !== FORMAL_SHAPE.requestTimeoutMs) {
    errors.push(`workload.requestTimeoutMs must be ${FORMAL_SHAPE.requestTimeoutMs}`)
  }
}

function validateFirstBaseline(pf03, errors) {
  const exact = isRecord(pf03)
    && pf03.status === 'N/A'
    && pf03.actual === FIRST_BASELINE_ACTUAL
    && pf03.target === 'same-fingerprint P95 regression<=20%'
    && pf03.reason === 'FIRST_BASELINE'
    && pf03.baselineCandidateSha === null
    && pf03.baselineReportId === null
    && pf03.regressionRatio === null
    && pf03.targetMet === null
    && pf03.numerator === null
    && pf03.denominator === null
    && pf03.fastException?.applied === false
    && pf03.fastException?.reason === null
  if (!exact) errors.push(`PF03 first baseline must use the exact ${FIRST_BASELINE_ACTUAL} structure`)
}

/** Validate a report as formal PF/API-04 release evidence, not merely parseable JSON. */
export function validatePerformanceReport(report, { expectedCandidateSha } = {}) {
  const errors = []
  if (!isRecord(report)) return ['report must be an object']
  if (report.schemaVersion !== 1) errors.push('schemaVersion must be 1')
  if (report.mode !== 'baseline' || report.evidenceEligible !== true) errors.push('formal report must be evidence-eligible baseline mode')
  if (!GIT_OBJECT_ID.test(report.candidateSha ?? '')) errors.push('candidateSha must be a full Git object id')
  if (expectedCandidateSha && report.candidateSha !== expectedCandidateSha) errors.push('candidateSha does not match the expected candidate')
  if (!configuredText(report.reportId)) errors.push('reportId is missing')
  if (!Number.isFinite(Date.parse(report.startedAt)) || !Number.isFinite(Date.parse(report.completedAt))
      || Date.parse(report.completedAt) <= Date.parse(report.startedAt)) {
    errors.push('report time range is invalid')
  }
  if (report.elapsedSeconds !== 600) errors.push('elapsedSeconds must be 600')
  if (!Number.isFinite(report.measuredWallSeconds)
      || report.measuredWallSeconds < 600
      || report.measuredWallSeconds > 610) errors.push('measuredWallSeconds must prove the complete 600 second window')
  if (!SHA256.test(report.configFingerprint ?? '')) errors.push('configFingerprint must be SHA-256')
  for (const name of ['runner', 'library', 'seedSql', 'config']) {
    if (!SHA256.test(report.scriptHashes?.[name] ?? '')) errors.push(`scriptHashes.${name} must be SHA-256`)
  }
  validateWorkload(report.workload, errors)
  if (!configuredText(report.environment?.cpu?.model)
      || !Number.isInteger(report.environment?.cpu?.logicalCores)
      || report.environment.cpu.logicalCores <= 0) errors.push('CPU metadata is incomplete')
  if (!Number.isFinite(report.environment?.memory?.totalBytes)
      || report.environment.memory.totalBytes <= 0
      || !Number.isFinite(report.environment?.memory?.freeBytesAtStart)) errors.push('memory metadata is incomplete')
  for (const field of ['nodeVersion', 'platform', 'jvmArguments', 'databaseState', 'cacheState', 'timeZone']) {
    if (!configuredText(report.environment?.[field])) errors.push(`environment.${field} is missing`)
    if (containsCredential(report.environment?.[field])) errors.push(`environment.${field} contains credentials`)
  }
  const dataset = report.datasetAssertions
  if (dataset?.expectedActiveUsers !== 1000
      || dataset?.authenticatedWriterAccounts !== 20
      || dataset?.independentWriterAccounts !== 20
      || dataset?.observedDirectoryTotal !== 1000
      || dataset?.observedPageSize !== 20
      || dataset?.status !== 'PASS') errors.push('dataset assertions must prove 1000 ACTIVE users, 20 writers and page size 20')
  if (!Number.isInteger(report.metrics?.attemptedRequests) || report.metrics.attemptedRequests <= 0) errors.push('metrics.attemptedRequests must be positive')
  if (!Number.isInteger(report.metrics?.validRequests) || report.metrics.validRequests <= 0) errors.push('metrics.validRequests must be positive')
  if (report.metrics?.readRequests + report.metrics?.writeRequests !== report.metrics?.attemptedRequests) errors.push('read/write counts must equal attemptedRequests')
  if (!Number.isInteger(report.metrics?.writeRequests) || report.metrics.writeRequests <= 0
      || report.metrics.readRequests / report.metrics.writeRequests < 8.5
      || report.metrics.readRequests / report.metrics.writeRequests > 9.5) errors.push('measured read/write ratio must remain approximately 9:1')
  if (!Number.isFinite(report.metrics?.p95Ms) || !Number.isFinite(report.metrics?.p99Ms)) errors.push('P95/P99 are missing')
  if (report.metrics?.latencyResolutionMs !== 1
      || report.metrics?.latencyOverflowBucketMs !== FORMAL_SHAPE.requestTimeoutMs + 1) {
    errors.push('latency histogram metadata must prove 1 ms resolution and the fixed overflow bucket')
  }
  if (report.metrics?.p95Ms > report.metrics?.p99Ms) errors.push('overall percentiles are inconsistent')
  const classificationFields = [
    'successful2xx',
    'http4xx',
    'timeouts',
    'transportErrors',
    'unexpected5xx',
    'otherHttp',
  ]
  for (const field of [...classificationFields, 'unexpectedFailures', 'businessAssertionFailures']) {
    if (!Number.isInteger(report.metrics?.[field]) || report.metrics[field] < 0) errors.push(`metrics.${field} must be non-negative`)
  }
  if (classificationFields.reduce((sum, field) => sum + (report.metrics?.[field] ?? 0), 0)
      !== report.metrics?.attemptedRequests) {
    errors.push('request classifications must equal attemptedRequests')
  }
  if (report.metrics?.validRequests !== report.metrics?.attemptedRequests - report.metrics?.transportErrors) {
    errors.push('validRequests must exclude transport errors')
  }
  if (report.metrics?.unexpectedFailures !== report.metrics?.timeouts + report.metrics?.unexpected5xx) {
    errors.push('unexpectedFailures must equal the timeout and 5xx union')
  }
  const expectedFailureRate = report.metrics?.validRequests > 0
    ? report.metrics.unexpectedFailures / report.metrics.validRequests
    : null
  if (!Number.isFinite(report.metrics?.unexpectedFailureRate)
      || Math.abs(report.metrics.unexpectedFailureRate - expectedFailureRate) > Number.EPSILON) {
    errors.push('unexpectedFailureRate does not match the valid-request denominator')
  }
  if (!isRecord(report.metrics?.endpoints) || Object.keys(report.metrics.endpoints).length === 0) {
    errors.push('endpoint percentiles are missing')
  } else {
    const endpointIds = Object.keys(report.metrics.endpoints).sort()
    const expectedEndpointIds = [...PERFORMANCE_ENDPOINT_IDS].sort()
    if (canonicalJson(endpointIds) !== canonicalJson(expectedEndpointIds)) {
      errors.push('endpoint IDs must match the fixed seven-endpoint workload')
    }
    const endpointStats = Object.values(report.metrics.endpoints)
    for (const [endpointId, endpoint] of Object.entries(report.metrics.endpoints)) {
      if (!Number.isInteger(endpoint?.attemptedRequests) || endpoint.attemptedRequests <= 0
          || !Number.isInteger(endpoint?.validRequests) || endpoint.validRequests < 0
          || !Number.isFinite(endpoint.p50Ms)
          || !Number.isFinite(endpoint.p95Ms)
          || !Number.isFinite(endpoint.p99Ms)
          || endpoint.p50Ms > endpoint.p95Ms
          || endpoint.p95Ms > endpoint.p99Ms) errors.push(`endpoint ${endpointId} percentiles are invalid`)
      for (const field of [...classificationFields, 'unexpectedFailures', 'businessAssertionFailures']) {
        if (!Number.isInteger(endpoint?.[field]) || endpoint[field] < 0) errors.push(`endpoint ${endpointId}.${field} is invalid`)
      }
      if (classificationFields.reduce((sum, field) => sum + (endpoint?.[field] ?? 0), 0)
          !== endpoint?.attemptedRequests) {
        errors.push(`endpoint ${endpointId} request classifications are invalid`)
      }
      if (endpoint?.validRequests !== endpoint?.attemptedRequests - endpoint?.transportErrors) {
        errors.push(`endpoint ${endpointId} validRequests must exclude transport errors`)
      }
      if (endpoint?.unexpectedFailures !== endpoint?.timeouts + endpoint?.unexpected5xx) {
        errors.push(`endpoint ${endpointId} failure union is invalid`)
      }
    }
    for (const field of ['attemptedRequests', 'validRequests', ...classificationFields, 'unexpectedFailures', 'businessAssertionFailures']) {
      const total = endpointStats.reduce((sum, endpoint) => sum + (endpoint?.[field] ?? 0), 0)
      if (total !== report.metrics[field]) errors.push(`endpoint ${field} total does not match overall metrics`)
    }
  }
  const expectedGates = evaluatePerformanceMetrics(report.metrics, {
    thresholds: {
      p95Ms: FORMAL_SHAPE.p95Ms,
      p99Ms: FORMAL_SHAPE.p99Ms,
      unexpectedFailureRate: FORMAL_SHAPE.unexpectedFailureRate,
    },
  })
  for (const gateId of ['API04', 'PF01', 'PF02']) {
    if (canonicalJson(report.gates?.[gateId]) !== canonicalJson(expectedGates[gateId])) {
      errors.push(`${gateId} does not match the measured metrics`)
    }
  }
  if (report.gates?.PF01?.status !== 'PASS') errors.push('PF01 must PASS')
  if (report.gates?.PF02?.status !== 'PASS') errors.push('PF02 must PASS')
  if (report.gates?.API04?.status !== 'PASS') errors.push('API04 must PASS')
  if (report.gates?.PF03?.status === 'N/A') {
    validateFirstBaseline(report.gates.PF03, errors)
  } else if (report.gates?.PF03?.status === 'PASS') {
    const pf03 = report.gates.PF03
    if (!GIT_OBJECT_ID.test(pf03.baselineCandidateSha ?? '')
        || pf03.baselineCandidateSha === report.candidateSha
        || !configuredText(pf03.baselineReportId)
        || !Number.isFinite(pf03.regressionRatio)
        || pf03.targetMet !== true
        || pf03.numerator !== 1
        || pf03.denominator !== 1) {
      errors.push('PF03 PASS must reference a qualified prior candidate without self-comparison')
    }
    if (pf03.target !== 'same-fingerprint P95 regression<=20%'
        || pf03.actual !== `P95 regression=${(pf03.regressionRatio * 100).toFixed(2)}%`) {
      errors.push('PF03 actual does not match regressionRatio')
    }
    if (pf03.regressionRatio <= FORMAL_SHAPE.regressionLimit) {
      if (pf03.reason !== null
          || pf03.fastException?.applied !== false
          || pf03.fastException?.reason !== null) errors.push('PF03 normal pass must not claim a fast exception')
    } else {
      const fastExceptionValid = report.metrics.p95Ms <= FORMAL_SHAPE.fastExceptionP95Ms
        && report.metrics.p99Ms <= FORMAL_SHAPE.fastExceptionP99Ms
        && pf03.fastException?.applied === true
        && configuredText(pf03.fastException?.reason)
        && pf03.reason === pf03.fastException.reason
        && !containsCredential(pf03.reason)
      if (!fastExceptionValid) errors.push('PF03 fast exception is not justified by absolute latency and a safe reason')
    }
  } else {
    errors.push('PF03 must PASS or be the exact first-baseline N/A')
  }
  return errors
}

export function resolveInside(repositoryRoot, relativePath) {
  if (!configuredText(relativePath) || path.isAbsolute(relativePath)) throw new Error('path must be repository-relative')
  const root = path.resolve(repositoryRoot)
  const resolved = path.resolve(root, relativePath)
  const relative = path.relative(root, resolved)
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) throw new Error('path escapes repository root')
  return resolved
}

/** Read a regular repository file while rejecting symlinks in every repository-relative component. */
async function readBoundedRegularFile(file, {
  maximumBytes,
  label,
  rejectHardLinks = true,
} = {}) {
  const flags = fsConstants.O_RDONLY | (fsConstants.O_NOFOLLOW ?? 0)
  let handle
  try {
    const pathBefore = await lstat(file)
    if (pathBefore.isSymbolicLink() || !pathBefore.isFile()) throw new Error(`${label} must be a regular non-symlink file`)
    handle = await open(file, flags)
    const before = await handle.stat()
    if (!before.isFile()) throw new Error(`${label} must be a regular file`)
    if (before.dev !== pathBefore.dev || before.ino !== pathBefore.ino) {
      throw new Error(`${label} changed before it was opened`)
    }
    if (rejectHardLinks && before.nlink !== 1) throw new Error(`${label} must not be a hard link (link count must be 1)`)
    if (!Number.isInteger(maximumBytes) || maximumBytes <= 0) throw new Error('maximum file size must be positive')
    if (before.size > maximumBytes) throw new Error(`${label} exceeds its size limit`)

    const buffer = Buffer.alloc(before.size + 1)
    let offset = 0
    while (offset < buffer.length) {
      const { bytesRead } = await handle.read(buffer, offset, buffer.length - offset, offset)
      if (bytesRead === 0) break
      offset += bytesRead
    }
    const after = await handle.stat()
    const pathAfter = await lstat(file)
    if (offset !== before.size
        || after.size !== before.size
        || after.dev !== before.dev
        || after.ino !== before.ino
        || after.nlink !== before.nlink
        || after.mtimeMs !== before.mtimeMs
        || after.ctimeMs !== before.ctimeMs
        || pathAfter.isSymbolicLink()
        || pathAfter.dev !== before.dev
        || pathAfter.ino !== before.ino) {
      throw new Error(`${label} changed while it was being read`)
    }
    return buffer.subarray(0, offset)
  } finally {
    await handle?.close()
  }
}

export async function readSafeRepositoryFile(repositoryRoot, relativePath, maximumBytes = PERFORMANCE_HISTORY_MAX_FILE_BYTES) {
  const absolute = resolveInside(repositoryRoot, relativePath)
  const relative = path.relative(path.resolve(repositoryRoot), absolute)
  let cursor = path.resolve(repositoryRoot)
  for (const segment of relative.split(path.sep)) {
    cursor = path.join(cursor, segment)
    const info = await lstat(cursor)
    if (info.isSymbolicLink()) throw new Error(`repository input must not use a symbolic link: ${relativePath}`)
  }
  return readBoundedRegularFile(absolute, {
    maximumBytes,
    label: `repository input ${relativePath}`,
  })
}

async function defaultGitShow({ repositoryRoot, candidateSha, relativePath }) {
  const { stdout } = await execFileAsync(
    'git',
    ['show', `${candidateSha}:${relativePath}`],
    {
      cwd: repositoryRoot,
      encoding: 'buffer',
      maxBuffer: PERFORMANCE_HISTORY_MAX_FILE_BYTES + 1,
    },
  )
  return Buffer.from(stdout)
}

/** Bind all executable performance inputs to immutable blobs from the candidate commit. */
export async function readCandidatePerformanceInputs({
  repositoryRoot,
  candidateSha,
  configPath,
  gitShow = defaultGitShow,
}) {
  if (!GIT_OBJECT_ID.test(candidateSha ?? '')) throw new Error('candidate SHA must be a full Git object id')
  if (configPath !== CANDIDATE_INPUT_PATHS.config) {
    throw new Error(`performance config path must be exactly ${CANDIDATE_INPUT_PATHS.config}`)
  }
  if (typeof gitShow !== 'function') throw new Error('gitShow must be a function')
  const contents = {}
  const hashes = {}
  for (const [name, relativePath] of Object.entries(CANDIDATE_INPUT_PATHS)) {
    const blob = Buffer.from(await gitShow({ repositoryRoot, candidateSha, relativePath }))
    if (blob.length === 0 || blob.length > PERFORMANCE_HISTORY_MAX_FILE_BYTES) {
      throw new Error(`candidate Git blob ${relativePath} has an invalid size`)
    }
    const worktree = await readSafeRepositoryFile(
      repositoryRoot,
      relativePath,
      PERFORMANCE_HISTORY_MAX_FILE_BYTES,
    )
    if (!blob.equals(worktree)) {
      throw new Error(`worktree input ${relativePath} does not match candidate Git blob`)
    }
    contents[name] = blob
    hashes[name] = createHash('sha256').update(blob).digest('hex')
  }
  return { contents, hashes }
}

async function ensureSafeRepositoryDirectory(repositoryRoot, relativeDirectory, { create = false } = {}) {
  const root = path.resolve(repositoryRoot)
  const rootInfo = await lstat(root)
  if (rootInfo.isSymbolicLink() || !rootInfo.isDirectory()) {
    throw new Error('repository root must be a real directory')
  }
  const absolute = resolveInside(root, relativeDirectory)
  const relative = path.relative(root, absolute)
  let cursor = root
  for (const segment of relative.split(path.sep)) {
    cursor = path.join(cursor, segment)
    try {
      const info = await lstat(cursor)
      if (info.isSymbolicLink()) {
        throw new Error(`performance path must not use a symbolic link: ${path.relative(root, cursor)}`)
      }
      if (!info.isDirectory()) {
        throw new Error(`performance path ancestor must be a directory: ${path.relative(root, cursor)}`)
      }
    } catch (error) {
      if (error?.code !== 'ENOENT') throw error
      if (!create) return null
      await mkdir(cursor, { mode: 0o700 })
      const created = await lstat(cursor)
      if (created.isSymbolicLink() || !created.isDirectory()) {
        throw new Error(`unsafe performance directory creation: ${path.relative(root, cursor)}`)
      }
    }
  }
  return absolute
}

/** Read only the fixed formal baseline archive, rejecting symlinks in every ancestor. */
export async function readPriorPerformanceReports(repositoryRoot) {
  const absolute = await ensureSafeRepositoryDirectory(
    repositoryRoot,
    PERFORMANCE_BASELINE_DIRECTORY,
  )
  if (absolute === null) return []
  const reports = []
  const entries = (await readdir(absolute, { withFileTypes: true }))
    .filter(candidate => candidate.name.endsWith('.json'))
    .sort((left, right) => left.name.localeCompare(right.name))
  if (entries.length > PERFORMANCE_HISTORY_MAX_FILES) {
    throw new Error(`baseline history exceeds the ${PERFORMANCE_HISTORY_MAX_FILES} files limit`)
  }
  let totalBytes = 0
  for (const entry of entries) {
    if (!entry.isFile() || entry.isSymbolicLink()) {
      throw new Error(`unsafe baseline report entry: ${entry.name}`)
    }
    const reportFile = path.join(absolute, entry.name)
    try {
      const bytes = await readBoundedRegularFile(reportFile, {
        maximumBytes: PERFORMANCE_HISTORY_MAX_FILE_BYTES,
        label: `baseline report ${entry.name}`,
      })
      totalBytes += bytes.length
      if (totalBytes > PERFORMANCE_HISTORY_MAX_TOTAL_BYTES) {
        throw new Error('baseline history exceeds the 50 MiB total size limit')
      }
      reports.push(JSON.parse(bytes.toString('utf8')))
    } catch (error) {
      if (error instanceof SyntaxError) {
        throw new Error(`baseline report is not valid JSON: ${entry.name}`)
      }
      throw error
    }
  }
  return reports
}

async function prepareNewTarget(repositoryRoot, relativeFile) {
  const normalized = path.normalize(relativeFile).split(path.sep).join('/')
  if (normalized !== relativeFile) throw new Error(`performance target path is not normalized: ${relativeFile}`)
  const absolute = resolveInside(repositoryRoot, normalized)
  await ensureSafeRepositoryDirectory(repositoryRoot, path.dirname(normalized), { create: true })
  try {
    await lstat(absolute)
    throw new Error(`performance target already exists: ${normalized}`)
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error
  }
  return { relative: normalized, absolute }
}

/**
 * Publish one diagnostic run first, then archive and four release-gate copies atomically.
 * The diagnostic run remains available when formal validation or the second phase fails.
 */
export async function publishPerformanceArtifacts({
  repositoryRoot,
  report,
  runPath,
  archivePath = null,
  evidencePaths = [],
  validationErrors = [],
  linkFile = link,
}) {
  if (!Array.isArray(evidencePaths) || !Array.isArray(validationErrors)) {
    throw new Error('performance publication paths and validation errors must be arrays')
  }
  if ((archivePath === null) !== (evidencePaths.length === 0)) {
    throw new Error('formal publication requires both one baseline archive and release evidence')
  }
  if (archivePath !== null && evidencePaths.length !== 4) {
    throw new Error('formal publication requires exactly four release-gate files')
  }
  const relativeTargets = [runPath, ...(archivePath === null ? [] : [archivePath, ...evidencePaths])]
  if (new Set(relativeTargets).size !== relativeTargets.length) {
    throw new Error('performance publication target paths must be unique')
  }

  // Complete the no-overwrite and ancestry preflight before creating staged content.
  const targets = []
  for (const relativeFile of relativeTargets) {
    targets.push(await prepareNewTarget(repositoryRoot, relativeFile))
  }

  const stagingRoot = await ensureSafeRepositoryDirectory(
    repositoryRoot,
    '.artifacts/performance/.staging',
    { create: true },
  )
  const stagingDirectory = await mkdtemp(path.join(stagingRoot, 'publish-'))
  const content = `${JSON.stringify(report, null, 2)}\n`
  const staged = []
  const publishedFormal = []
  let runPublished = false
  try {
    for (let index = 0; index < targets.length; index += 1) {
      const stagedFile = path.join(stagingDirectory, `${String(index).padStart(2, '0')}.json`)
      await writeFile(stagedFile, content, { encoding: 'utf8', mode: 0o600, flag: 'wx' })
      await chmod(stagedFile, 0o600)
      staged.push(stagedFile)
    }

    await prepareNewTarget(repositoryRoot, targets[0].relative)
    await linkFile(staged[0], targets[0].absolute)
    runPublished = true
    if (validationErrors.length > 0) {
      throw new Error(
        `formal performance report validation failed; diagnostic run preserved at ${targets[0].relative}: ${validationErrors.join('; ')}`,
      )
    }

    for (let index = 1; index < targets.length; index += 1) {
      await prepareNewTarget(repositoryRoot, targets[index].relative)
      await linkFile(staged[index], targets[index].absolute)
      publishedFormal.push(targets[index].absolute)
    }
  } catch (error) {
    const cleanupErrors = []
    for (const published of publishedFormal.reverse()) {
      try {
        await unlink(published)
      } catch (cleanupError) {
        if (cleanupError?.code !== 'ENOENT') cleanupErrors.push(cleanupError)
      }
    }
    if (cleanupErrors.length > 0) {
      throw new AggregateError([error, ...cleanupErrors], 'performance publication rollback failed')
    }
    throw error
  } finally {
    await rm(stagingDirectory, { recursive: true, force: true })
  }

  if (!runPublished) throw new Error('performance diagnostic run was not published')
  return {
    runPath: targets[0].relative,
    archivePath: archivePath === null ? null : targets[1].relative,
    evidencePaths: archivePath === null ? [] : targets.slice(2).map(target => target.relative),
  }
}

/** Fail closed when the candidate or any hashed formal input changes during a run. */
export function assertStablePerformanceInputs({
  startCandidateSha,
  endCandidateSha,
  startHashes,
  endHashes,
}) {
  if (startCandidateSha !== endCandidateSha) throw new Error('performance candidate changed during the run')
  if (canonicalJson(startHashes) !== canonicalJson(endHashes)) {
    throw new Error('performance input changed during the run')
  }
}
