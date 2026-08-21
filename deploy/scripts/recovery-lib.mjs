import { createHash } from 'node:crypto'
import { chmod, lstat, mkdir, realpath, writeFile } from 'node:fs/promises'
import { dirname, join, relative, resolve, sep } from 'node:path'

export const RECOVERY_APPLICATION_KEYS = Object.freeze([
  'JWT_SECRET',
  'INVITE_CODE_PEPPER',
  'CONTACT_ENCRYPTION_CURRENT_KEY_ID',
  'CONTACT_ENCRYPTION_KEYS_V1',
  'ADMIN_BOOTSTRAP_EMAIL',
  'ADMIN_BOOTSTRAP_PASSWORD',
  'MEDIA_CARD_BACKGROUND_BUCKET',
  'MEDIA_CARD_BACKGROUND_MAX_BYTES',
  'MEDIA_CARD_BACKGROUND_MAX_PIXELS',
])

export function recoveryBucketNames(cardBackgroundBucket = 'youth-memory-card-background') {
  if (typeof cardBackgroundBucket !== 'string'
      || !/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(cardBackgroundBucket)) {
    throw new Error('Recovery card-background bucket is invalid')
  }
  const buckets = [
    'youth-memory-avatar',
    cardBackgroundBucket,
    'youth-memory-memories',
    'youth-memory-site',
    'youth-memory-temp',
  ]
  if (new Set(buckets).size !== buckets.length) throw new Error('Recovery bucket names must be distinct')
  return Object.freeze(buckets)
}

export const RECOVERY_BUCKETS = recoveryBucketNames()

export const P0_TABLES = Object.freeze([
  'city_catalog',
  'district_catalog',
  'users',
  'user_contacts',
  'food_map_profiles',
  'food_map_profile_tags',
  'media_assets',
  'user_card_styles',
  'invite_codes',
  'admin_audit_logs',
  'contact_view_logs',
  'member_activity_events',
])

export const ROLLBACK_TRIGGERS = Object.freeze({
  flyway: 'ANY_MIGRATION_FAILURE',
  health: 'HEALTH_NOT_UP',
  p0: 'ANY_P0_GATE_FAILURE',
  privacy: 'ANY_PRIVACY_GATE_FAILURE',
  dataObject: 'DATABASE_OR_OBJECT_MISMATCH',
  s0s1: 'ANY_S0_OR_S1',
  errorThreshold: 'TIMEOUT_OR_UNEXPECTED_5XX_RATE_GTE_1_PERCENT',
})

const SHA256 = /^[0-9a-f]{64}$/
const IMAGE_ID = /^sha256:[0-9a-f]{64}$/
const PROJECT = /^ym-acceptance-[0-9a-f]{12}-[0-9a-f]{6,}$/
const RUN_ID = /^[a-z0-9][a-z0-9-]{0,39}$/
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const DISTRICT_CODE = /^\d{6}$/
const CARD_BACKGROUNDS = new Set(['GRAIN', 'FILMSTRIP', 'CONTOUR', 'BLUEPRINT', 'CAMPUS', 'WARM', 'CUSTOM'])
const CARD_ACCENTS = new Set(['DEFAULT', 'FILM', 'BLUE', 'GREEN'])
const CARD_AVATAR_SHAPES = new Set(['CIRCLE', 'SQUIRCLE'])
const CURRENT_STATUSES = new Set([
  'WORKING', 'POSTGRADUATE', 'POSTGRADUATE_PREP', 'OVERSEAS', 'FREELANCE', 'JOB_SEEKING', 'OTHER',
])
const CONTACT_TYPES = new Set(['WECHAT', 'QQ', 'PHONE', 'EMAIL', 'WEIBO', 'XIAOHONGSHU', 'DOUYIN', 'OTHER'])
const LOCATION_PRECISIONS = new Set(['CITY', 'DISTRICT', 'PRECISE'])
const AVAILABILITY_STATUSES = new Set(['OPEN_TO_MEET', 'LIMITED_AVAILABILITY', 'PASSING_BY'])
const FOOD_TAGS = new Set(['COFFEE', 'MILK_TEA', 'HOT_POT', 'BBQ', 'CANTEEN_MEMORY', 'CITY_WALK', 'WEEKEND_MEAL', 'OTHER'])
const MODERATION_STATUSES = new Set(['NORMAL', 'HIDDEN'])
const SENSITIVE_API_FIELD_KEYS = new Set([
  'email', 'emailnormalized', 'loginemail', 'password', 'passwordhash', 'accesstoken', 'refreshtoken',
  'authtoken', 'bearertoken', 'jwttoken', 'authorization', 'authorizationheader', 'encryptedvalue',
  'encryptionkeyid', 'ciphertext', 'contactvalue', 'objectkey', 'storagekey', 'storageobjectkey',
  'bucket', 'bucketname', 'storagebucket', 'storagebucketname', 'url', 'accessurl', 'backgroundurl',
  'objecturl', 'mediaurl', 'fileurl', 'downloadurl', 'signedurl', 'presignedurl', 'storageurl',
  'secret', 'keyid',
])

export function assertDistinctRecoveryRuns(source, target) {
  if (!source || !target || source.candidateSha !== target.candidateSha) {
    throw new Error('Recovery source and target must use the same candidate SHA')
  }
  if (!PROJECT.test(source.projectName ?? '') || !PROJECT.test(target.projectName ?? '')
      || source.projectName === target.projectName) {
    throw new Error('Recovery source and target projects must be distinct owned acceptance projects')
  }
  const sourcePorts = Object.values(source.ports ?? {})
  const targetPorts = Object.values(target.ports ?? {})
  if (sourcePorts.length !== 7 || targetPorts.length !== 7
      || new Set([...sourcePorts, ...targetPorts]).size !== sourcePorts.length + targetPorts.length) {
    throw new Error('Recovery source and target ports must be completely distinct')
  }
  const sourceVolumes = Object.values(source.volumes ?? ownedVolumes(source.projectName))
  const targetVolumes = Object.values(target.volumes ?? ownedVolumes(target.projectName))
  if (sourceVolumes.length !== 2 || targetVolumes.length !== 2
      || new Set([...sourceVolumes, ...targetVolumes]).size !== sourceVolumes.length + targetVolumes.length) {
    throw new Error('Recovery source and target volumes must be completely distinct')
  }
}

export function buildRecoveryCommandPlan({ source, target, backupDirectory, sourceImageIds }) {
  assertDistinctRecoveryRuns(source, target)
  assertImmutableImageIds(sourceImageIds, sourceImageIds)
  if (typeof backupDirectory !== 'string' || !backupDirectory.endsWith('/private-backup')) {
    throw new Error('Recovery private backup directory is invalid')
  }
  const compose = (state, args) => ['compose', '--project-name', state.projectName, ...args]
  return Object.freeze([
    command('START_SOURCE', 'docker', compose(source, ['up', '-d', '--wait'])),
    command('SEED_SOURCE', 'native-fetch', ['p0-seed']),
    command('VERIFY_SOURCE', 'native-fetch', ['p0-preflight']),
    command('QUIESCE_APPS', 'docker', compose(source, ['stop', 'frontend', 'backend'])),
    command('PROVE_QUIESCENCE', 'docker', compose(source, ['ps', '--status', 'running', '--services', 'frontend', 'backend'])),
    command('CAPTURE_RECOVERY_POINT', 'clock', ['utc-now']),
    command('POSTGRES_BACKUP', 'pg_dump', ['--format=custom', '--no-owner', '--no-privileges', '--file', join(backupDirectory, 'postgres.dump')]),
    command('MINIO_BACKUP', 'minio-mc-pinned', ['backup-five-private-buckets', backupDirectory]),
    command('VERIFY_BACKUP', 'local-hash', ['joint-manifest']),
    command('CREATE_POST_BACKUP_MARKER', 'controlled-marker', ['database-and-object']),
    command('CAPTURE_SIMULATED_FAILURE', 'clock', ['utc-now']),
    command('STOP_SOURCE_INFRA', 'docker', compose(source, ['stop', 'postgres', 'minio', 'minio-init', 'mailpit'])),
    command('START_TARGET_INFRA', 'docker', compose(target, ['up', '-d', '--wait', 'postgres', 'minio', 'mailpit'])),
    command('RESTORE_POSTGRES', 'pg_restore', ['--clean', '--if-exists', '--no-owner', '--no-privileges', join(backupDirectory, 'postgres.dump')]),
    command('RESTORE_MINIO', 'minio-mc-pinned', ['restore-five-private-buckets', backupDirectory]),
    command('TAG_IMMUTABLE_IMAGES', 'docker', ['tag-by-image-id', sourceImageIds.backend, sourceImageIds.frontend]),
    command('START_TARGET_APPS_NO_BUILD', 'docker', compose(target, ['up', '-d', '--no-build', '--wait', 'backend', 'frontend'])),
    command('FRESH_LOGIN_AND_VERIFY', 'native-fetch', ['p0-recovery-verification']),
    command('CAPTURE_RECOVERED_AT', 'clock', ['utc-now']),
  ])
}

export function assertQuiesced(evidence) {
  if (!Array.isArray(evidence?.runningServices) || evidence.runningServices.length !== 0
      || evidence.backendReachable !== false || evidence.frontendReachable !== false) {
    throw new Error('Recovery source applications were not proven quiesced')
  }
}

export function validateJointSnapshot(source, target) {
  validateSnapshot(source, false)
  validateSnapshot(target, true)
  for (const field of ['databaseFingerprint', 'objectInventoryFingerprint', 'activeMediaFingerprint']) {
    if (source[field] !== target[field]) throw new Error(`Joint recovery snapshot fingerprint mismatch: ${field}`)
  }
  for (const field of ['databaseRows', 'objectCount', 'activeMediaCount']) {
    if (source[field] !== target[field]) throw new Error(`Joint recovery snapshot count mismatch: ${field}`)
  }
  if (target.postBackupMarkerPresent) throw new Error('Post-backup marker unexpectedly exists in recovery target')
}

export function resolvePostBackupMarkerPresence({ databaseStatus, objectPresent }) {
  if (!['t', 'f'].includes(databaseStatus) || typeof objectPresent !== 'boolean') {
    throw new Error('Post-backup marker probes are not authoritative')
  }
  return databaseStatus === 't' || objectPresent
}

export function assertP0PrivacyEvidence({ loginEmail, contactPlaintext, evidence }) {
  if (typeof loginEmail !== 'string' || loginEmail.length === 0
      || typeof contactPlaintext !== 'string' || contactPlaintext.length === 0) {
    throw new Error('P0 privacy secrets are missing from in-memory verification')
  }
  requireExact(evidence, [
    'login', 'currentAccount', 'profile', 'directory', 'mapProfile', 'mapMembers', 'contacts',
  ], 'P0 privacy evidence')
  for (const envelope of Object.values(evidence)) validateApiEnvelope(envelope)
  requireExact(evidence.login.data, ['accessToken', 'expiresAt'], 'Login DTO')
  requireExact(evidence.currentAccount.data,
    ['userId', 'role', 'accountStatus', 'rejectionReason', 'capabilities'], 'Current account DTO')
  validateProfile(evidence.profile.data)
  validatePage(evidence.directory.data, validateDirectoryUser, 'Directory page DTO')
  validateMapProfile(evidence.mapProfile.data)
  validatePage(evidence.mapMembers.data, validateMapMember, 'Map members page DTO')
  validateContacts(evidence.contacts.data)
  const accessToken = evidence.login.data.accessToken
  if (typeof accessToken !== 'string' || accessToken.length === 0) throw new Error('Login DTO access token is invalid')

  const publicEvidence = structuredClone(evidence)
  delete publicEvidence.login.data.accessToken
  const serialized = JSON.stringify(publicEvidence)
  for (const secret of [loginEmail, contactPlaintext, accessToken]) {
    if (serialized.includes(secret)) throw new Error('P0 privacy evidence leaked a sensitive value')
  }
  assertNoInternalApiFields(publicEvidence)
  return true
}

export function assertRestoredObjectExport(expected, actual, {
  maxObjects = 10_000,
  maxTotalBytes = 512 * 1024 * 1024,
  maxObjectBytes = 20 * 1024 * 1024,
} = {}) {
  for (const evidence of [expected, actual]) {
    requireExact(evidence, ['objectFiles', 'metadataSha256', 'metadataCount'], 'Object export evidence')
    if (!SHA256.test(evidence.metadataSha256 ?? '') || !Array.isArray(evidence.objectFiles)
        || evidence.objectFiles.length > maxObjects || evidence.metadataCount !== evidence.objectFiles.length) {
      throw new Error('Object export exceeded its evidence bound or metadata count drifted')
    }
    let prior = ''
    let total = 0
    for (const entry of evidence.objectFiles) {
      requireExact(entry, ['path', 'size', 'sha256'], 'Object export entry')
      if (typeof entry.path !== 'string' || entry.path.length === 0 || entry.path.startsWith('/')
          || entry.path.split('/').includes('..') || entry.path <= prior
          || !Number.isSafeInteger(entry.size) || entry.size < 0 || entry.size > maxObjectBytes
          || !SHA256.test(entry.sha256 ?? '')) throw new Error('Object export entry is invalid or outside its bound')
      prior = entry.path
      total += entry.size
      if (total > maxTotalBytes) throw new Error('Object export exceeded its total byte bound')
    }
  }
  if (expected.metadataSha256 !== actual.metadataSha256 || expected.metadataCount !== actual.metadataCount) {
    throw new Error('Restored object metadata drifted')
  }
  if (JSON.stringify(expected.objectFiles) !== JSON.stringify(actual.objectFiles)) {
    throw new Error('Restored object key, count, size or content hash drifted')
  }
  return {
    objectCount: actual.objectFiles.length,
    totalBytes: actual.objectFiles.reduce((sum, entry) => sum + entry.size, 0),
    contentManifestSha256: hashCanonical(actual.objectFiles),
  }
}

export function canonicalizeObjectMetadataRecords(records, objectIdentities, options = {}) {
  if (Object.keys(options).some((key) => key !== 'allowMcAttrs')
      || (Object.hasOwn(options, 'allowMcAttrs') && typeof options.allowMcAttrs !== 'boolean')) {
    throw new Error('Recovery metadata canonicalization options are invalid')
  }
  const allowMcAttrs = options.allowMcAttrs === true
  if (!Array.isArray(records) || !Array.isArray(objectIdentities)
      || records.length > 10_000 || records.length !== objectIdentities.length) {
    throw new Error('Recovery metadata record count is invalid')
  }
  const objectsByBasename = new Map()
  for (const identity of objectIdentities) {
    requireExact(identity, ['path', 'size'], 'Recovery metadata object identity')
    if (!validObjectPath(identity.path)
        || !Number.isSafeInteger(identity.size) || identity.size < 0) {
      throw new Error('Recovery metadata object identity is invalid')
    }
    const basename = identity.path.split('/').at(-1)
    if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,255}$/.test(basename)) {
      throw new Error('Recovery metadata basename is unsafe')
    }
    if (objectsByBasename.has(basename)) {
      throw new Error('Recovery metadata basename is ambiguous')
    }
    objectsByBasename.set(basename, identity)
  }
  const seenPaths = new Set()
  const canonicalRecords = records.map((text) => {
    if (typeof text !== 'string' || text.length === 0) throw new Error('Recovery metadata record is invalid')
    let record
    try { record = JSON.parse(text) } catch { throw new Error('Recovery metadata record contains malformed JSON') }
    const required = ['status', 'name', 'size', 'etag', 'type', 'metadata']
    const optional = ['lastModified', 'checksum']
    const keys = Object.keys(record ?? {})
    if (!required.every((key) => keys.includes(key))
        || keys.some((key) => !required.includes(key) && !optional.includes(key))) {
      throw new Error('Recovery metadata record schema is not the strict whitelist')
    }
    const identity = objectsByBasename.get(record.name)
    if (record.status !== 'success' || record.type !== 'file' || !identity
        || record.size !== identity.size || seenPaths.has(identity.path)
        || typeof record.etag !== 'string' || !/^[0-9a-f]{32}(?:-[1-9][0-9]*)?$/i.test(record.etag)) {
      throw new Error('Recovery metadata record does not match one object')
    }
    if (Object.hasOwn(record, 'lastModified') && !validMcTimestamp(record.lastModified)) {
      throw new Error('Recovery metadata lastModified is invalid')
    }
    if (Object.hasOwn(record, 'checksum')) validateIgnoredChecksum(record.checksum)
    if (!record.metadata || typeof record.metadata !== 'object' || Array.isArray(record.metadata)) {
      throw new Error('Recovery metadata headers are invalid')
    }
    const normalizedMetadata = new Map()
    const seenMetadataKeys = new Set()
    let metadataBytes = 0
    for (const [key, value] of Object.entries(record.metadata)) {
      if (!/^[!#$%&'*+\-.^_`|~0-9A-Za-z]{1,128}$/.test(key)
          || typeof value !== 'string' || value.length > 8 * 1024
          || /[\u0000-\u001f\u007f]/.test(value)) {
        throw new Error('Recovery metadata header is unsafe')
      }
      const normalizedKey = key.toLowerCase()
      if (seenMetadataKeys.has(normalizedKey)) {
        throw new Error('Recovery metadata header is ambiguous')
      }
      seenMetadataKeys.add(normalizedKey)
      if (['__proto__', 'prototype', 'constructor'].includes(normalizedKey)) {
        throw new Error('Recovery metadata header is unsafe')
      }
      if (normalizedKey === 'x-amz-meta-mc-attrs') {
        if (!allowMcAttrs) throw new Error('Recovery source metadata contains internal mc-attrs')
        continue
      }
      metadataBytes += Buffer.byteLength(normalizedKey) + Buffer.byteLength(value)
      if (normalizedMetadata.size >= 64 || metadataBytes > 64 * 1024) {
        throw new Error('Recovery metadata headers exceeded their bound')
      }
      normalizedMetadata.set(normalizedKey, value)
    }
    const contentType = normalizedMetadata.get('content-type')
    if (typeof contentType !== 'string'
        || !/^[A-Za-z0-9!#$&^_.+-]+\/[A-Za-z0-9!#$&^_.+-]+(?:\s*;\s*[^;\r\n]+)*$/.test(contentType)) {
      throw new Error('Recovery metadata content-type is invalid')
    }
    seenPaths.add(identity.path)
    return {
      path: identity.path,
      size: identity.size,
      metadata: [...normalizedMetadata.entries()].sort(([left], [right]) => left < right ? -1 : left > right ? 1 : 0),
    }
  })
  if (seenPaths.size !== objectIdentities.length) throw new Error('Recovery metadata records do not cover every object')
  return canonicalRecords.sort((left, right) => left.path < right.path ? -1 : left.path > right.path ? 1 : 0)
}

export function canonicalizeObjectInventoryRecords(records, allowedBuckets = RECOVERY_BUCKETS) {
  if (!Array.isArray(records) || records.length > 10_000) {
    throw new Error('Recovery inventory record count is invalid')
  }
  if (!Array.isArray(allowedBuckets) || allowedBuckets.length !== RECOVERY_BUCKETS.length
      || new Set(allowedBuckets).size !== allowedBuckets.length) {
    throw new Error('Recovery inventory bucket contract is invalid')
  }
  const paths = new Set()
  return records.map((text) => {
    if (typeof text !== 'string' || text.length === 0) throw new Error('Recovery inventory record is invalid')
    let record
    try { record = JSON.parse(text) } catch { throw new Error('Recovery inventory record contains malformed JSON') }
    requireExact(record, [
      'status', 'type', 'lastModified', 'size', 'key', 'etag', 'url', 'versionOrdinal', 'storageClass',
    ], 'Recovery inventory record')
    if (record.status !== 'success' || record.type !== 'file' || !validMcTimestamp(record.lastModified)
        || !Number.isSafeInteger(record.size) || record.size < 0
        || typeof record.etag !== 'string' || !/^[0-9a-f]{32}(?:-[1-9][0-9]*)?$/i.test(record.etag)
        || !Number.isSafeInteger(record.versionOrdinal) || record.versionOrdinal < 1
        || typeof record.storageClass !== 'string' || !/^[A-Z0-9_-]{1,64}$/.test(record.storageClass)
        || !validObjectPath(record.key)
        || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,255}$/.test(record.key.split('/').at(-1))) {
      throw new Error('Recovery inventory record is invalid')
    }
    let url
    try { url = new URL(record.url) } catch { throw new Error('Recovery inventory URL is invalid') }
    let bucket
    try { bucket = decodeURIComponent(url.pathname.slice(1, -1)) } catch { throw new Error('Recovery inventory URL is invalid') }
    if (url.origin !== 'http://minio:9000' || url.username || url.password
        || url.search || url.hash || url.pathname !== `/${bucket}/` || !allowedBuckets.includes(bucket)) {
      throw new Error('Recovery inventory URL is invalid')
    }
    const path = `${bucket}/${record.key}`
    if (paths.has(path)) throw new Error('Recovery inventory path is duplicated')
    paths.add(path)
    return { path, size: record.size, storageClass: record.storageClass }
  }).sort((left, right) => left.path < right.path ? -1 : left.path > right.path ? 1 : 0)
}

function validObjectPath(path) {
  return typeof path === 'string' && path.length > 0 && path.length <= 1024
    && path === path.normalize('NFC') && !path.startsWith('/') && !path.includes('\\')
    && !/[\u0000-\u001f\u007f]/.test(path)
    && path.split('/').every((part) => part !== '' && part !== '.' && part !== '..')
}

function validMcTimestamp(value) {
  if (typeof value !== 'string') return false
  const match = value.match(/^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.(\d{1,9}))?Z$/)
  if (!match) return false
  const milliseconds = (match[2] ?? '').padEnd(3, '0').slice(0, 3)
  const normalized = `${match[1]}.${milliseconds}Z`
  const parsed = Date.parse(normalized)
  return Number.isFinite(parsed) && new Date(parsed).toISOString() === normalized
}

function validateIgnoredChecksum(checksum) {
  if (!checksum || typeof checksum !== 'object' || Array.isArray(checksum)
      || Object.keys(checksum).length === 0 || Object.keys(checksum).length > 8) {
    throw new Error('Recovery metadata checksum is invalid')
  }
  for (const [key, value] of Object.entries(checksum)) {
    if (!/^[A-Z0-9-]{1,32}$/.test(key) || typeof value !== 'string'
        || value.length === 0 || value.length > 256 || /[\u0000-\u001f\u007f]/.test(value)) {
      throw new Error('Recovery metadata checksum is invalid')
    }
  }
}

export function waitForBoundedChild(child, {
  timeoutMs,
  killGraceMs = 2_000,
  setTimer = setTimeout,
  clearTimer = clearTimeout,
} = {}) {
  if (!child?.once || typeof child.kill !== 'function' || !Number.isInteger(timeoutMs) || timeoutMs < 1
      || !Number.isInteger(killGraceMs) || killGraceMs < 1) {
    return Promise.reject(new Error('Bounded child process configuration is invalid'))
  }
  return new Promise((resolveWait, reject) => {
    let settled = false
    let timedOut = false
    let graceTimer
    const timeoutError = new Error('Recovery child process timed out')
    const finish = (error) => {
      if (settled) return
      settled = true
      clearTimer(timeoutTimer)
      if (graceTimer !== undefined) clearTimer(graceTimer)
      if (error) reject(error)
      else resolveWait()
    }
    const timeoutTimer = setTimer(() => {
      if (settled) return
      timedOut = true
      try { child.kill('SIGTERM') } catch { finish(timeoutError); return }
      graceTimer = setTimer(() => {
        if (settled) return
        try { child.kill('SIGKILL') } catch { /* timeout still settles below */ }
        finish(timeoutError)
      }, killGraceMs)
    }, timeoutMs)
    child.once('error', (error) => finish(timedOut ? timeoutError : error))
    child.once('exit', (code, signal) => {
      if (timedOut) finish(timeoutError)
      else if (code === 0) finish()
      else finish(new Error(`Recovery child process exited unsuccessfully (${signal ?? code})`))
    })
  })
}

export function assertRecoveryObjectives({ recoveryPointAt, simulatedFailureAt, recoveredAt }) {
  const recoveryPoint = timestamp(recoveryPointAt)
  const failure = timestamp(simulatedFailureAt)
  const recovered = timestamp(recoveredAt)
  if (failure < recoveryPoint || recovered < failure) throw new Error('Recovery timestamp order is invalid')
  const rpoSeconds = Math.ceil((failure - recoveryPoint) / 1000)
  const rtoSeconds = Math.ceil((recovered - failure) / 1000)
  if (rpoSeconds > 86_400) throw new Error('Recovery RPO exceeds 86400 seconds')
  if (rtoSeconds > 14_400) throw new Error('Recovery RTO exceeds 14400 seconds')
  return { rpoSeconds, rtoSeconds }
}

export function assertImmutableImageIds(sourceImageIds, targetImageIds) {
  if (!exactKeys(sourceImageIds, ['backend', 'frontend']) || !exactKeys(targetImageIds, ['backend', 'frontend'])
      || Object.values(sourceImageIds).some((id) => !IMAGE_ID.test(id ?? ''))
      || Object.values(targetImageIds).some((id) => !IMAGE_ID.test(id ?? ''))
      || sourceImageIds.backend !== targetImageIds.backend
      || sourceImageIds.frontend !== targetImageIds.frontend) {
    throw new Error('Recovery immutable application image IDs are invalid or drifted')
  }
}

export async function executeRecoveryWorkflow({ phases, runPhase, cleanup }) {
  if (!Array.isArray(phases) || phases.length === 0 || typeof runPhase !== 'function' || typeof cleanup !== 'function') {
    throw new Error('Recovery workflow dependencies are invalid')
  }
  const completedPhases = []
  let operationError
  try {
    for (const phase of phases) {
      await runPhase(phase)
      completedPhases.push(phase)
    }
  } catch (error) {
    operationError = error
  }
  let cleanupError
  try {
    await cleanup()
  } catch (error) {
    cleanupError = error
  }
  if (operationError && cleanupError) {
    throw new AggregateError([...flatten(operationError), ...flatten(cleanupError)], 'Recovery operation and cleanup both failed')
  }
  if (operationError) throw operationError
  if (cleanupError) throw cleanupError
  return { completedPhases }
}

export async function cleanupRecoveryRuns({ source, target, down, assertAbsent, removeRuntime, removeEnvironment }) {
  const errors = []
  for (const state of [source, target]) {
    try { await down(state) } catch (error) { errors.push(...flatten(error)) }
    try { await assertAbsent(state) } catch (error) { errors.push(...flatten(error)) }
  }
  if (errors.length > 0) {
    throw new AggregateError(errors, 'Recovery cleanup failed; state, credentials, runtime and volumes retained for diagnosis')
  }
  for (const state of [source, target]) {
    try { await removeRuntime(state) } catch (error) { errors.push(...flatten(error)) }
    try { await removeEnvironment(state) } catch (error) { errors.push(...flatten(error)) }
  }
  if (errors.length > 0) {
    throw new AggregateError(errors, 'Recovery cleanup failed while removing owned runtime state')
  }
}

export async function createRecoveryWorkspace({ repositoryRoot, candidateSha, runId }) {
  if (!/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(candidateSha ?? '')) throw new Error('Recovery candidate SHA is invalid')
  if (!RUN_ID.test(runId ?? '')) throw new Error('Recovery run-id is invalid')
  const root = await realpath(repositoryRoot)
  const artifacts = join(root, '.artifacts')
  await makeOwnedDirectory(artifacts, root)
  const recoveryRoot = join(artifacts, 'recovery')
  await makeOwnedDirectory(recoveryRoot, artifacts)
  const workspace = join(recoveryRoot, `${candidateSha.slice(0, 12)}-${runId}`)
  await rejectExisting(workspace)
  await mkdir(workspace, { mode: 0o700 })
  await chmod(workspace, 0o700)
  await mkdir(join(workspace, 'private-backup'), { mode: 0o700 })
  await chmod(join(workspace, 'private-backup'), 0o700)
  await assertOwnedPath(workspace, recoveryRoot)
  return workspace
}

export async function writeRecoveryReport(reportPath, report, workspace) {
  validateRecoveryReport(report)
  const ownedWorkspace = await realpath(workspace)
  const output = resolve(reportPath)
  if (dirname(output) !== ownedWorkspace || output !== join(ownedWorkspace, 'recovery-report.json')) {
    throw new Error('Recovery report path is not the owned workspace report path')
  }
  await assertOwnedPath(ownedWorkspace, dirname(ownedWorkspace))
  await writeFile(output, `${JSON.stringify(report, null, 2)}\n`, { encoding: 'utf8', mode: 0o600, flag: 'wx' })
  await chmod(output, 0o600)
}

export function validateRecoveryReport(report) {
  assertNoSensitiveContent(report)
  if (report?.status === 'FAIL') {
    requireExact(report, [
      'schemaVersion', 'status', 'candidateSha', 'runId', 'startedAt', 'completedAt',
      'failedPhase', 'failureCode', 'sourceStatePath', 'targetStatePath',
      'diagnosticsRetained', 'backupRetained', 'cleanup',
    ], 'Recovery failure report')
    if (report.schemaVersion !== 1 || !/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(report.candidateSha ?? '')
        || !RUN_ID.test(report.runId ?? '') || !/^[A-Z][A-Z0-9_]{2,63}$/.test(report.failedPhase ?? '')
        || !/^[A-Z][A-Z0-9_]{2,63}$/.test(report.failureCode ?? '')
        || typeof report.sourceStatePath !== 'string' || typeof report.targetStatePath !== 'string'
        || typeof report.diagnosticsRetained !== 'boolean' || report.backupRetained !== true) {
      throw new Error('Recovery failure diagnostic evidence is invalid')
    }
    if (timestamp(report.completedAt) < timestamp(report.startedAt)) {
      throw new Error('Recovery failure report timestamp order is invalid')
    }
    requireExact(report.cleanup, [
      'status', 'sourceResourcesAbsent', 'targetResourcesAbsent', 'credentialsDeleted',
      'runtimeDeleted', 'backupRetained',
    ], 'Recovery failure cleanup')
    const cleanupPassed = report.cleanup.status === 'PASS'
      && report.cleanup.sourceResourcesAbsent === true && report.cleanup.targetResourcesAbsent === true
      && report.cleanup.credentialsDeleted === true && report.cleanup.runtimeDeleted === true
      && report.diagnosticsRetained === false
    const cleanupFailed = report.cleanup.status === 'FAIL'
      && report.cleanup.credentialsDeleted === false && report.cleanup.runtimeDeleted === false
      && report.diagnosticsRetained === true
    if ((!cleanupPassed && !cleanupFailed) || report.cleanup.backupRetained !== true) {
      throw new Error('Recovery failure diagnostics must remain retained')
    }
    return
  }
  requireExact(report, [
    'schemaVersion', 'status', 'candidateSha', 'runId', 'startedAt', 'recoveryPointAt',
    'simulatedFailureAt', 'recoveredAt', 'completedAt', 'source', 'target', 'backup',
    'sourceSnapshot', 'targetSnapshot', 'checks', 'objectives', 'gates', 'rollback', 'cleanup',
  ], 'Recovery report')
  if (report.schemaVersion !== 1 || report.status !== 'PASS'
      || !/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(report.candidateSha ?? '')
      || !RUN_ID.test(report.runId ?? '')) throw new Error('Recovery report header is invalid')
  const reportTimes = ['startedAt', 'recoveryPointAt', 'simulatedFailureAt', 'recoveredAt', 'completedAt']
    .map((field) => timestamp(report[field]))
  if (reportTimes.some((value, index) => index > 0 && value < reportTimes[index - 1])) {
    throw new Error('Recovery report timestamp order is invalid')
  }
  validateRunSummary(report.source)
  validateRunSummary(report.target)
  if (report.source.projectName === report.target.projectName) throw new Error('Recovery report projects overlap')
  requireExact(report.backup, [
    'manifestSha256', 'postgresSha256', 'objectInventorySha256', 'objectCount', 'bucketCount', 'privateBackupRetained',
  ], 'Recovery backup')
  if (![report.backup.manifestSha256, report.backup.postgresSha256, report.backup.objectInventorySha256].every((hash) => SHA256.test(hash ?? ''))
      || !nonnegative(report.backup.objectCount) || report.backup.bucketCount !== RECOVERY_BUCKETS.length
      || report.backup.privateBackupRetained !== true) throw new Error('Recovery backup evidence is invalid')
  validateSnapshot(report.sourceSnapshot, false)
  validateSnapshot(report.targetSnapshot, true)
  validateJointSnapshot(report.sourceSnapshot, report.targetSnapshot)
  if (report.backup.objectCount !== report.sourceSnapshot.objectCount) {
    throw new Error('Recovery backup object count does not match the source snapshot')
  }
  requireExact(report.checks, [
    'flyway', 'health', 'profile', 'directory', 'map', 'contactDecrypt', 'adminAudit',
    'anonymous403', 'signed200', 'presignedTtlSeconds', 'privacy', 'dataObjectConsistency',
    'postBackupMarkerAbsent',
  ], 'Recovery checks')
  const booleans = Object.entries(report.checks).filter(([key]) => key !== 'presignedTtlSeconds')
  if (booleans.some(([, value]) => value !== true)
      || !Number.isInteger(report.checks.presignedTtlSeconds)
      || report.checks.presignedTtlSeconds < 1 || report.checks.presignedTtlSeconds > 300) {
    throw new Error('Recovery verification checks did not all pass')
  }
  requireExact(report.objectives, ['rpoSeconds', 'rpoLimitSeconds', 'rtoSeconds', 'rtoLimitSeconds'], 'Recovery objectives')
  const objectives = assertRecoveryObjectives(report)
  if (report.objectives.rpoSeconds !== objectives.rpoSeconds || report.objectives.rtoSeconds !== objectives.rtoSeconds
      || report.objectives.rpoLimitSeconds !== 86_400 || report.objectives.rtoLimitSeconds !== 14_400) {
    throw new Error('Recovery objective evidence is inconsistent')
  }
  requireExact(report.gates, ['ST04', 'ST06'], 'Recovery gates')
  for (const name of ['ST04', 'ST06']) {
    requireExact(report.gates[name], ['status', 'actual'], `${name} gate`)
    if (report.gates[name].status !== 'PASS' || report.gates[name].actual !== '1/1') {
      throw new Error(`${name} gate did not pass`)
    }
  }
  validateRollbackBaseline(report.rollback, report.candidateSha)
  requireExact(report.cleanup, [
    'status', 'sourceResourcesAbsent', 'targetResourcesAbsent', 'credentialsDeleted',
    'runtimeDeleted', 'backupRetained',
  ], 'Recovery cleanup')
  if (report.cleanup.status !== 'PASS'
      || Object.entries(report.cleanup).filter(([key]) => key !== 'status').some(([, value]) => value !== true)) {
    throw new Error('Recovery cleanup evidence is invalid')
  }
}

export function validateRollbackBaseline(baseline, candidateSha) {
  requireExact(baseline, ['candidateSha', 'imageIds', 'jointManifestSha256', 'triggers', 'trafficSwitch'], 'Rollback baseline')
  if (baseline.candidateSha !== candidateSha) throw new Error('Rollback baseline candidate drift')
  assertImmutableImageIds(baseline.imageIds, baseline.imageIds)
  if (!SHA256.test(baseline.jointManifestSha256 ?? '')) throw new Error('Rollback joint manifest hash is invalid')
  requireExact(baseline.triggers, Object.keys(ROLLBACK_TRIGGERS), 'Rollback triggers')
  if (Object.entries(ROLLBACK_TRIGGERS).some(([key, value]) => baseline.triggers[key] !== value)) {
    throw new Error('Rollback trigger contract is incomplete')
  }
  if (baseline.trafficSwitch !== 'NOT_EXECUTED') throw new Error('Local rollback rehearsal cannot claim a production traffic switch')
}

export function hashCanonical(value) {
  return createHash('sha256').update(JSON.stringify(canonical(value))).digest('hex')
}

function validateSnapshot(snapshot, requireMarkerField) {
  requireExact(snapshot, [
    'databaseFingerprint', 'objectInventoryFingerprint', 'activeMediaFingerprint',
    'databaseRows', 'objectCount', 'activeMediaCount', 'postBackupMarkerPresent',
  ], 'Recovery snapshot')
  if (![snapshot.databaseFingerprint, snapshot.objectInventoryFingerprint, snapshot.activeMediaFingerprint]
    .every((hash) => SHA256.test(hash ?? ''))
      || !nonnegative(snapshot.databaseRows) || !nonnegative(snapshot.objectCount)
      || !nonnegative(snapshot.activeMediaCount) || typeof snapshot.postBackupMarkerPresent !== 'boolean') {
    throw new Error('Recovery snapshot schema is invalid')
  }
  if (!requireMarkerField && snapshot.postBackupMarkerPresent !== false) {
    throw new Error('Source recovery snapshot cannot contain a post-backup marker')
  }
}

function validateRunSummary(summary) {
  requireExact(summary, ['projectName', 'serviceCount'], 'Recovery run summary')
  if (!PROJECT.test(summary.projectName ?? '') || summary.serviceCount !== 6) throw new Error('Recovery run summary is invalid')
}

function validateApiEnvelope(envelope) {
  requireExact(envelope, ['code', 'message', 'data', 'timestamp'], 'API response envelope')
  if (envelope.code !== 0 || typeof envelope.message !== 'string' || typeof envelope.timestamp !== 'string') {
    throw new Error('API response envelope is invalid for privacy verification')
  }
}

function validateProfile(profile) {
  requireExact(profile, [
    'nickname', 'realName', 'className', 'major', 'graduationYear', 'currentCityCode', 'currentStatus',
    'bio', 'directoryVisible', 'showRealName', 'showAvatar', 'avatarAssetId', 'contacts', 'cardStyle',
  ], 'Profile DTO')
  validateNullableString(profile.nickname, 'Profile DTO nickname')
  validateString(profile.realName, 'Profile DTO real name')
  validateNullableString(profile.className, 'Profile DTO class name')
  validateNullableString(profile.major, 'Profile DTO major')
  validateNullableInteger(profile.graduationYear, 'Profile DTO graduation year')
  validateNullableCityCode(profile.currentCityCode, 'Profile DTO current city')
  validateNullableEnum(profile.currentStatus, CURRENT_STATUSES, 'Profile DTO current status')
  validateNullableString(profile.bio, 'Profile DTO bio')
  validateBooleanFields(profile, ['directoryVisible', 'showRealName', 'showAvatar'], 'Profile DTO')
  validateNullableUuid(profile.avatarAssetId, 'Profile DTO avatar asset')
  validateContacts(profile.contacts)
  validateCardStyle(profile.cardStyle)
}

function validateDirectoryUser(user) {
  requireExact(user, [
    'userId', 'nickname', 'realName', 'className', 'major', 'graduationYear', 'currentCityCode',
    'currentStatus', 'bio', 'avatarAssetId', 'contacts',
  ], 'Directory user DTO')
  validateUuid(user.userId, 'Directory user DTO user identifier')
  validateNullableString(user.nickname, 'Directory user DTO nickname')
  validateNullableString(user.realName, 'Directory user DTO real name')
  validateNullableString(user.className, 'Directory user DTO class name')
  validateNullableString(user.major, 'Directory user DTO major')
  validateNullableInteger(user.graduationYear, 'Directory user DTO graduation year')
  validateNullableCityCode(user.currentCityCode, 'Directory user DTO current city')
  validateNullableEnum(user.currentStatus, CURRENT_STATUSES, 'Directory user DTO current status')
  validateNullableString(user.bio, 'Directory user DTO bio')
  validateNullableUuid(user.avatarAssetId, 'Directory user DTO avatar asset')
  validateContacts(user.contacts)
}

function validateMapProfile(profile) {
  requireExact(profile, [
    'cityCode', 'districtCode', 'locationLat', 'locationLng', 'locationText', 'locationPrecision',
    'availabilityStatus', 'foodTags', 'message', 'visible', 'moderationStatus',
    'privacyPolicyVersion', 'privacyConfirmedAt', 'updatedAt',
  ], 'Map profile DTO')
  validateNullableCityCode(profile.cityCode, 'Map profile DTO city')
  validateDistrictCode(profile.districtCode, 'Map profile DTO')
  validateNullableCoordinate(profile.locationLat, -90, 90, 'Map profile DTO latitude')
  validateNullableCoordinate(profile.locationLng, -180, 180, 'Map profile DTO longitude')
  validateNullableString(profile.locationText, 'Map profile DTO location text')
  validateEnum(profile.locationPrecision, LOCATION_PRECISIONS, 'Map profile DTO location precision')
  validateNullableEnum(profile.availabilityStatus, AVAILABILITY_STATUSES, 'Map profile DTO availability')
  validateEnumArray(profile.foodTags, FOOD_TAGS, 'Map profile DTO food tags')
  validateNullableString(profile.message, 'Map profile DTO message')
  validateBooleanFields(profile, ['visible'], 'Map profile DTO')
  validateEnum(profile.moderationStatus, MODERATION_STATUSES, 'Map profile DTO moderation status')
  validateNullableString(profile.privacyPolicyVersion, 'Map profile DTO privacy policy version')
  validateNullableString(profile.privacyConfirmedAt, 'Map profile DTO privacy confirmation time')
  validateNullableString(profile.updatedAt, 'Map profile DTO update time')
}

function validateMapMember(member) {
  requireExact(member, [
    'userId', 'nickname', 'realName', 'avatarAssetId', 'cityCode', 'districtCode', 'locationLat', 'locationLng',
    'locationText', 'availabilityStatus', 'foodTags', 'message', 'contacts', 'updatedAt',
  ], 'Map member DTO')
  validateUuid(member.userId, 'Map member DTO user identifier')
  validateNullableString(member.nickname, 'Map member DTO nickname')
  validateNullableString(member.realName, 'Map member DTO real name')
  validateNullableUuid(member.avatarAssetId, 'Map member DTO avatar asset')
  validateCityCode(member.cityCode, 'Map member DTO city')
  validateDistrictCode(member.districtCode, 'Map member DTO')
  validateNullableCoordinate(member.locationLat, -90, 90, 'Map member DTO latitude')
  validateNullableCoordinate(member.locationLng, -180, 180, 'Map member DTO longitude')
  validateNullableString(member.locationText, 'Map member DTO location text')
  validateEnum(member.availabilityStatus, AVAILABILITY_STATUSES, 'Map member DTO availability')
  validateEnumArray(member.foodTags, FOOD_TAGS, 'Map member DTO food tags')
  validateNullableString(member.message, 'Map member DTO message')
  validateString(member.updatedAt, 'Map member DTO update time')
  validateContacts(member.contacts)
}

function validateCardStyle(cardStyle) {
  const booleanKeys = [
    'showAvatar', 'showRealNameBadge', 'showBio', 'showCity', 'showGraduationYear', 'showClassName',
    'showCurrentStatus',
  ]
  requireExact(cardStyle, [
    'background', 'backgroundAssetId', 'accent', 'avatarShape', 'showAvatar', 'showRealNameBadge',
    'showBio', 'showCity', 'showGraduationYear', 'showClassName', 'showCurrentStatus',
  ], 'Card style DTO')
  if (!CARD_BACKGROUNDS.has(cardStyle.background)
      || !CARD_ACCENTS.has(cardStyle.accent)
      || !CARD_AVATAR_SHAPES.has(cardStyle.avatarShape)
      || booleanKeys.some((key) => typeof cardStyle[key] !== 'boolean')
      || (cardStyle.backgroundAssetId !== null
        && (typeof cardStyle.backgroundAssetId !== 'string' || !UUID.test(cardStyle.backgroundAssetId)))
      || (cardStyle.background === 'CUSTOM') !== (cardStyle.backgroundAssetId !== null)) {
    throw new Error('Card style DTO values are invalid')
  }
}

function validateDistrictCode(districtCode, label) {
  if (districtCode !== null && (typeof districtCode !== 'string' || !DISTRICT_CODE.test(districtCode))) {
    throw new Error(`${label} district code is invalid`)
  }
}

function validateString(value, label) {
  if (typeof value !== 'string') throw new Error(`${label} is invalid`)
}

function validateNullableString(value, label) {
  if (value !== null) validateString(value, label)
}

function validateNullableInteger(value, label) {
  if (value !== null && !Number.isInteger(value)) throw new Error(`${label} is invalid`)
}

function validateUuid(value, label) {
  if (typeof value !== 'string' || !UUID.test(value)) throw new Error(`${label} is invalid`)
}

function validateNullableUuid(value, label) {
  if (value !== null) validateUuid(value, label)
}

function validateCityCode(value, label) {
  if (typeof value !== 'string' || !DISTRICT_CODE.test(value)) throw new Error(`${label} is invalid`)
}

function validateNullableCityCode(value, label) {
  if (value !== null) validateCityCode(value, label)
}

function validateEnum(value, values, label) {
  if (typeof value !== 'string' || !values.has(value)) throw new Error(`${label} is invalid`)
}

function validateNullableEnum(value, values, label) {
  if (value !== null) validateEnum(value, values, label)
}

function validateEnumArray(value, values, label) {
  if (!Array.isArray(value) || value.some((item) => typeof item !== 'string' || !values.has(item))) {
    throw new Error(`${label} is invalid`)
  }
}

function validateNullableCoordinate(value, minimum, maximum, label) {
  if (value !== null && (typeof value !== 'number' || !Number.isFinite(value)
      || value < minimum || value > maximum)) {
    throw new Error(`${label} is invalid`)
  }
}

function validateBooleanFields(value, keys, label) {
  if (keys.some((key) => typeof value[key] !== 'boolean')) throw new Error(`${label} boolean field is invalid`)
}

function validateContacts(contacts) {
  if (!Array.isArray(contacts)) throw new Error('Contact DTO collection is invalid')
  for (const contact of contacts) {
    requireExact(contact, ['type', 'maskedValue', 'visibleToActiveUsers'], 'Contact DTO')
    validateEnum(contact.type, CONTACT_TYPES, 'Contact DTO type')
    validateString(contact.maskedValue, 'Contact DTO masked value')
    validateBooleanFields(contact, ['visibleToActiveUsers'], 'Contact DTO')
  }
}

function validatePage(page, itemValidator, label) {
  requireExact(page, ['items', 'page', 'pageSize', 'total'], label)
  if (!Array.isArray(page.items)) throw new Error(`${label} items are invalid`)
  for (const item of page.items) itemValidator(item)
}

function assertNoInternalApiFields(value, path = '') {
  if (Array.isArray(value)) {
    value.forEach((item, index) => assertNoInternalApiFields(item, `${path}[${index}]`))
    return
  }
  if (!value || typeof value !== 'object') return
  for (const [key, child] of Object.entries(value)) {
    const normalizedKey = key.replace(/[-_]/g, '').toLowerCase()
    if (SENSITIVE_API_FIELD_KEYS.has(normalizedKey)) {
      throw new Error(`P0 privacy evidence contains a sensitive internal field at ${path || 'root'}`)
    }
    assertNoInternalApiFields(child, path ? `${path}.${key}` : key)
  }
}

function assertNoSensitiveContent(value) {
  const serialized = JSON.stringify(value)
  if (/(?:[?&]X-Amz-|https?:\/\/[^\s"]+\?|token=|password=|jwt=|@(?:[a-z0-9-]+\.)+[a-z]{2,})/i.test(serialized)) {
    throw new Error('Recovery report contains sensitive content')
  }
}

function requireExact(value, keys, label) {
  if (!exactKeys(value, keys)) throw new Error(`${label} schema is not the strict whitelist`)
}

function exactKeys(value, keys) {
  return value && typeof value === 'object' && !Array.isArray(value)
    && JSON.stringify(Object.keys(value).sort()) === JSON.stringify([...keys].sort())
}

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical)
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map((key) => [key, canonical(value[key])]))
  }
  return value
}

function timestamp(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)) {
    throw new Error('Recovery timestamp is invalid')
  }
  const parsed = Date.parse(value)
  if (!Number.isFinite(parsed) || new Date(parsed).toISOString() !== value) throw new Error('Recovery timestamp is invalid')
  return parsed
}

function nonnegative(value) {
  return Number.isSafeInteger(value) && value >= 0
}

function ownedVolumes(projectName) {
  return { postgres: `${projectName}_postgres_data`, minio: `${projectName}_minio_data` }
}

function command(phase, executable, args) {
  return Object.freeze({ phase, executable, args: Object.freeze([...args]) })
}

async function makeOwnedDirectory(path, parent) {
  try {
    const stat = await lstat(path)
    if (stat.isSymbolicLink() || !stat.isDirectory()) throw new Error('Recovery path contains a forbidden symlink')
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error
    await mkdir(path, { mode: 0o700 })
  }
  await chmod(path, 0o700)
  await assertOwnedPath(path, parent)
}

async function assertOwnedPath(path, parent) {
  const ownedParent = await realpath(parent)
  const target = resolve(path)
  const fromParent = relative(ownedParent, target)
  if (fromParent === '..' || fromParent.startsWith(`..${sep}`) || await realpath(target) !== target) {
    throw new Error('Recovery path realpath escapes its owner')
  }
  const stat = await lstat(target)
  if (stat.isSymbolicLink()) throw new Error('Recovery path contains a forbidden symlink')
}

async function rejectExisting(path) {
  try {
    await lstat(path)
    throw new Error('Recovery workspace already exists')
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error
  }
}

function flatten(error) {
  return error instanceof AggregateError ? error.errors.flatMap(flatten) : [error]
}
