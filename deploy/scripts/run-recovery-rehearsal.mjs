#!/usr/bin/env node
import { spawn } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { createReadStream } from 'node:fs'
import {
  chmod, lstat, mkdir, open, readFile, realpath, readdir, rm, writeFile,
} from 'node:fs/promises'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  assertCleanWorktree,
  assertDockerComposeVersion,
  assertDockerfileBaseImagesMultiArch,
  assertExactMigrationVersions,
  assertProjectResourcesAbsent,
  assertRuntimeContextIntegrity,
  composeArguments,
  createImmutableRuntimeContext,
  currentCandidateSha,
  expectedMigrationVersions,
  mergeAcceptanceEnvironment,
  readOwnedState,
  recoveryApplicationConfiguration,
  removeImmutableRuntimeContext,
  removeOwnedEnvironment,
  writeAcceptanceEnvironment,
} from './acceptance-lib.mjs'
import { validateMediaFetchResults, validatePresignedAccess } from './acceptance-verification.mjs'
import {
  P0_TABLES,
  RECOVERY_BUCKETS,
  ROLLBACK_TRIGGERS,
  assertDistinctRecoveryRuns,
  assertImmutableImageIds,
  assertP0PrivacyEvidence,
  assertQuiesced,
  assertRecoveryObjectives,
  assertRestoredObjectExport,
  canonicalizeObjectInventoryRecords,
  canonicalizeObjectMetadataRecords,
  cleanupRecoveryRuns,
  createRecoveryWorkspace,
  hashCanonical,
  resolvePostBackupMarkerPresence,
  recoveryBucketNames,
  waitForBoundedChild,
  validateJointSnapshot,
  writeRecoveryReport,
} from './recovery-lib.mjs'

const repositoryRoot = await realpath(resolve(dirname(fileURLToPath(import.meta.url)), '../..'))

if (process.argv.includes('--help')) {
  process.stdout.write('Usage: node deploy/scripts/run-recovery-rehearsal.mjs [--run-id <safe-id>]\n')
  process.exit(0)
}

const runId = argumentValue('--run-id') ?? new Date().toISOString().replace(/[-:.TZ]/g, '').slice(0, 14)
if (!/^[a-z0-9][a-z0-9-]{0,39}$/.test(runId)) throw new Error('run-id must use lowercase letters, digits or hyphens')

await assertCleanWorktree(repositoryRoot)
const candidateSha = await currentCandidateSha(repositoryRoot)
const startedAt = now()
const workspace = await createRecoveryWorkspace({ repositoryRoot, candidateSha, runId })
const backupDirectory = join(workspace, 'private-backup')
const reportPath = join(workspace, 'recovery-report.json')

let phase = 'DOCKER_PREFLIGHT'
let source
let target
const sourceStatePath = join(acceptanceRunDirectory('source'), 'state.json')
const targetStatePath = join(acceptanceRunDirectory('target'), 'state.json')
let sourceResourcesAbsent = false
let targetResourcesAbsent = false
let inventorySequence = 0
let recoveryBuckets = RECOVERY_BUCKETS

try {
  await assertDockerComposeVersion({ commandRunner: boundedCommandRunner })
  phase = 'CREATE_SOURCE'
  source = await createOwnedRun('source')
  const sourceEnvironment = source.environment
  target = await createOwnedRun('target', {
    recoveryApplicationConfiguration: recoveryApplicationConfiguration(sourceEnvironment),
  })
  recoveryBuckets = recoveryBucketNames(sourceEnvironment.MEDIA_CARD_BACKGROUND_BUCKET)
  if (JSON.stringify(recoveryBuckets)
      !== JSON.stringify(recoveryBucketNames(target.environment.MEDIA_CARD_BACKGROUND_BUCKET))) {
    throw new Error('Recovery source and target bucket configurations differ')
  }
  assertDistinctRecoveryRuns(summary(source), summary(target))

  phase = 'SOURCE_PREFLIGHT'
  for (const owned of [source, target]) {
    await assertProjectResourcesAbsent(owned.state.projectName, { commandRunner: boundedCommandRunner })
    await assertRuntimeContextIntegrity(owned.state)
    await capture('docker', composeArguments(owned.state, ['config', '--quiet']), owned.processEnvironment)
  }
  await assertDockerfileBaseImagesMultiArch({
    runtimeContext: source.state.runtimeContext,
    commandRunner: boundedCommandRunner,
  })
  await assertCleanAndSameSha(candidateSha)

  phase = 'BUILD_SOURCE_IMAGES'
  await capture('docker', composeArguments(source.state, ['build', 'backend', 'frontend']), source.processEnvironment)
  await assertRuntimeContextIntegrity(source.state)
  const sourceImageIds = await applicationImageIds(source)

  phase = 'START_SOURCE'
  await capture('docker', composeArguments(source.state, [
    'up', '-d', '--no-build', '--wait', '--wait-timeout', '180',
    'postgres', 'minio', 'mailpit',
  ]), source.processEnvironment)
  await capture('docker', composeArguments(source.state, [
    'up', '-d', '--no-build', '--no-deps', 'minio-init',
  ]), source.processEnvironment)
  await capture(
    'docker',
    composeArguments(source.state, ['wait', 'minio-init']),
    source.processEnvironment,
  )
  await capture('docker', composeArguments(source.state, [
    'up', '-d', '--no-build', '--wait', '--wait-timeout', '360',
    'backend', 'frontend',
  ]), source.processEnvironment)

  phase = 'SEED_SOURCE'
  const seed = await seedAndPreverify(source)

  phase = 'QUIESCE_SOURCE'
  await capture('docker', composeArguments(source.state, ['stop', 'frontend', 'backend']), source.processEnvironment)
  const runningServices = lines((await capture('docker', composeArguments(source.state, [
    'ps', '--status', 'running', '--services', 'frontend', 'backend',
  ]), source.processEnvironment)).stdout)
  assertQuiesced({
    runningServices,
    backendReachable: await reachable(`http://127.0.0.1:${source.state.ports.backend}/actuator/health`),
    frontendReachable: await reachable(`http://127.0.0.1:${source.state.ports.frontend}/healthz`),
  })
  const recoveryPointAt = now()
  const sourceSnapshotBefore = await jointSnapshot(source)

  phase = 'POSTGRES_BACKUP'
  const postgresDump = join(backupDirectory, 'postgres.dump')
  await postgresDumpToFile(source, postgresDump)
  await chmod(postgresDump, 0o600)

  phase = 'MINIO_BACKUP'
  await minioTransfer(source, 'backup', backupDirectory)
  await makeBackupFilesPrivate(backupDirectory)
  const sourceSnapshotAfter = await jointSnapshot(source)
  validateJointSnapshot(sourceSnapshotBefore, sourceSnapshotAfter)
  const backup = await createJointManifest(backupDirectory, sourceSnapshotBefore)

  phase = 'POST_BACKUP_MARKER'
  await postgres(source, "CREATE TABLE recovery_post_backup_marker (id integer PRIMARY KEY); INSERT INTO recovery_post_backup_marker VALUES (1)")
  await minioTransfer(source, 'marker-put', backupDirectory)
  if ((await postgres(source, "SELECT to_regclass('public.recovery_post_backup_marker') IS NOT NULL")).trim() !== 't') {
    throw new Error('Source post-backup database marker was not created')
  }
  if (!await minioMarkerPresent(source)) throw new Error('Source post-backup object marker was not created')
  const simulatedFailureAt = now()
  await capture('docker', composeArguments(source.state, ['stop']), source.processEnvironment)

  phase = 'START_TARGET_INFRA'
  await capture('docker', composeArguments(target.state, [
    'up', '-d', '--wait', '--wait-timeout', '180', 'postgres', 'minio', 'mailpit',
  ]), target.processEnvironment)

  phase = 'RESTORE_POSTGRES'
  await postgresRestoreFromFile(target, postgresDump)
  phase = 'RESTORE_MINIO'
  await minioTransfer(target, 'restore', backupDirectory)
  phase = 'VERIFY_TARGET_OBJECT_EXPORT'
  const restoredObjectEvidence = await verifyTargetObjectExport(target, backupDirectory, backup.manifestSha256)

  phase = 'TAG_IMMUTABLE_IMAGES'
  await capture('docker', ['tag', sourceImageIds.backend, `${target.state.projectName}-backend`], target.processEnvironment)
  await capture('docker', ['tag', sourceImageIds.frontend, `${target.state.projectName}-frontend`], target.processEnvironment)

  phase = 'START_TARGET_APPS_NO_BUILD'
  await assertCleanAndSameSha(candidateSha)
  await assertRuntimeContextIntegrity(target.state)
  await capture('docker', composeArguments(target.state, [
    'up', '-d', '--no-build', '--wait', '--wait-timeout', '360', 'backend', 'frontend',
  ]), target.processEnvironment)
  const targetImageIds = await applicationImageIds(target)
  assertImmutableImageIds(sourceImageIds, targetImageIds)

  phase = 'VERIFY_TARGET'
  const checks = await verifyRecoveredTarget(target, seed, restoredObjectEvidence)
  const targetSnapshot = await jointSnapshot(target)
  validateJointSnapshot(sourceSnapshotBefore, targetSnapshot)
  const recoveredAt = now()
  const objectives = assertRecoveryObjectives({ recoveryPointAt, simulatedFailureAt, recoveredAt })
  await assertCleanAndSameSha(candidateSha)

  phase = 'CLEANUP'
  await cleanupPair()

  const report = {
    schemaVersion: 1,
    status: 'PASS',
    candidateSha,
    runId,
    startedAt,
    recoveryPointAt,
    simulatedFailureAt,
    recoveredAt,
    completedAt: now(),
    source: { projectName: source.state.projectName, serviceCount: 6 },
    target: { projectName: target.state.projectName, serviceCount: 6 },
    backup,
    sourceSnapshot: sourceSnapshotBefore,
    targetSnapshot,
    checks,
    objectives: { ...objectives, rpoLimitSeconds: 86_400, rtoLimitSeconds: 14_400 },
    gates: { ST04: { status: 'PASS', actual: '1/1' }, ST06: { status: 'PASS', actual: '1/1' } },
    rollback: {
      candidateSha,
      imageIds: sourceImageIds,
      jointManifestSha256: backup.manifestSha256,
      triggers: { ...ROLLBACK_TRIGGERS },
      trafficSwitch: 'NOT_EXECUTED',
    },
    cleanup: {
      status: 'PASS', sourceResourcesAbsent, targetResourcesAbsent,
      credentialsDeleted: true, runtimeDeleted: true, backupRetained: true,
    },
  }
  await writeRecoveryReport(reportPath, report, workspace)
  process.stdout.write(`${JSON.stringify({ status: 'PASS', reportPath, sourceStatePath, targetStatePath })}\n`)
} catch (error) {
  const failedPhase = phase
  let finalError = error
  let cleanupPassed = false
  if (source?.state && target?.state) {
    try {
      phase = 'FAILURE_CLEANUP'
      await cleanupPair()
      cleanupPassed = true
    } catch (cleanupError) {
      finalError = new AggregateError([error, cleanupError], 'Recovery operation and cleanup both failed')
      // The failure report intentionally contains no raw child-process text.
      // Owned state, credentials and runtime are retained for a safe retry.
    }
  }
  const failureReport = {
    schemaVersion: 1,
    status: 'FAIL',
    candidateSha,
    runId,
    startedAt,
    completedAt: now(),
    failedPhase: safePhase(failedPhase),
    failureCode: finalError instanceof AggregateError ? 'RECOVERY_AND_CLEANUP_FAILED' : 'RECOVERY_PHASE_FAILED',
    sourceStatePath,
    targetStatePath,
    diagnosticsRetained: !cleanupPassed,
    backupRetained: true,
    cleanup: {
      status: cleanupPassed ? 'PASS' : 'FAIL', sourceResourcesAbsent, targetResourcesAbsent,
      credentialsDeleted: cleanupPassed, runtimeDeleted: cleanupPassed, backupRetained: true,
    },
  }
  try { await writeRecoveryReport(reportPath, failureReport, workspace) } catch { /* preserve original failure and artifacts */ }
  process.stdout.write(`${JSON.stringify({ status: 'FAIL', reportPath, sourceStatePath, targetStatePath })}\n`)
  process.exitCode = 1
}

async function cleanupPair() {
  await cleanupRecoveryRuns({
    source: source.state,
    target: target.state,
    down: async (state) => {
      const owned = state.projectName === source.state.projectName ? source : target
      await capture('docker', composeArguments(state, ['down', '--volumes', '--remove-orphans']), owned.processEnvironment)
    },
    assertAbsent: async (state) => {
      await assertProjectResourcesAbsent(state.projectName, { commandRunner: boundedCommandRunner })
      if (state.projectName === source.state.projectName) sourceResourcesAbsent = true
      else targetResourcesAbsent = true
    },
    removeRuntime: async (state) => removeImmutableRuntimeContext({
      repositoryRoot, runDirectory: state.runDirectory, runtimeDirectory: state.runtimeContext,
    }),
    removeEnvironment: async (state) => removeOwnedEnvironment(state, repositoryRoot),
  })
}

async function createOwnedRun(role, options = {}) {
  const runDirectory = acceptanceRunDirectory(role)
  const runtime = await writeAcceptanceEnvironment({ repositoryRoot, runDirectory, candidateSha, ...options })
  let state = await readOwnedState(runtime.stateFile, repositoryRoot, {
    requireCurrentHead: true, requireRuntimeContext: false,
  })
  await createImmutableRuntimeContext({
    repositoryRoot, runDirectory: state.runDirectory, runtimeDirectory: state.runtimeContext, candidateSha,
  })
  state = await readOwnedState(runtime.stateFile, repositoryRoot, { requireCurrentHead: true })
  const environment = state.validatedEnvironment
  return {
    role, ...runtime, state, environment,
    processEnvironment: mergeAcceptanceEnvironment(process.env, environment),
  }
}

function acceptanceRunDirectory(role) {
  return resolve(repositoryRoot, '.artifacts', 'acceptance', `${candidateSha.slice(0, 12)}-${runId}-recovery-${role}`)
}

async function seedAndPreverify(owned) {
  await waitFor(`http://127.0.0.1:${owned.state.ports.backend}/actuator/health`, async (response) => {
    const body = await response.json()
    return response.ok && body.status === 'UP'
  })
  const apiBase = `http://127.0.0.1:${owned.state.ports.frontend}/api/v1`
  const loginEvidence = await freshLogin(owned, apiBase)
  const token = loginEvidence.token
  const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }
  const cities = await apiJson(`${apiBase}/cities`, { headers })
  const cityCode = requiredString(cities.data?.[0]?.cityCode, 'City catalog is empty')
  const options = await apiJson(`${apiBase}/food-map/options`, { headers })
  const privacyPolicyVersion = requiredString(options.data?.privacyPolicyVersion, 'Food-map privacy policy is missing')
  await apiJson(`${apiBase}/users/me`, {
    method: 'PUT', headers,
    body: JSON.stringify({
      nickname: '恢复演练用户', realName: '恢复演练', className: '验收班', major: '软件工程',
      graduationYear: 2026, currentCityCode: cityCode, currentStatus: 'WORKING',
      bio: '联合备份恢复验收数据', directoryVisible: true, showRealName: true, showAvatar: true,
    }),
  })
  const contactPlaintext = `recovery-${randomBytes(12).toString('hex')}`
  const contacts = await apiJson(`${apiBase}/users/me/contacts`, {
    method: 'PUT', headers,
    body: JSON.stringify({ contacts: [{ type: 'WECHAT', value: contactPlaintext, visibleToActiveUsers: true }] }),
  })
  const foodMap = await apiJson(`${apiBase}/food-map/me`, {
    method: 'PUT', headers,
    body: JSON.stringify({
      cityCode, locationLat: null, locationLng: null, locationText: null, locationPrecision: 'CITY',
      availabilityStatus: 'OPEN_TO_MEET', foodTags: ['COFFEE'], message: '恢复后见', visible: true,
      privacyPolicyVersion,
    }),
  })
  const form = new FormData()
  form.append('file', new Blob([tinyPng()], { type: 'image/png' }), 'recovery.png')
  const media = await apiJson(`${apiBase}/users/me/avatar`, {
    method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: form,
  })
  await apiJson(`${apiBase}/admin/invite-codes`, {
    method: 'POST', headers,
    body: JSON.stringify({ maxUses: 1, expiresAt: null, note: 'recovery-rehearsal' }),
  })
  const audit = await apiJson(`${apiBase}/admin/audit-logs?page=1&pageSize=20`, { headers })
  if (!Array.isArray(audit.data?.items) || audit.data.items.length < 1) throw new Error('Admin audit seed was not persisted')
  const me = await apiJson(`${apiBase}/auth/me`, { headers: { Authorization: `Bearer ${token}` } })
  const userId = requiredString(me.data?.userId, 'Seed account identifier is missing')
  const savedProfile = await apiJson(`${apiBase}/users/me`, { headers })
  const directory = await apiJson(`${apiBase}/users?cityCode=${encodeURIComponent(cityCode)}&page=1&pageSize=20`, { headers })
  if (!directory.data?.items?.some((item) => item.userId === userId)) throw new Error('Source directory preverification failed')
  const mapMembers = await apiJson(`${apiBase}/food-map/members?cityCode=${encodeURIComponent(cityCode)}&page=1&pageSize=20`, { headers })
  if (!mapMembers.data?.items?.some((item) => item.userId === userId)) throw new Error('Source map preverification failed')
  await verifyMediaAccess(owned, apiBase, token, requiredString(media.data?.id, 'Seed media identifier is missing'))
  const sourcePrivacyPassed = assertP0PrivacyEvidence({
    loginEmail: owned.environment.ADMIN_BOOTSTRAP_EMAIL,
    contactPlaintext,
    evidence: {
      login: loginEvidence.response,
      currentAccount: me,
      profile: savedProfile,
      directory,
      mapProfile: foodMap,
      mapMembers,
      contacts,
    },
  })
  return {
    userId, cityCode, mediaAssetId: requiredString(media.data?.id, 'Seed media identifier is missing'),
    profileFingerprint: hashCanonical(savedProfile.data),
    contactsFingerprint: hashCanonical(contacts.data),
    foodMapFingerprint: hashCanonical(foodMap.data),
    auditMinimum: audit.data.items.length,
    sourceTokenFingerprint: hashText(token),
    loginEmail: owned.environment.ADMIN_BOOTSTRAP_EMAIL,
    contactPlaintext,
    sourcePrivacyPassed,
  }
}

async function verifyRecoveredTarget(owned, seed, restoredObjectEvidence) {
  const backendHealth = await fetch(`http://127.0.0.1:${owned.state.ports.backend}/actuator/health`, {
    signal: AbortSignal.timeout(10_000),
  })
  if (!backendHealth.ok || (await backendHealth.json()).status !== 'UP') throw new Error('Recovered backend is unhealthy')
  const apiBase = `http://127.0.0.1:${owned.state.ports.frontend}/api/v1`
  const loginEvidence = await freshLogin(owned, apiBase)
  const token = loginEvidence.token
  if (hashText(token) === seed.sourceTokenFingerprint) throw new Error('Recovery target reused the source JWT')
  const headers = { Authorization: `Bearer ${token}` }
  const profile = await apiJson(`${apiBase}/users/me`, { headers })
  if (hashCanonical(profile.data) !== seed.profileFingerprint) throw new Error('Recovered profile differs from source')
  if (hashCanonical(profile.data?.contacts) !== seed.contactsFingerprint) throw new Error('Recovered contact decryption differs from source')
  const directory = await apiJson(`${apiBase}/users?cityCode=${encodeURIComponent(seed.cityCode)}&page=1&pageSize=20`, { headers })
  if (!directory.data?.items?.some((item) => item.userId === seed.userId)) throw new Error('Recovered directory omits seed account')
  const mapMembers = await apiJson(`${apiBase}/food-map/members?cityCode=${encodeURIComponent(seed.cityCode)}&page=1&pageSize=20`, { headers })
  if (!mapMembers.data?.items?.some((item) => item.userId === seed.userId)) throw new Error('Recovered map omits seed account')
  const map = await apiJson(`${apiBase}/food-map/me`, { headers })
  if (hashCanonical(map.data) !== seed.foodMapFingerprint) throw new Error('Recovered food-map profile differs from source')
  const audit = await apiJson(`${apiBase}/admin/audit-logs?page=1&pageSize=20`, { headers })
  if (!Array.isArray(audit.data?.items) || audit.data.items.length < seed.auditMinimum) throw new Error('Recovered admin audit is incomplete')
  const mediaCheck = await verifyMediaAccess(owned, apiBase, token, seed.mediaAssetId)
  const currentAccount = await apiJson(`${apiBase}/auth/me`, { headers })
  const privacyPassed = seed.sourcePrivacyPassed && assertP0PrivacyEvidence({
    loginEmail: seed.loginEmail,
    contactPlaintext: seed.contactPlaintext,
    evidence: {
      login: loginEvidence.response,
      currentAccount,
      profile,
      directory,
      mapProfile: map,
      mapMembers,
      contacts: responseWithData(profile, profile.data.contacts),
    },
  })
  if (await detectPostBackupMarkers(owned)) throw new Error('Post-backup marker was restored')
  const applied = lines(await postgres(owned, "SELECT version FROM flyway_schema_history WHERE success = true AND version IS NOT NULL ORDER BY installed_rank"))
  const expected = await expectedMigrationVersions(owned.state.runtimeContext)
  assertExactMigrationVersions(expected, applied)
  return {
    flyway: true, health: true, profile: true, directory: true, map: true,
    contactDecrypt: true, adminAudit: true, anonymous403: true, signed200: true,
    presignedTtlSeconds: mediaCheck.presignedTtlSeconds, privacy: privacyPassed,
    dataObjectConsistency: restoredObjectEvidence.verified, postBackupMarkerAbsent: true,
  }
}

async function verifyMediaAccess(owned, apiBase, token, mediaAssetId) {
  const access = await apiJson(`${apiBase}/media/${encodeURIComponent(mediaAssetId)}/access-url`, {
    headers: { Authorization: `Bearer ${token}` },
  })
  const accessUrl = requiredString(access.data?.url, 'Recovered media URL is missing')
  const parsed = validatePresignedAccess({
    accessUrl, responseTtl: access.data?.expiresInSeconds, expectedMinioPort: owned.state.ports.minio,
  })
  const anonymous = await fetch(new URL(parsed.pathname, parsed.origin), { signal: AbortSignal.timeout(10_000) })
  const signed = await fetch(accessUrl, { signal: AbortSignal.timeout(10_000) })
  const mediaBytes = await signed.arrayBuffer()
  validateMediaFetchResults({
    anonymousStatus: anonymous.status, signedStatus: signed.status, signedByteLength: mediaBytes.byteLength,
  })
  return { presignedTtlSeconds: access.data.expiresInSeconds }
}

async function freshLogin(owned, apiBase) {
  const login = await apiJson(`${apiBase}/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: owned.environment.ADMIN_BOOTSTRAP_EMAIL,
      password: owned.environment.ADMIN_BOOTSTRAP_PASSWORD,
    }),
  })
  return {
    token: requiredString(login.data?.accessToken, 'Fresh recovery login did not return an access token'),
    response: login,
  }
}

async function jointSnapshot(owned) {
  const tables = []
  let databaseRows = 0
  let activeMediaCount = 0
  let activeMediaFingerprint = hashCanonical([])
  for (const table of P0_TABLES) {
    const rows = await postgres(owned, `COPY (SELECT row_to_json(t)::text FROM ${table} t ORDER BY row_to_json(t)::text) TO STDOUT`)
    const count = rows.length === 0 ? 0 : rows.split(/\r?\n/).filter(Boolean).length
    databaseRows += count
    const fingerprint = hashText(rows)
    tables.push({ table, count, fingerprint })
    if (table === 'media_assets') {
      activeMediaCount = Number((await postgres(owned, "SELECT count(*) FROM media_assets WHERE status = 'ACTIVE'")).trim())
      const activeRows = await postgres(owned, "COPY (SELECT row_to_json(t)::text FROM media_assets t WHERE status = 'ACTIVE' ORDER BY row_to_json(t)::text) TO STDOUT")
      activeMediaFingerprint = hashText(activeRows)
    }
  }
  const inventory = await minioInventory(owned)
  return {
    databaseFingerprint: hashCanonical(tables),
    objectInventoryFingerprint: inventory.fingerprint,
    activeMediaFingerprint,
    databaseRows,
    objectCount: inventory.count,
    activeMediaCount,
    postBackupMarkerPresent: await detectPostBackupMarkers(owned),
  }
}

async function detectPostBackupMarkers(owned) {
  const databaseStatus = (await postgres(
    owned,
    "SELECT to_regclass('public.recovery_post_backup_marker') IS NOT NULL",
  )).trim()
  const objectPresent = await minioMarkerPresent(owned)
  return resolvePostBackupMarkerPresence({ databaseStatus, objectPresent })
}

async function createJointManifest(backupDirectory, sourceSnapshot) {
  const postgresSha256 = await hashFile(join(backupDirectory, 'postgres.dump'))
  const objectFiles = await hashFileTree(join(backupDirectory, 'objects'))
  if (objectFiles.length !== sourceSnapshot.objectCount) throw new Error('Backed-up object count differs from source')
  const objectInventorySha256 = hashCanonical(objectFiles)
  const metadataEvidence = await hashMetadataManifest(join(backupDirectory, 'metadata.jsonl'), objectFiles)
  if (metadataEvidence.count !== objectFiles.length) throw new Error('Backup metadata count differs from object content')
  const manifest = {
    schemaVersion: 1,
    postgresSha256,
    objectInventorySha256,
    metadataSha256: metadataEvidence.sha256,
    metadataCount: metadataEvidence.count,
    objectFiles,
    databaseFingerprint: sourceSnapshot.databaseFingerprint,
    activeMediaFingerprint: sourceSnapshot.activeMediaFingerprint,
    objectCount: sourceSnapshot.objectCount,
    bucketCount: recoveryBuckets.length,
  }
  const manifestPath = join(backupDirectory, 'joint-manifest.json')
  await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, { encoding: 'utf8', mode: 0o600, flag: 'wx' })
  await chmod(manifestPath, 0o600)
  return {
    manifestSha256: await hashFile(manifestPath), postgresSha256, objectInventorySha256,
    objectCount: sourceSnapshot.objectCount, bucketCount: recoveryBuckets.length,
    privateBackupRetained: true,
  }
}

async function verifyTargetObjectExport(owned, sourceBackupDirectory, expectedManifestSha256) {
  const exportDirectory = join(workspace, 'target-object-export')
  await mkdir(exportDirectory, { mode: 0o700 })
  await chmod(exportDirectory, 0o700)
  try {
    await minioTransfer(owned, 'backup', exportDirectory)
    await makeBackupFilesPrivate(exportDirectory)
    const manifestPath = join(sourceBackupDirectory, 'joint-manifest.json')
    const manifestStat = await lstat(manifestPath)
    if (!manifestStat.isFile() || manifestStat.isSymbolicLink()
        || manifestStat.size > 8 * 1024 * 1024) {
      throw new Error('Joint backup manifest changed before target verification')
    }
    const manifestBytes = await readFile(manifestPath)
    if (createHash('sha256').update(manifestBytes).digest('hex') !== expectedManifestSha256) {
      throw new Error('Joint backup manifest changed before target verification')
    }
    const privateManifest = JSON.parse(manifestBytes.toString('utf8'))
    const privateManifestKeys = [
      'schemaVersion', 'postgresSha256', 'objectInventorySha256', 'metadataSha256', 'metadataCount',
      'objectFiles', 'databaseFingerprint', 'activeMediaFingerprint', 'objectCount', 'bucketCount',
    ].sort()
    if (JSON.stringify(Object.keys(privateManifest).sort()) !== JSON.stringify(privateManifestKeys)
        || privateManifest.schemaVersion !== 1) throw new Error('Joint backup manifest schema drifted')
    const targetObjectFiles = await hashFileTree(join(exportDirectory, 'objects'))
    const targetMetadata = await hashMetadataManifest(
      join(exportDirectory, 'metadata.jsonl'), targetObjectFiles, { allowMcAttrs: true },
    )
    const result = assertRestoredObjectExport({
      objectFiles: privateManifest.objectFiles,
      metadataSha256: privateManifest.metadataSha256,
      metadataCount: privateManifest.metadataCount,
    }, {
      objectFiles: targetObjectFiles,
      metadataSha256: targetMetadata.sha256,
      metadataCount: targetMetadata.count,
    })
    if (result.contentManifestSha256 !== privateManifest.objectInventorySha256) {
      throw new Error('Restored object content manifest does not match the joint backup')
    }
    await rm(exportDirectory, { recursive: true })
    return { verified: true, ...result }
  } catch (error) {
    // Preserve the private, 0700/0600 target export for diagnosis.
    throw error
  }
}

async function hashFileTree(root, current = root, entries = [], limits = { count: 0, totalBytes: 0 }) {
  for (const entry of (await readdir(current, { withFileTypes: true }))
    .sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0)) {
    const path = join(current, entry.name)
    const stat = await lstat(path)
    if (stat.isSymbolicLink()) throw new Error('Recovery object backup contains a forbidden symlink')
    if (entry.isDirectory()) await hashFileTree(root, path, entries, limits)
    else if (entry.isFile()) {
      limits.count += 1
      limits.totalBytes += stat.size
      if (limits.count > 10_000 || stat.size > 20 * 1024 * 1024 || limits.totalBytes > 512 * 1024 * 1024) {
        throw new Error('Recovery object export exceeded its bounded hash limits')
      }
      entries.push({ path: relative(root, path), size: stat.size, sha256: await hashFile(path) })
    }
    else throw new Error('Recovery object backup contains an unsupported entry')
  }
  if (current === root) entries.sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0)
  return entries
}

async function minioInventory(owned) {
  inventorySequence += 1
  const label = `${owned.role}-${inventorySequence}`
  await minioTransfer(owned, 'inventory', backupDirectory, label)
  const records = lines(await readFile(join(backupDirectory, 'diagnostics', `${label}-inventory.jsonl`), 'utf8')).sort()
  const metadata = lines(await readFile(join(backupDirectory, 'diagnostics', `${label}-metadata.jsonl`), 'utf8')).sort()
  if (records.length !== metadata.length) throw new Error('MinIO inventory and metadata counts differ')
  const canonicalRecords = canonicalizeObjectInventoryRecords(records, recoveryBuckets)
  const identities = canonicalRecords.map(({ path, size }) => ({ path, size }))
  const canonicalMetadata = canonicalizeObjectMetadataRecords(metadata, identities, {
    allowMcAttrs: owned.role === 'target',
  })
  return {
    count: canonicalRecords.length,
    fingerprint: hashCanonical({ records: canonicalRecords, metadata: canonicalMetadata }),
  }
}

async function minioMarkerPresent(owned) {
  const status = (await minioTransfer(owned, 'marker-exists', backupDirectory)).stdout.trim()
  if (status === 'PRESENT') return true
  if (status === 'ABSENT') return false
  throw new Error('MinIO marker status was not authoritative')
}

async function minioTransfer(owned, action, hostBackupDirectory, label) {
  return capture('docker', composeArguments(owned.state, [
    'run', '--rm', '--no-deps', '--user', `${process.getuid()}:${process.getgid()}`,
    '-v', `${hostBackupDirectory}:/backup`,
    '--entrypoint', '/bin/sh', 'minio-init', '/opt/youth-memory/recovery-transfer.sh',
    action, '/backup', ...(label ? [label] : []),
  ]), owned.processEnvironment)
}

async function postgres(owned, sql) {
  const result = await capture('docker', composeArguments(owned.state, [
    'exec', '-T', 'postgres', 'psql', '-v', 'ON_ERROR_STOP=1', '-U', owned.environment.POSTGRES_USER,
    '-d', owned.environment.POSTGRES_DB, '-Atc', sql,
  ]), owned.processEnvironment)
  return result.stdout
}

async function postgresDumpToFile(owned, destination) {
  const handle = await open(destination, 'wx', 0o600)
  try {
    await streamProcess('docker', composeArguments(owned.state, [
      'exec', '-T', 'postgres', 'pg_dump', '--format=custom', '--no-owner', '--no-privileges',
      '-U', owned.environment.POSTGRES_USER, '-d', owned.environment.POSTGRES_DB,
    ]), owned.processEnvironment, { stdout: handle.fd })
  } finally {
    await handle.close()
  }
}

async function postgresRestoreFromFile(owned, source) {
  const handle = await open(source, 'r')
  try {
    await streamProcess('docker', composeArguments(owned.state, [
      'exec', '-T', 'postgres', 'pg_restore', '--clean', '--if-exists', '--no-owner', '--no-privileges',
      '-U', owned.environment.POSTGRES_USER, '-d', owned.environment.POSTGRES_DB,
    ]), owned.processEnvironment, { stdin: handle.fd })
  } finally {
    await handle.close()
  }
}

async function applicationImageIds(owned) {
  const ids = {}
  for (const service of ['backend', 'frontend']) {
    const imageReference = `${owned.state.projectName}-${service}`
    const result = await capture('docker', ['image', 'inspect', '--format={{.Id}}', imageReference], owned.processEnvironment)
    ids[service] = result.stdout.trim()
  }
  return ids
}

async function capture(command, args, environment) {
  return new Promise((resolveRun, reject) => {
    const child = spawn(command, args, {
      cwd: repositoryRoot, env: environment, stdio: ['ignore', 'pipe', 'pipe'],
    })
    const stdout = []
    const stderr = []
    let size = 0
    const append = (target, chunk) => {
      size += chunk.length
      if (size > 32 * 1024 * 1024) child.kill('SIGKILL')
      else target.push(chunk)
    }
    child.stdout.on('data', (chunk) => append(stdout, chunk))
    child.stderr.on('data', (chunk) => append(stderr, chunk))
    waitForBoundedChild(child, { timeoutMs: phaseTimeoutMs(phase), killGraceMs: 3_000 })
      .then(() => resolveRun({
        stdout: Buffer.concat(stdout).toString('utf8'),
        stdoutBuffer: Buffer.concat(stdout),
      }))
      .catch((error) => reject(new Error(
        `${command} ${/timed out/i.test(error.message) ? 'timed out' : 'failed'} during ${safePhase(phase)}`,
      )))
  })
}

async function streamProcess(command, args, environment, { stdin = 'ignore', stdout = 'ignore' }) {
  return new Promise((resolveRun, reject) => {
    const child = spawn(command, args, {
      cwd: repositoryRoot, env: environment, stdio: [stdin, stdout, 'pipe'],
    })
    let stderrBytes = 0
    child.stderr.on('data', (chunk) => {
      stderrBytes += chunk.length
      if (stderrBytes > 4 * 1024 * 1024) child.kill('SIGKILL')
    })
    waitForBoundedChild(child, { timeoutMs: phaseTimeoutMs(phase), killGraceMs: 3_000 })
      .then(resolveRun)
      .catch((error) => reject(new Error(
        `${command} ${/timed out/i.test(error.message) ? 'timed out' : 'failed'} during ${safePhase(phase)}`,
      )))
  })
}

async function boundedCommandRunner(command, args, options = {}) {
  const result = await capture(command, args, process.env)
  return { stdout: options.encoding === null ? result.stdoutBuffer : result.stdout }
}

function phaseTimeoutMs(currentPhase) {
  if (currentPhase === 'BUILD_SOURCE_IMAGES') return 45 * 60_000
  if (/^(?:POSTGRES_BACKUP|RESTORE_POSTGRES|MINIO_BACKUP|RESTORE_MINIO|VERIFY_TARGET_OBJECT_EXPORT)$/.test(currentPhase)) {
    return 30 * 60_000
  }
  if (/^(?:START_SOURCE|START_TARGET_INFRA|START_TARGET_APPS_NO_BUILD|CLEANUP|FAILURE_CLEANUP)$/.test(currentPhase)) {
    return 10 * 60_000
  }
  return 5 * 60_000
}

async function apiJson(url, options) {
  const response = await fetch(url, { ...options, signal: AbortSignal.timeout(15_000) })
  const body = await response.json().catch(() => null)
  if (!response.ok || body?.code !== 0) throw new Error(`Recovery API verification failed with HTTP ${response.status}`)
  return body
}

async function waitFor(url, predicate) {
  const deadline = Date.now() + 120_000
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(5_000) })
      if (await predicate(response)) return
    } catch { /* bounded readiness retry */ }
    await new Promise((resolveWait) => setTimeout(resolveWait, 1_000))
  }
  throw new Error('Recovery service readiness timed out')
}

async function reachable(url) {
  try {
    await fetch(url, { signal: AbortSignal.timeout(2_000) })
    return true
  } catch {
    return false
  }
}

async function assertCleanAndSameSha(expectedSha) {
  await assertCleanWorktree(repositoryRoot)
  if (await currentCandidateSha(repositoryRoot) !== expectedSha) throw new Error('Recovery candidate SHA drifted')
}

async function makeBackupFilesPrivate(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name)
    const stat = await lstat(path)
    if (stat.isSymbolicLink()) throw new Error('Recovery backup contains a forbidden symlink')
    if (entry.isDirectory()) {
      await chmod(path, 0o700)
      await makeBackupFilesPrivate(path)
    } else if (entry.isFile()) await chmod(path, 0o600)
    else throw new Error('Recovery backup contains an unsupported entry')
  }
}

async function hashFile(path) {
  const hash = createHash('sha256')
  await new Promise((resolveHash, reject) => {
    const stream = createReadStream(path)
    stream.on('data', (chunk) => hash.update(chunk))
    stream.once('error', reject)
    stream.once('end', resolveHash)
  })
  return hash.digest('hex')
}

async function hashMetadataManifest(path, objectFiles, options) {
  const stat = await lstat(path)
  if (!stat.isFile() || stat.size > 64 * 1024 * 1024) {
    throw new Error('Recovery metadata manifest exceeded its bounded size')
  }
  const records = lines(await readFile(path, 'utf8')).sort()
  if (records.length > 10_000) throw new Error('Recovery metadata manifest exceeded its object bound')
  const identities = objectFiles.map(({ path: objectPath, size }) => ({ path: objectPath, size }))
  const canonicalRecords = canonicalizeObjectMetadataRecords(records, identities, options)
  return { sha256: hashCanonical(canonicalRecords), count: canonicalRecords.length }
}

function hashText(text) {
  return createHash('sha256').update(text).digest('hex')
}

function summary(owned) {
  return {
    role: owned.role,
    candidateSha: owned.state.candidateSha,
    projectName: owned.state.projectName,
    ports: owned.state.ports,
    volumes: {
      postgres: `${owned.state.projectName}_postgres_data`,
      minio: `${owned.state.projectName}_minio_data`,
    },
  }
}

function lines(value) {
  return String(value ?? '').split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
}

function argumentValue(name) {
  const index = process.argv.indexOf(name)
  if (index < 0) return undefined
  const value = process.argv[index + 1]
  if (!value || value.startsWith('--')) throw new Error(`${name} requires a value`)
  return value
}

function safePhase(value) {
  const normalized = String(value ?? '').toUpperCase().replace(/[^A-Z0-9_]/g, '_')
  return /^[A-Z][A-Z0-9_]{2,63}$/.test(normalized) ? normalized : 'RECOVERY_UNKNOWN_PHASE'
}

function requiredString(value, message) {
  if (typeof value !== 'string' || value.length === 0) throw new Error(message)
  return value
}

function responseWithData(response, data) {
  return { code: response.code, message: response.message, data, timestamp: response.timestamp }
}

function now() {
  return new Date().toISOString()
}

function tinyPng() {
  return Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64')
}
