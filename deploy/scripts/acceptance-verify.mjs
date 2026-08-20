#!/usr/bin/env node
import { execFile } from 'node:child_process'
import { realpath } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { promisify } from 'node:util'
import { fileURLToPath } from 'node:url'

import {
  assertCleanWorktree,
  assertDockerComposeVersion,
  assertExactMigrationVersions,
  assertRuntimeContextIntegrity,
  composeArguments,
  expectedMigrationVersions,
  mergeAcceptanceEnvironment,
  readOwnedState,
} from './acceptance-lib.mjs'
import {
  validateEmptyBusinessBaseline,
  validateMediaFetchResults,
  validatePresignedAccess,
  validateSyntheticMediaTransition,
} from './acceptance-verification.mjs'

const execFileAsync = promisify(execFile)
const repositoryRoot = await realpath(resolve(dirname(fileURLToPath(import.meta.url)), '../..'))

if (process.argv.includes('--help')) {
  console.log('Usage: node deploy/scripts/acceptance-verify.mjs --state <absolute-state-file>')
  process.exit(0)
}

await assertDockerComposeVersion()
const stateFile = argumentValue('--state')
await assertCleanWorktree(repositoryRoot)
const state = await readOwnedState(stateFile, repositoryRoot, { requireCurrentHead: true })
await assertRuntimeContextIntegrity(state)
const environment = state.validatedEnvironment
const processEnvironment = mergeAcceptanceEnvironment(process.env, environment)
for (const required of ['ADMIN_BOOTSTRAP_EMAIL', 'ADMIN_BOOTSTRAP_PASSWORD', 'POSTGRES_USER', 'POSTGRES_DB']) {
  if (!environment[required]) throw new Error(`Acceptance environment is missing ${required}`)
}

await waitForJson(`http://127.0.0.1:${state.ports.backend}/actuator/health`, ({ status }) => status === 'UP')
await waitForText(`http://127.0.0.1:${state.ports.frontend}/healthz`, (text) => text.trim() === 'ok')
await waitForJson(`http://127.0.0.1:${state.ports.mailpitHttp}/api/v1/info`, () => true)
const initialMailbox = await fetchJson(`http://127.0.0.1:${state.ports.mailpitHttp}/api/v1/messages`)
const messages = Array.isArray(initialMailbox.messages) ? initialMailbox.messages : []
if (messages.length !== 0) throw new Error('Acceptance Mailpit is not empty before verification')

const failedMigrations = await postgresScalar(state,
  'SELECT count(*) FROM flyway_schema_history WHERE success = false')
if (failedMigrations !== '0') throw new Error('Flyway contains failed migrations')
const appliedMigrations = Number(await postgresScalar(state,
  'SELECT count(*) FROM flyway_schema_history WHERE success = true'))
if (!Number.isInteger(appliedMigrations) || appliedMigrations < 1) throw new Error('Flyway did not apply a migration baseline')
const appliedVersions = await postgresLines(state,
  'SELECT version FROM flyway_schema_history WHERE success = true AND version IS NOT NULL ORDER BY installed_rank')
assertExactMigrationVersions(await expectedMigrationVersions(state.runtimeContext), appliedVersions)
const baselineCounts = await businessCounts(state)
validateEmptyBusinessBaseline(baselineCounts)

const buckets = [
  'youth-memory-avatar',
  environment.MEDIA_CARD_BACKGROUND_BUCKET ?? 'youth-memory-card-background',
  'youth-memory-memories',
  'youth-memory-site',
  'youth-memory-temp',
]
for (const bucket of buckets) await verifyPrivateBucket(state, bucket)

const apiBase = `http://127.0.0.1:${state.ports.frontend}/api/v1`
const login = await apiJson(`${apiBase}/auth/login`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    email: environment.ADMIN_BOOTSTRAP_EMAIL,
    password: environment.ADMIN_BOOTSTRAP_PASSWORD,
  }),
})
const token = requiredString(login.data?.accessToken, 'Acceptance login did not return an access token')
const form = new FormData()
form.append('purpose', 'AVATAR')
form.append('file', new Blob([tinyPng()], { type: 'image/png' }), 'acceptance.png')
const upload = await apiJson(`${apiBase}/media`, {
  method: 'POST',
  headers: { Authorization: `Bearer ${token}` },
  body: form,
})
const assetId = requiredString(upload.data?.id, 'Acceptance media upload did not return an asset id')
const access = await apiJson(`${apiBase}/media/${encodeURIComponent(assetId)}/access-url`, {
  headers: { Authorization: `Bearer ${token}` },
})
const accessUrl = requiredString(access.data?.url, 'Acceptance media access did not return a URL')
const parsedAccessUrl = validatePresignedAccess({
  accessUrl,
  responseTtl: access.data?.expiresInSeconds,
  expectedMinioPort: state.ports.minio,
})
const anonymousUrl = new URL(parsedAccessUrl.pathname, parsedAccessUrl.origin)
const anonymousResponse = await fetch(anonymousUrl, { signal: AbortSignal.timeout(10_000) })
const mediaResponse = await fetch(accessUrl, { signal: AbortSignal.timeout(10_000) })
const mediaBytes = await mediaResponse.arrayBuffer()
validateMediaFetchResults({
  anonymousStatus: anonymousResponse.status,
  signedStatus: mediaResponse.status,
  signedByteLength: mediaBytes.byteLength,
})
const afterCounts = await businessCounts(state)
validateSyntheticMediaTransition(baselineCounts, afterCounts)

console.log(JSON.stringify({
  status: 'PASS',
  candidateSha: state.candidateSha,
  projectName: state.projectName,
  services: 6,
  flywayMigrations: appliedMigrations,
  baselineBeforeSyntheticChecks: baselineCounts,
  afterSyntheticChecks: afterCounts,
  syntheticMediaAssetsCreated: afterCounts.mediaAssets - baselineCounts.mediaAssets,
  browserPresignedMedia: true,
}))

async function postgresScalar(ownedState, sql) {
  const lines = await postgresLines(ownedState, sql)
  return lines.join('\n').trim()
}

async function postgresLines(ownedState, sql) {
  const args = composeArguments(ownedState, [
    'exec', '-T', 'postgres',
    'psql', '-v', 'ON_ERROR_STOP=1',
    '-U', environment.POSTGRES_USER,
    '-d', environment.POSTGRES_DB,
    '-Atc', sql,
  ])
  const { stdout } = await execFileAsync('docker', args, {
    cwd: repositoryRoot,
    env: processEnvironment,
    encoding: 'utf8',
  })
  return stdout.split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
}

async function verifyPrivateBucket(ownedState, bucket) {
  await execFileAsync('docker', composeArguments(ownedState, [
    'run', '--rm', '--no-deps', 'minio-init', 'verify', bucket,
  ]), { cwd: repositoryRoot, env: processEnvironment, encoding: 'utf8' })
}

async function businessCounts(ownedState) {
  const [row] = await postgresLines(ownedState, `SELECT
    (SELECT count(*) FROM users),
    (SELECT count(*) FROM users WHERE role = 'ADMIN' AND account_status = 'ACTIVE'),
    (SELECT count(*) FROM users WHERE role <> 'ADMIN' OR role IS NULL),
    (SELECT count(*) FROM user_contacts),
    (SELECT count(*) FROM city_catalog),
    (SELECT count(*) FROM food_map_profiles),
    (SELECT count(*) FROM food_map_profile_tags),
    (SELECT count(*) FROM media_assets),
    (SELECT count(*) FROM invite_codes),
    (SELECT count(*) FROM admin_audit_logs),
    (SELECT count(*) FROM contact_view_logs),
    (SELECT count(*) FROM member_activity_events)`)
  const values = row?.split('|').map(Number) ?? []
  if (values.length !== 12 || values.some((value) => !Number.isSafeInteger(value) || value < 0)) {
    throw new Error('Unable to read exact P0 business table counts')
  }
  const [totalUsers, activeAdmins, nonAdminUsers, userContacts, cityCatalog, foodMapProfiles,
    foodMapProfileTags, mediaAssets, inviteCodes, adminAuditLogs, contactViewLogs,
    memberActivityEvents] = values
  return { totalUsers, activeAdmins, nonAdminUsers, userContacts, cityCatalog, foodMapProfiles,
    foodMapProfileTags, mediaAssets, inviteCodes, adminAuditLogs, contactViewLogs,
    memberActivityEvents }
}

async function apiJson(url, options) {
  const response = await fetch(url, { ...options, signal: AbortSignal.timeout(15_000) })
  const body = await response.json().catch(() => null)
  if (!response.ok || body?.code !== 0) throw new Error(`Acceptance API check failed with HTTP ${response.status}`)
  return body
}

async function waitForJson(url, predicate) {
  return waitFor(url, async (response) => response.ok && predicate(await response.json()))
}

async function fetchJson(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(5_000) })
  if (!response.ok) throw new Error(`Acceptance control-plane check failed with HTTP ${response.status}`)
  return response.json()
}

async function waitForText(url, predicate) {
  return waitFor(url, async (response) => response.ok && predicate(await response.text()))
}

async function waitFor(url, predicate) {
  const deadline = Date.now() + 120_000
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(5_000) })
      if (await predicate(response)) return
    } catch {
      // A bounded readiness poll retries without exposing internal response details.
    }
    await new Promise((resolveWait) => setTimeout(resolveWait, 1_000))
  }
  throw new Error('Acceptance service readiness timed out')
}

function argumentValue(name) {
  const index = process.argv.indexOf(name)
  if (index < 0) throw new Error(`${name} is required`)
  const value = process.argv[index + 1]
  if (!value || value.startsWith('--')) throw new Error(`${name} requires a value`)
  return value
}

function requiredString(value, message) {
  if (typeof value !== 'string' || value.length === 0) throw new Error(message)
  return value
}

function tinyPng() {
  return Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
    'base64',
  )
}
