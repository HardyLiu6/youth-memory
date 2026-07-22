import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import {
  chmod,
  link,
  lstat,
  mkdir,
  readFile,
  realpath,
  unlink,
  writeFile,
} from 'node:fs/promises'
import path from 'node:path'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)

const OWNER = 'youth-memory-synthetic-probe'
const SCHEMA_VERSION = 1
const MAX_RESPONSE_BYTES = 256 * 1024
const GIT_OBJECT_ID = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/u
const ENVIRONMENT = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/u
const RUN_DIRECTORY = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/u
const LOCAL_DATE_TIME = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,9})?$/u
const OFFSET_DATE_TIME = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,9})?(Z|([+-])(\d{2}):(\d{2}))$/u
const REPORT_TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/u
const JWT = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/u
const REQUIRED_ITEM_IDS = Object.freeze(['login', 'health', 'food-map-cities'])
const ALLOWED_ITEM_IDS = new Set(REQUIRED_ITEM_IDS)

export const FAILURE_CLASSES = Object.freeze({
  AUTHENTICATION_REJECTED: 'AUTHENTICATION_REJECTED',
  AUTHENTICATION_UNAVAILABLE: 'AUTHENTICATION_UNAVAILABLE',
  UPSTREAM_5XX: 'UPSTREAM_5XX',
  UNEXPECTED_HTTP_STATUS: 'UNEXPECTED_HTTP_STATUS',
  TIMEOUT: 'TIMEOUT',
  CANCELLED: 'CANCELLED',
  NETWORK_ERROR: 'NETWORK_ERROR',
  MALFORMED_RESPONSE: 'MALFORMED_RESPONSE',
  BUSINESS_FAILURE: 'BUSINESS_FAILURE',
  SENSITIVE_DATA: 'SENSITIVE_DATA',
})

const FAILURE_CLASS_VALUES = new Set(Object.values(FAILURE_CLASSES))

export class ProbeFailure extends Error {
  constructor(failureClass) {
    super('Synthetic probe check failed')
    this.name = 'ProbeFailure'
    this.failureClass = failureClass
  }
}

export function classifyHttpStatus(status) {
  if (status === 401) return FAILURE_CLASSES.AUTHENTICATION_REJECTED
  if (Number.isInteger(status) && status >= 500 && status <= 599) return FAILURE_CLASSES.UPSTREAM_5XX
  return FAILURE_CLASSES.UNEXPECTED_HTTP_STATUS
}

/** Verify that a probe is tied to the exact clean Git candidate rooted at this repository. */
export async function assertSyntheticCandidate({
  repositoryRoot,
  candidateSha,
  commandRunner = execFileAsync,
}) {
  try {
    const root = await realpath(repositoryRoot)
    const topLevelOutput = await gitOutput(commandRunner, root, ['rev-parse', '--show-toplevel'])
    const topLevel = await realpath(topLevelOutput)
    if (topLevel !== root) throw new Error('root mismatch')

    const objectFormat = await gitOutput(commandRunner, root, ['rev-parse', '--show-object-format'])
    const expectedLength = objectFormat === 'sha1' ? 40 : objectFormat === 'sha256' ? 64 : 0
    if (expectedLength === 0
        || typeof candidateSha !== 'string'
        || candidateSha.length !== expectedLength
        || !/^[0-9a-f]+$/u.test(candidateSha)) {
      throw new Error('object format mismatch')
    }

    const head = await gitOutput(commandRunner, root, ['rev-parse', 'HEAD'])
    if (head !== candidateSha) throw new Error('HEAD mismatch')
    const status = await gitOutput(
      commandRunner,
      root,
      ['status', '--porcelain=v1', '--untracked-files=all'],
      { trim: false },
    )
    if (status.length !== 0) throw new Error('dirty worktree')
    return { repositoryRoot: root, objectFormat, candidateSha }
  } catch {
    throw new Error('Synthetic probe candidate state is invalid')
  }
}

export function validateLoginEnvelope(body) {
  const envelope = validateEnvelope(body)
  assertExactKeys(envelope.data, ['accessToken', 'expiresAt'])
  if (typeof envelope.data.accessToken !== 'string'
      || envelope.data.accessToken.length > 8192
      || !JWT.test(envelope.data.accessToken)) {
    throw new ProbeFailure(FAILURE_CLASSES.MALFORMED_RESPONSE)
  }
  if (typeof envelope.data.expiresAt !== 'string'
      || envelope.data.expiresAt.length > 64
      || !isBackendOffsetDateTime(envelope.data.expiresAt)) {
    throw new ProbeFailure(FAILURE_CLASSES.MALFORMED_RESPONSE)
  }
  return envelope.data.accessToken
}

export function validateHealthPayload(body) {
  const hasGroups = body !== null && typeof body === 'object' && !Array.isArray(body)
    && Object.hasOwn(body, 'groups')
  assertExactKeys(body, hasGroups ? ['status', 'groups'] : ['status'])
  if (body.status !== 'UP') throw new ProbeFailure(FAILURE_CLASSES.MALFORMED_RESPONSE)
  if (hasGroups && (!Array.isArray(body.groups)
      || body.groups.length !== 2
      || !body.groups.every(group => typeof group === 'string')
      || new Set(body.groups).size !== 2
      || !body.groups.includes('liveness')
      || !body.groups.includes('readiness'))) {
    throw new ProbeFailure(FAILURE_CLASSES.MALFORMED_RESPONSE)
  }
  return { status: 'UP' }
}

export function validateCitiesEnvelope(body) {
  const envelope = validateEnvelope(body)
  if (!Array.isArray(envelope.data)) throw new ProbeFailure(FAILURE_CLASSES.MALFORMED_RESPONSE)
  const cities = envelope.data.map((candidate) => validateCity(candidate))
  return cities
}

export function createPublicProbeReport({
  candidateSha,
  environment,
  startedAt,
  endedAt,
  items,
}) {
  if (!GIT_OBJECT_ID.test(candidateSha ?? '')) throw new Error('candidate SHA must be a full lowercase Git object ID')
  if (!ENVIRONMENT.test(environment ?? '')) throw new Error('environment must use the safe report identifier format')
  if (!isReportTimestamp(startedAt) || !isReportTimestamp(endedAt)
      || Date.parse(endedAt) < Date.parse(startedAt)) {
    throw new Error('probe timestamps must be ordered ISO instants')
  }
  if (!Array.isArray(items) || items.length === 0) throw new Error('probe items must not be empty')

  const publicItems = items.map(toPublicItem)
  if (JSON.stringify(publicItems.map(item => item.id)) !== JSON.stringify(REQUIRED_ITEM_IDS)) {
    throw new Error('probe report must contain the fixed check list in execution order')
  }
  const planned = publicItems.reduce((sum, item) => sum + item.planned, 0)
  const succeeded = publicItems.reduce((sum, item) => sum + item.succeeded, 0)
  return {
    schemaVersion: SCHEMA_VERSION,
    owner: OWNER,
    candidateSha,
    environment,
    startedAt,
    endedAt,
    status: planned === succeeded ? 'PASS' : 'FAIL',
    planned,
    succeeded,
    items: publicItems,
  }
}

export async function runSyntheticProbe({
  baseUrl,
  healthUrl,
  candidateSha,
  environment,
  email,
  password,
  timeoutMs = 10_000,
  fetchImpl = globalThis.fetch,
  now = () => new Date(),
  monotonicNow = () => performance.now(),
  signal,
}) {
  const endpoints = validateEndpoints(baseUrl, healthUrl)
  validateCredentials(email, password)
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 120_000) {
    throw new Error('timeout must be an integer between 1 and 120000 milliseconds')
  }
  if (typeof fetchImpl !== 'function') throw new Error('native-compatible fetch is required')
  if (signal !== undefined && !(signal instanceof AbortSignal)) throw new Error('signal must be an AbortSignal')

  const startedAt = now().toISOString()
  const login = await runItem('login', async () => {
    const body = await requestJson({
      fetchImpl,
      url: endpoints.login,
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email, password }),
      timeoutMs,
      signal,
    })
    return validateLoginEnvelope(body)
  }, monotonicNow)

  const health = await runItem('health', async () => {
    const body = await requestJson({
      fetchImpl,
      url: endpoints.health,
      method: 'GET',
      headers: { accept: 'application/json' },
      timeoutMs,
      signal,
    })
    return validateHealthPayload(body)
  }, monotonicNow)

  const cities = login.item.status === 'PASS'
    ? await runItem('food-map-cities', async () => {
      const body = await requestJson({
        fetchImpl,
        url: endpoints.cities,
        method: 'GET',
        headers: {
          accept: 'application/json',
          authorization: `Bearer ${login.value}`,
        },
        timeoutMs,
        signal,
      })
      return validateCitiesEnvelope(body)
    }, monotonicNow)
    : {
        item: {
          id: 'food-map-cities',
          status: 'FAIL',
          durationMs: 0,
          failureClass: FAILURE_CLASSES.AUTHENTICATION_UNAVAILABLE,
          planned: 1,
          succeeded: 0,
        },
      }

  return createPublicProbeReport({
    candidateSha,
    environment,
    startedAt,
    endedAt: now().toISOString(),
    items: [login.item, health.item, cities.item],
  })
}

export async function writeSyntheticProbeReport({
  repositoryRoot,
  candidateSha,
  outputFile,
  report,
}) {
  if (!GIT_OBJECT_ID.test(candidateSha ?? '')) throw new Error('candidate SHA must be a full lowercase Git object ID')
  const root = await realpath(repositoryRoot)
  const evidenceRoot = path.join(root, '.artifacts', 'synthetic-probe')
  const resolvedOutput = path.resolve(outputFile)
  const relativeOutput = path.relative(evidenceRoot, resolvedOutput)
  const segments = relativeOutput.split(path.sep)
  if (relativeOutput.length === 0
      || relativeOutput.startsWith('..')
      || path.isAbsolute(relativeOutput)
      || segments.length !== 2
      || !RUN_DIRECTORY.test(segments[0])
      || !/^[A-Za-z0-9][A-Za-z0-9._-]*\.json$/u.test(segments[1])
      || segments[1] === '.owner.json') {
    throw new Error('safe output requires .artifacts/synthetic-probe/<run-id>/<report>.json')
  }

  const runDirectory = path.dirname(resolvedOutput)
  await assertNoSymlinkPath(root, runDirectory)
  const existingRun = await statIfPresent(runDirectory)
  if (existingRun && !existingRun.isDirectory()) throw new Error('safe output run path must be a directory')
  if (!existingRun) await mkdir(runDirectory, { recursive: true, mode: 0o700 })
  await assertNoSymlinkPath(root, runDirectory, { requireExisting: true })
  if (await realpath(runDirectory) !== runDirectory) throw new Error('safe output run directory resolved unexpectedly')

  const markerFile = path.join(runDirectory, '.owner.json')
  if (existingRun) {
    await validateOwnerMarker(markerFile, candidateSha)
  } else {
    const marker = `${JSON.stringify({ schemaVersion: SCHEMA_VERSION, owner: OWNER, candidateSha }, null, 2)}\n`
    try {
      await writeFile(markerFile, marker, { encoding: 'utf8', mode: 0o600, flag: 'wx' })
    } catch (error) {
      if (error?.code !== 'EEXIST') throw error
      await validateOwnerMarker(markerFile, candidateSha)
    }
  }
  await chmod(runDirectory, 0o700)
  await chmod(markerFile, 0o600)

  const outputState = await statIfPresent(resolvedOutput)
  if (outputState) throw new Error('safe output report target already exists; no-clobber publication refused')
  const publicReport = createPublicProbeReport(report)
  if (publicReport.candidateSha !== candidateSha) throw new Error('report candidate SHA does not match output ownership')

  const temporaryFile = path.join(runDirectory, `.${path.basename(resolvedOutput)}.${process.pid}.${randomUUID()}.tmp`)
  try {
    await writeFile(temporaryFile, `${JSON.stringify(publicReport, null, 2)}\n`, {
      encoding: 'utf8',
      mode: 0o600,
      flag: 'wx',
    })
    try {
      await link(temporaryFile, resolvedOutput)
    } catch (error) {
      if (error?.code === 'EEXIST') {
        throw new Error('safe output report target already exists; no-clobber publication refused')
      }
      throw error
    }
    await unlink(temporaryFile)
  } catch (error) {
    await unlink(temporaryFile).catch(() => {})
    throw error
  }
  return publicReport
}

function validateEnvelope(body) {
  assertExactKeys(body, ['code', 'data', 'message', 'timestamp'])
  if (!Number.isInteger(body.code)) throw new ProbeFailure(FAILURE_CLASSES.MALFORMED_RESPONSE)
  if (body.code !== 0) throw new ProbeFailure(FAILURE_CLASSES.BUSINESS_FAILURE)
  if (typeof body.message !== 'string' || body.message.length < 1 || body.message.length > 200
      || typeof body.timestamp !== 'string' || body.timestamp.length > 64
      || !isBackendLocalDateTime(body.timestamp)) {
    throw new ProbeFailure(FAILURE_CLASSES.MALFORMED_RESPONSE)
  }
  if (containsSensitiveData(body.message) || containsSensitiveData(body.timestamp)) {
    throw new ProbeFailure(FAILURE_CLASSES.SENSITIVE_DATA)
  }
  return body
}

function validateCity(candidate) {
  const keys = [
    'cityAdcode',
    'cityCode',
    'cityName',
    'coffeeCount',
    'latitude',
    'longitude',
    'openToMeetCount',
    'provinceAdcode',
    'provinceName',
    'visibleMemberCount',
  ]
  assertExactKeys(candidate, keys)
  for (const code of [candidate.cityCode, candidate.cityAdcode, candidate.provinceAdcode]) {
    if (typeof code !== 'string' || !/^\d{6}$/u.test(code)) {
      throw new ProbeFailure(FAILURE_CLASSES.MALFORMED_RESPONSE)
    }
  }
  for (const name of [candidate.cityName, candidate.provinceName]) {
    if (typeof name !== 'string' || name.length < 1 || name.length > 100) {
      throw new ProbeFailure(FAILURE_CLASSES.MALFORMED_RESPONSE)
    }
  }
  if (!Number.isFinite(candidate.longitude) || candidate.longitude < -180 || candidate.longitude > 180
      || !Number.isFinite(candidate.latitude) || candidate.latitude < -90 || candidate.latitude > 90) {
    throw new ProbeFailure(FAILURE_CLASSES.MALFORMED_RESPONSE)
  }
  const counts = [candidate.visibleMemberCount, candidate.openToMeetCount, candidate.coffeeCount]
  if (counts.some(count => !Number.isSafeInteger(count) || count < 0)
      || candidate.openToMeetCount > candidate.visibleMemberCount
      || candidate.coffeeCount > candidate.visibleMemberCount) {
    throw new ProbeFailure(FAILURE_CLASSES.MALFORMED_RESPONSE)
  }
  if (Object.values(candidate).some(containsSensitiveData)) {
    throw new ProbeFailure(FAILURE_CLASSES.SENSITIVE_DATA)
  }
  return { ...candidate }
}

function assertExactKeys(value, expectedKeys) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new ProbeFailure(FAILURE_CLASSES.MALFORMED_RESPONSE)
  }
  const actual = Object.keys(value).sort()
  const expected = [...expectedKeys].sort()
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new ProbeFailure(FAILURE_CLASSES.MALFORMED_RESPONSE)
  }
}

function containsSensitiveData(value) {
  if (typeof value !== 'string') return false
  return /(?:[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}|Bearer\s+\S+|[A-Za-z0-9_-]{6,}\.[A-Za-z0-9_-]{6,}\.[A-Za-z0-9_-]{6,}|https?:\/\/\S+\?\S+|X-Amz-(?:Signature|Credential|Security-Token)|(?:password|passwd|secret|token|api[-_]?key)\s*[=:]\s*\S+|-----BEGIN [A-Z ]+PRIVATE KEY-----)/iu.test(value)
}

function isBackendLocalDateTime(value) {
  const match = typeof value === 'string' ? value.match(LOCAL_DATE_TIME) : null
  return match !== null && isValidCalendarFields(match.slice(1, 7).map(Number))
}

function isBackendOffsetDateTime(value) {
  const match = typeof value === 'string' ? value.match(OFFSET_DATE_TIME) : null
  if (!match || !isValidCalendarFields(match.slice(1, 7).map(Number))) return false
  if (match[7] !== 'Z') {
    const offsetHour = Number(match[9])
    const offsetMinute = Number(match[10])
    if (offsetHour > 18 || offsetMinute > 59 || (offsetHour === 18 && offsetMinute !== 0)) return false
  }
  return Number.isFinite(Date.parse(value))
}

function isValidCalendarFields([year, month, day, hour, minute, second]) {
  if (year < 1 || month < 1 || month > 12 || day < 1
      || hour < 0 || hour > 23 || minute < 0 || minute > 59 || second < 0 || second > 59) {
    return false
  }
  const date = new Date(0)
  date.setUTCFullYear(year, month - 1, day)
  date.setUTCHours(hour, minute, second, 0)
  return date.getUTCFullYear() === year
    && date.getUTCMonth() === month - 1
    && date.getUTCDate() === day
    && date.getUTCHours() === hour
    && date.getUTCMinutes() === minute
    && date.getUTCSeconds() === second
}

function isReportTimestamp(value) {
  if (typeof value !== 'string' || !REPORT_TIMESTAMP.test(value)) return false
  const parsed = new Date(value)
  return Number.isFinite(parsed.getTime()) && parsed.toISOString() === value
}

function toPublicItem(item) {
  if (!item || !ALLOWED_ITEM_IDS.has(item.id)) throw new Error('probe item ID is invalid')
  if (!['PASS', 'FAIL'].includes(item.status)) throw new Error('probe item status is invalid')
  if (!Number.isFinite(item.durationMs) || item.durationMs < 0) throw new Error('probe item duration is invalid')
  if (item.planned !== 1 || ![0, 1].includes(item.succeeded)) throw new Error('probe item counts are invalid')
  if ((item.status === 'PASS' && (item.succeeded !== 1 || item.failureClass !== null))
      || (item.status === 'FAIL' && (item.succeeded !== 0 || !FAILURE_CLASS_VALUES.has(item.failureClass)))) {
    throw new Error('probe item result is internally inconsistent')
  }
  return {
    id: item.id,
    status: item.status,
    durationMs: Math.round(item.durationMs * 1000) / 1000,
    failureClass: item.failureClass,
    planned: item.planned,
    succeeded: item.succeeded,
  }
}

async function runItem(id, operation, monotonicNow) {
  const started = monotonicNow()
  try {
    const value = await operation()
    return {
      value,
      item: {
        id,
        status: 'PASS',
        durationMs: elapsed(started, monotonicNow()),
        failureClass: null,
        planned: 1,
        succeeded: 1,
      },
    }
  } catch (error) {
    return {
      item: {
        id,
        status: 'FAIL',
        durationMs: elapsed(started, monotonicNow()),
        failureClass: error instanceof ProbeFailure && FAILURE_CLASS_VALUES.has(error.failureClass)
          ? error.failureClass
          : FAILURE_CLASSES.NETWORK_ERROR,
        planned: 1,
        succeeded: 0,
      },
    }
  }
}

function elapsed(started, ended) {
  return Number.isFinite(started) && Number.isFinite(ended) ? Math.max(0, ended - started) : 0
}

async function requestJson({ fetchImpl, url, method, headers, body, timeoutMs, signal }) {
  const controller = new AbortController()
  let timedOut = false
  let externallyCancelled = signal?.aborted === true
  const cancelFromCaller = () => {
    externallyCancelled = true
    if (!controller.signal.aborted) controller.abort(new Error('probe cancelled'))
  }
  if (signal) signal.addEventListener('abort', cancelFromCaller, { once: true })
  if (externallyCancelled) cancelFromCaller()
  const timeout = setTimeout(() => {
    if (!controller.signal.aborted) {
      timedOut = true
      controller.abort(new Error('probe request timeout'))
    }
  }, timeoutMs)

  try {
    const rawFetchPromise = Promise.resolve().then(() => fetchImpl(url, {
      method,
      headers,
      body,
      signal: controller.signal,
      cache: 'no-store',
      redirect: 'error',
    }))
    const response = await rawFetchPromise
    if (!response || !Number.isInteger(response.status)) {
      throw new ProbeFailure(FAILURE_CLASSES.MALFORMED_RESPONSE)
    }
    if (response.status !== 200) {
      await response.body?.cancel().catch(() => {})
      throw new ProbeFailure(classifyHttpStatus(response.status))
    }
    return await readBoundedJson(response)
  } catch (error) {
    if (error instanceof ProbeFailure) throw error
    if (timedOut) throw new ProbeFailure(FAILURE_CLASSES.TIMEOUT)
    if (externallyCancelled) throw new ProbeFailure(FAILURE_CLASSES.CANCELLED)
    throw new ProbeFailure(FAILURE_CLASSES.NETWORK_ERROR)
  } finally {
    clearTimeout(timeout)
    if (signal) signal.removeEventListener('abort', cancelFromCaller)
  }
}

async function readBoundedJson(response) {
  const contentType = response.headers?.get?.('content-type') ?? ''
  if (!/^application\/(?:json|[A-Z0-9!#$&^_.+-]+\+json)(?:\s*;|$)/iu.test(contentType)) {
    await response.body?.cancel().catch(() => {})
    throw new ProbeFailure(FAILURE_CLASSES.MALFORMED_RESPONSE)
  }
  if (!response.body || typeof response.body.getReader !== 'function') {
    throw new ProbeFailure(FAILURE_CLASSES.MALFORMED_RESPONSE)
  }
  const reader = response.body.getReader()
  const chunks = []
  let size = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > MAX_RESPONSE_BYTES) {
        await reader.cancel().catch(() => {})
        throw new ProbeFailure(FAILURE_CLASSES.MALFORMED_RESPONSE)
      }
      chunks.push(value)
    }
  } finally {
    reader.releaseLock()
  }
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(concatenate(chunks, size))
    return JSON.parse(text)
  } catch {
    throw new ProbeFailure(FAILURE_CLASSES.MALFORMED_RESPONSE)
  }
}

function concatenate(chunks, size) {
  const result = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) {
    result.set(chunk, offset)
    offset += chunk.byteLength
  }
  return result
}

function validateEndpoints(baseUrl, healthUrl) {
  const base = safeUrl(baseUrl, 'base URL')
  if (base.pathname !== '/') throw new Error('base URL must not contain a path')
  const health = healthUrl === undefined
    ? new URL('/actuator/health', base)
    : safeUrl(healthUrl, 'health URL')
  if (health.pathname !== '/actuator/health') throw new Error('health URL must end at /actuator/health')
  return {
    login: new URL('/api/v1/auth/login', base).toString(),
    health: health.toString(),
    cities: new URL('/api/v1/food-map/cities', base).toString(),
  }
}

function safeUrl(input, label) {
  let value
  try {
    value = new URL(input)
  } catch {
    throw new Error(`${label} must be an absolute HTTP(S) URL`)
  }
  if (!['http:', 'https:'].includes(value.protocol)
      || value.username || value.password || value.search || value.hash) {
    throw new Error(`${label} must not contain credentials, query parameters or a fragment`)
  }
  return value
}

function validateCredentials(email, password) {
  if (typeof email !== 'string' || email.length < 3 || email.length > 254 || !email.includes('@')) {
    throw new Error('SYNTHETIC_EMAIL must contain a valid synthetic account identifier')
  }
  if (typeof password !== 'string' || password.length < 1 || password.length > 1024) {
    throw new Error('SYNTHETIC_PASSWORD must be set')
  }
}

async function assertNoSymlinkPath(root, target, { requireExisting = false } = {}) {
  const relative = path.relative(root, target)
  if (relative.startsWith('..') || path.isAbsolute(relative)) throw new Error('safe output path escaped the repository')
  let cursor = root
  for (const segment of relative.split(path.sep).filter(Boolean)) {
    cursor = path.join(cursor, segment)
    const state = await statIfPresent(cursor)
    if (!state) {
      if (requireExisting) throw new Error('safe output path does not exist')
      return
    }
    if (state.isSymbolicLink()) throw new Error('safe output path must not contain symlinks')
  }
}

async function validateOwnerMarker(markerFile, candidateSha) {
  const state = await statIfPresent(markerFile)
  if (!state || !state.isFile() || state.isSymbolicLink()) throw new Error('safe output directory ownership marker is invalid')
  let marker
  try {
    marker = JSON.parse(await readFile(markerFile, 'utf8'))
  } catch {
    throw new Error('safe output directory ownership marker is invalid')
  }
  const expected = { schemaVersion: SCHEMA_VERSION, owner: OWNER, candidateSha }
  if (JSON.stringify(marker) !== JSON.stringify(expected)) {
    throw new Error('safe output directory ownership marker does not match candidate')
  }
}

async function statIfPresent(file) {
  try {
    return await lstat(file)
  } catch (error) {
    if (error?.code === 'ENOENT') return null
    throw error
  }
}

async function gitOutput(commandRunner, repositoryRoot, args, { trim = true } = {}) {
  const result = await commandRunner('git', args, {
    cwd: repositoryRoot,
    encoding: 'utf8',
    maxBuffer: 64 * 1024,
  })
  if (!result || typeof result.stdout !== 'string' || result.stdout.length > 64 * 1024) {
    throw new Error('invalid Git output')
  }
  return trim ? result.stdout.trim() : result.stdout
}
