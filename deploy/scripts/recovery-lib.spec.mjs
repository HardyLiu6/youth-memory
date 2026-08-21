import assert from 'node:assert/strict'
import { chmod, lstat, mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test, { after } from 'node:test'
import { EventEmitter } from 'node:events'
import { PassThrough } from 'node:stream'
import { spawnSync } from 'node:child_process'

import {
  P0_TABLES,
  RECOVERY_APPLICATION_KEYS,
  ROLLBACK_TRIGGERS,
  assertDistinctRecoveryRuns,
  assertImmutableImageIds,
  assertQuiesced,
  assertRecoveryObjectives,
  assertP0PrivacyEvidence,
  assertRestoredObjectExport,
  buildRecoveryCommandPlan,
  canonicalizeObjectInventoryRecords,
  canonicalizeObjectMetadataRecords,
  cleanupRecoveryRuns,
  createRecoveryWorkspace,
  executeRecoveryWorkflow,
  hashCanonical,
  validateJointSnapshot,
  resolvePostBackupMarkerPresence,
  validateRecoveryReport,
  validateRollbackBaseline,
  writeRecoveryReport,
  waitForBoundedChild,
} from './recovery-lib.mjs'
import * as recoveryLib from './recovery-lib.mjs'

const paths = new Set()
after(async () => Promise.all([...paths].map((path) => rm(path, { recursive: true, force: true }))))

const sha = '0123456789abcdef0123456789abcdef01234567'

test('joint database snapshot covers the exact twelve P0 tables', () => {
  assert.deepEqual(P0_TABLES, [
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
})

test('source and target must share one candidate but never project, port or owned volume identity', () => {
  const source = run('source', 12000)
  const target = run('target', 13000)
  assert.doesNotThrow(() => assertDistinctRecoveryRuns(source, target))
  assert.throws(() => assertDistinctRecoveryRuns(source, { ...target, projectName: source.projectName }), /project/i)
  assert.throws(() => assertDistinctRecoveryRuns(source, { ...target, candidateSha: 'f'.repeat(40) }), /candidate/i)
  assert.throws(() => assertDistinctRecoveryRuns(source, {
    ...target,
    ports: { ...target.ports, frontend: source.ports.backend },
  }), /port/i)
  assert.throws(() => assertDistinctRecoveryRuns(source, {
    ...target,
    volumes: { ...target.volumes, minio: source.volumes.postgres },
  }), /volume/i)
})

test('command plan quiesces apps before recovery point and keeps secrets out of argv', () => {
  const source = run('source', 12000)
  const target = run('target', 13000)
  const plan = buildRecoveryCommandPlan({
    source,
    target,
    backupDirectory: '/owned/recovery/private-backup',
    sourceImageIds: { backend: `sha256:${'a'.repeat(64)}`, frontend: `sha256:${'b'.repeat(64)}` },
  })
  const phases = plan.map(({ phase }) => phase)
  assert.ok(phases.indexOf('QUIESCE_APPS') < phases.indexOf('CAPTURE_RECOVERY_POINT'))
  assert.ok(phases.indexOf('CAPTURE_RECOVERY_POINT') < phases.indexOf('POSTGRES_BACKUP'))
  assert.ok(phases.indexOf('STOP_SOURCE_INFRA') < phases.indexOf('START_TARGET_INFRA'))
  assert.ok(phases.indexOf('RESTORE_MINIO') < phases.indexOf('START_TARGET_APPS_NO_BUILD'))
  const targetInfra = plan.find(({ phase }) => phase === 'START_TARGET_INFRA')
  for (const service of ['postgres', 'minio', 'mailpit']) assert.equal(targetInfra.args.includes(service), true)
  assert.equal(targetInfra.args.includes('minio-init'), false)
  assert.equal(plan.find(({ phase }) => phase === 'START_TARGET_APPS_NO_BUILD').args.includes('--no-build'), true)
  assert.equal(plan.find(({ phase }) => phase === 'POSTGRES_BACKUP').args.includes('--no-owner'), true)
  assert.equal(plan.find(({ phase }) => phase === 'POSTGRES_BACKUP').args.includes('--no-privileges'), true)
  const argv = JSON.stringify(plan)
  for (const secret of ['password', 'jwt', 'pepper', 'contact_encryption', '@example']) {
    assert.doesNotMatch(argv, new RegExp(secret, 'i'))
  }
})

test('quiescence requires both app containers stopped and both HTTP surfaces unreachable', () => {
  assert.doesNotThrow(() => assertQuiesced({ runningServices: [], backendReachable: false, frontendReachable: false }))
  assert.throws(() => assertQuiesced({ runningServices: ['backend'], backendReachable: false, frontendReachable: false }), /quies/i)
  assert.throws(() => assertQuiesced({ runningServices: [], backendReachable: true, frontendReachable: false }), /quies/i)
})

test('joint snapshot detects database, object, active-media and post-backup marker drift', () => {
  const expected = snapshot()
  assert.doesNotThrow(() => validateJointSnapshot(expected, { ...expected, postBackupMarkerPresent: false }))
  for (const field of ['databaseFingerprint', 'objectInventoryFingerprint', 'activeMediaFingerprint']) {
    assert.throws(() => validateJointSnapshot(expected, { ...expected, [field]: 'f'.repeat(64) }), /snapshot|fingerprint/i)
  }
  assert.throws(() => validateJointSnapshot(expected, { ...expected, postBackupMarkerPresent: true }), /marker/i)
})

test('post-backup marker presence is derived from both authoritative probes and fails closed', () => {
  assert.equal(resolvePostBackupMarkerPresence({ databaseStatus: 'f', objectPresent: false }), false)
  assert.equal(resolvePostBackupMarkerPresence({ databaseStatus: 't', objectPresent: false }), true)
  assert.equal(resolvePostBackupMarkerPresence({ databaseStatus: 'f', objectPresent: true }), true)
  for (const evidence of [
    { databaseStatus: '', objectPresent: false },
    { databaseStatus: 'unknown', objectPresent: false },
    { databaseStatus: 'f', objectPresent: null },
  ]) assert.throws(() => resolvePostBackupMarkerPresence(evidence), /marker|authoritative/i)
})

test('privacy evidence enforces exact DTO keys and rejects login email, contact plaintext and internal fields', () => {
  const evidence = privacyEvidence()
  assert.doesNotThrow(() => assertP0PrivacyEvidence({
    loginEmail: 'admin@example.invalid', contactPlaintext: 'wx-secret-value', evidence,
  }))
  const mutations = [
    { ...evidence, profile: envelope({ ...evidence.profile.data, email: 'admin@example.invalid' }) },
    { ...evidence, directory: envelope({ ...evidence.directory.data, items: [{ ...evidence.directory.data.items[0], encryptedValue: 'cipher' }] }) },
    { ...evidence, mapMembers: envelope({ ...evidence.mapMembers.data, items: [{ ...evidence.mapMembers.data.items[0], contacts: [{ type: 'WECHAT', maskedValue: 'wx-secret-value', visibleToActiveUsers: true }] }] }) },
    { ...evidence, currentAccount: envelope({ ...evidence.currentAccount.data, encryptionKeyId: 'V1' }) },
    { ...evidence, contacts: envelope([{ type: 'WECHAT', maskedValue: 'admin@example.invalid', visibleToActiveUsers: true }]) },
  ]
  for (const mutation of mutations) {
    assert.throws(() => assertP0PrivacyEvidence({
      loginEmail: 'admin@example.invalid', contactPlaintext: 'wx-secret-value', evidence: mutation,
    }), /privacy|schema|sensitive/i)
  }
})

test('privacy evidence accepts current profile and map DTOs but rejects extra or sensitive nested fields', () => {
  const evidence = privacyEvidence()
  assert.doesNotThrow(() => assertP0PrivacyEvidence({
    loginEmail: 'admin@example.invalid', contactPlaintext: 'wx-secret-value', evidence,
  }))

  const mutations = [
    { ...evidence, profile: envelope({ ...evidence.profile.data, revision: 1 }) },
    { ...evidence, profile: envelope({
      ...evidence.profile.data,
      cardStyle: { ...evidence.profile.data.cardStyle, objectKey: 'private/background.webp' },
    }) },
    { ...evidence, profile: envelope({
      ...evidence.profile.data,
      cardStyle: { ...evidence.profile.data.cardStyle, bucketName: 'private-card-backgrounds' },
    }) },
    { ...evidence, profile: envelope({
      ...evidence.profile.data,
      cardStyle: { ...evidence.profile.data.cardStyle, url: 'https://media.example/background.webp' },
    }) },
    { ...evidence, mapProfile: envelope({ ...evidence.mapProfile.data, districtName: '海淀区' }) },
    { ...evidence, mapMembers: envelope({
      ...evidence.mapMembers.data,
      items: [{ ...evidence.mapMembers.data.items[0], locationPrecision: 'CITY' }],
    }) },
    { ...evidence, mapMembers: envelope({
      ...evidence.mapMembers.data,
      items: [{ ...evidence.mapMembers.data.items[0], objectKey: 'avatars/private.webp' }],
    }) },
  ]
  for (const mutation of mutations) {
    assert.throws(() => assertP0PrivacyEvidence({
      loginEmail: 'admin@example.invalid', contactPlaintext: 'wx-secret-value', evidence: mutation,
    }), /privacy|schema|sensitive/i)
  }
})

test('privacy evidence accepts CUSTOM card UUIDs and six-digit district projections', () => {
  const evidence = privacyEvidence()
  evidence.profile.data.cardStyle = {
    ...evidence.profile.data.cardStyle,
    background: 'CUSTOM',
    backgroundAssetId: '00000000-0000-0000-0000-000000000002',
  }
  evidence.mapProfile.data.districtCode = '110108'
  evidence.mapMembers.data.items[0].districtCode = '110108'

  assert.doesNotThrow(() => assertP0PrivacyEvidence({
    loginEmail: 'admin@example.invalid', contactPlaintext: 'wx-secret-value', evidence,
  }))
})

test('privacy evidence rejects sensitive URL and storage keys nested inside otherwise allowed fields', () => {
  const evidence = privacyEvidence()
  const nestedSensitiveValues = [
    { accessUrl: 'https://media.example/private' },
    { nested: { url: 'https://media.example/private' } },
    { nested: { storageKey: 'private/background.webp' } },
    { nested: { access_url: 'https://media.example/private' } },
    { nested: { 'background-url': 'https://media.example/private' } },
    { nested: { storage_key: 'private/background.webp' } },
    { nested: { loginEmail: 'other@example.invalid' } },
    { nested: { login_email: 'other@example.invalid' } },
    { nested: { 'login-email': 'other@example.invalid' } },
    { nested: { refreshToken: 'other-token' } },
    { nested: { refresh_token: 'other-token' } },
    { nested: { 'refresh-token': 'other-token' } },
    { nested: { authToken: 'other-token' } },
    { nested: { authorization: 'Bearer other-token' } },
  ]
  for (const bio of nestedSensitiveValues) {
    assert.throws(() => assertP0PrivacyEvidence({
      loginEmail: 'admin@example.invalid', contactPlaintext: 'wx-secret-value',
      evidence: { ...evidence, profile: envelope({ ...evidence.profile.data, bio }) },
    }), /profile|privacy|sensitive/i)
    assert.throws(() => assertP0PrivacyEvidence({
      loginEmail: 'admin@example.invalid', contactPlaintext: 'wx-secret-value',
      evidence: {
        ...evidence,
        login: envelope({ ...evidence.login.data, expiresAt: bio }),
      },
    }), /privacy|sensitive/i)
  }
})

test('privacy evidence rejects object-shaped values for profile, map and contact scalar fields', () => {
  const evidence = privacyEvidence()
  const mutations = [
    { ...evidence, profile: envelope({ ...evidence.profile.data, nickname: { value: '恢复用户' } }) },
    { ...evidence, profile: envelope({ ...evidence.profile.data, graduationYear: { value: 2026 } }) },
    { ...evidence, directory: envelope({
      ...evidence.directory.data,
      items: [{ ...evidence.directory.data.items[0], currentCityCode: { value: '110100' } }],
    }) },
    { ...evidence, mapProfile: envelope({
      ...evidence.mapProfile.data,
      locationPrecision: { value: 'CITY' },
    }) },
    { ...evidence, mapProfile: envelope({ ...evidence.mapProfile.data, foodTags: [{ value: 'COFFEE' }] }) },
    { ...evidence, mapMembers: envelope({
      ...evidence.mapMembers.data,
      items: [{ ...evidence.mapMembers.data.items[0], cityCode: { value: '110100' } }],
    }) },
    { ...evidence, mapMembers: envelope({
      ...evidence.mapMembers.data,
      items: [{ ...evidence.mapMembers.data.items[0], updatedAt: { value: '2026-07-20T00:00:00Z' } }],
    }) },
    { ...evidence, contacts: envelope([
      { ...evidence.contacts.data[0], maskedValue: { value: 'wx***ue' } },
    ]) },
  ]
  for (const mutation of mutations) {
    assert.throws(() => assertP0PrivacyEvidence({
      loginEmail: 'admin@example.invalid', contactPlaintext: 'wx-secret-value', evidence: mutation,
    }), /profile|directory|map|contact|privacy|schema/i)
  }
})

test('privacy evidence validates card style values and district codes rather than only their keys', () => {
  const evidence = privacyEvidence()
  const cardStyleMutations = [
    { ...evidence.profile.data.cardStyle, background: 'PRIVATE' },
    { ...evidence.profile.data.cardStyle, accent: 'PURPLE' },
    { ...evidence.profile.data.cardStyle, avatarShape: 'SQUARE' },
    { ...evidence.profile.data.cardStyle, showBio: 'true' },
    { ...evidence.profile.data.cardStyle, backgroundAssetId: { accessUrl: 'https://media.example/private' } },
    { ...evidence.profile.data.cardStyle, backgroundAssetId: { url: 'https://media.example/private' } },
    { ...evidence.profile.data.cardStyle, backgroundAssetId: { storageKey: 'private/background.webp' } },
    { ...evidence.profile.data.cardStyle, background: 'CUSTOM', backgroundAssetId: null },
    {
      ...evidence.profile.data.cardStyle,
      background: 'CUSTOM',
      backgroundAssetId: 'not-a-uuid',
    },
    {
      ...evidence.profile.data.cardStyle,
      background: 'GRAIN',
      backgroundAssetId: '00000000-0000-0000-0000-000000000002',
    },
  ]
  for (const cardStyle of cardStyleMutations) {
    assert.throws(() => assertP0PrivacyEvidence({
      loginEmail: 'admin@example.invalid', contactPlaintext: 'wx-secret-value',
      evidence: { ...evidence, profile: envelope({ ...evidence.profile.data, cardStyle }) },
    }), /card style|privacy|schema|sensitive/i)
  }

  const districtMutations = [
    { ...evidence, mapProfile: envelope({ ...evidence.mapProfile.data, districtCode: { code: '110108' } }) },
    { ...evidence, mapProfile: envelope({ ...evidence.mapProfile.data, districtCode: '11010' }) },
    { ...evidence, mapMembers: envelope({
      ...evidence.mapMembers.data,
      items: [{ ...evidence.mapMembers.data.items[0], districtCode: { code: '110108' } }],
    }) },
    { ...evidence, mapMembers: envelope({
      ...evidence.mapMembers.data,
      items: [{ ...evidence.mapMembers.data.items[0], districtCode: '1101080' }],
    }) },
  ]
  for (const mutation of districtMutations) {
    assert.throws(() => assertP0PrivacyEvidence({
      loginEmail: 'admin@example.invalid', contactPlaintext: 'wx-secret-value', evidence: mutation,
    }), /district|map|privacy|schema/i)
  }
})

test('restored object export compares sorted key, size, content hash and metadata hash with hard bounds', () => {
  const expected = {
    objectFiles: [
      { path: 'a/one.png', size: 3, sha256: '1'.repeat(64) },
      { path: 'b/two.webp', size: 5, sha256: '2'.repeat(64) },
    ],
    metadataSha256: '3'.repeat(64), metadataCount: 2,
  }
  assert.deepEqual(assertRestoredObjectExport(expected, {
    objectFiles: [...expected.objectFiles], metadataSha256: expected.metadataSha256, metadataCount: 2,
  }), { objectCount: 2, totalBytes: 8, contentManifestSha256: hashCanonical(expected.objectFiles) })
  for (const actual of [
    { ...expected, objectFiles: expected.objectFiles.slice(0, 1) },
    { ...expected, objectFiles: expected.objectFiles.map((entry, index) => index ? entry : { ...entry, path: 'changed/one.png' }) },
    { ...expected, objectFiles: expected.objectFiles.map((entry, index) => index ? entry : { ...entry, size: 4 }) },
    { ...expected, objectFiles: expected.objectFiles.map((entry, index) => index ? entry : { ...entry, sha256: 'f'.repeat(64) }) },
    { ...expected, metadataSha256: 'f'.repeat(64) },
    { ...expected, metadataCount: 1 },
  ]) assert.throws(() => assertRestoredObjectExport(expected, actual), /object|metadata|drift/i)
  assert.throws(() => assertRestoredObjectExport(expected, {
    ...expected, objectFiles: Array.from({ length: 10_001 }, (_, index) => ({ path: `x/${index}`, size: 0, sha256: '1'.repeat(64) })),
  }), /bound/i)
})

test('restored metadata canonicalization ignores only mc transport fields and fails closed', () => {
  const canonicalize = canonicalizeObjectMetadataRecords
  const objectFiles = [
    { path: 'youth-memory-avatar/avatars/member.png', size: 70, sha256: '1'.repeat(64) },
  ]
  const identities = objectFiles.map(({ path, size }) => ({ path, size }))
  const sourceRecord = {
    status: 'success', name: 'member.png', lastModified: '2026-07-22T02:02:48Z', size: 70,
    etag: 'e2f45903fe7bfffebcdae893b57f7b23', type: 'file',
    metadata: { 'Content-Type': 'image/png', 'X-Amz-Meta-Album': 'graduation' },
    checksum: { CRC32C: 'Tby7uQ==' },
  }
  const restoredRecord = {
    status: 'success', name: 'member.png', lastModified: '2026-07-22T02:02:53.229351566Z', size: 70,
    etag: '0123456789abcdef0123456789abcdef-2', type: 'file',
    metadata: {
      'content-type': 'image/png', 'x-amz-meta-album': 'graduation',
      'X-Amz-Meta-Mc-Attrs': 'atime:1/gid:1000/mode:33152/mtime:2/uid:1000',
    },
  }
  const sourceCanonical = canonicalize([JSON.stringify(sourceRecord)], identities)
  const restoredCanonical = canonicalize([JSON.stringify(restoredRecord)], identities, { allowMcAttrs: true })
  assert.deepEqual(restoredCanonical, sourceCanonical)
  const expected = {
    objectFiles, metadataSha256: hashCanonical(sourceCanonical), metadataCount: 1,
  }
  assert.doesNotThrow(() => assertRestoredObjectExport(expected, {
    objectFiles: [...objectFiles], metadataSha256: hashCanonical(restoredCanonical), metadataCount: 1,
  }))
  for (const metadata of [
    { ...restoredRecord.metadata, 'content-type': 'image/jpeg' },
    { ...restoredRecord.metadata, 'x-amz-meta-album': 'changed' },
  ]) {
    const changed = canonicalize([JSON.stringify({ ...restoredRecord, metadata })], identities, { allowMcAttrs: true })
    assert.throws(() => assertRestoredObjectExport(expected, {
      objectFiles: [...objectFiles], metadataSha256: hashCanonical(changed), metadataCount: 1,
    }), /metadata.*drift/i)
  }
  for (const records of [
    ['{"status":'],
    [JSON.stringify({ ...sourceRecord, unexpected: true })],
    [JSON.stringify({ ...sourceRecord, metadata: [] })],
    [JSON.stringify({ ...sourceRecord, lastModified: 'not-a-timestamp' })],
    [JSON.stringify({ ...sourceRecord, checksum: 'CRC32C' })],
  ]) assert.throws(() => canonicalize(records, identities), /metadata|record|schema/i)
  assert.throws(() => canonicalize([JSON.stringify({
    ...sourceRecord,
    metadata: { ...sourceRecord.metadata, 'X-Amz-Meta-Mc-Attrs': 'uid:1000' },
  })], identities), /mc-attrs|metadata|header/i)
  for (const metadata of [
    { 'X-Amz-Meta-Album': 'graduation' },
    { 'Content-Type': 'image/png', 'content-type': 'image/png' },
    JSON.parse('{"Content-Type":"image/png","__proto__":"unsafe"}'),
    { 'Content-Type': 'image/png', 'X-Amz-Meta-Album': 'line1\r\nline2' },
  ]) assert.throws(() => canonicalize([
    JSON.stringify({ ...sourceRecord, metadata }),
  ], identities), /metadata|header|content-type|ambiguous|unsafe/i)
  assert.throws(() => canonicalize([JSON.stringify({
    ...restoredRecord,
    metadata: {
      'Content-Type': 'image/png',
      'X-Amz-Meta-Mc-Attrs': 'uid:1000',
      'x-amz-meta-mc-attrs': 'uid:1000',
    },
  })], identities, { allowMcAttrs: true }), /ambiguous|metadata|header/i)
  for (const path of [
    '../member.png', 'bucket/./member.png', 'bucket\\member.png', 'bucket/member\u0000.png',
    'bucket/cafe\u0301.png', `bucket/${'a'.repeat(257)}`,
  ]) assert.throws(() => canonicalize([JSON.stringify(sourceRecord)], [
    { path, size: 70 },
  ]), /identity|path|basename|unsafe/i)
  assert.throws(() => canonicalize([JSON.stringify(sourceRecord)], [
    ...identities, { path: 'youth-memory-site/archive/other.png', size: 70 },
  ]), /count|cover|metadata/i)
  assert.throws(() => canonicalize([
    JSON.stringify(sourceRecord), JSON.stringify(sourceRecord),
  ], [
    ...identities,
    { path: 'youth-memory-site/archive/member.png', size: 70 },
  ]), /basename|duplicate|ambiguous/i)
})

test('object inventory canonicalization binds bucket and key while ignoring validated service fields', () => {
  const canonicalize = canonicalizeObjectInventoryRecords
  const source = {
    status: 'success', type: 'file', lastModified: '2026-07-22T02:02:48.959Z', size: 70,
    key: 'avatars/member.png', etag: 'e2f45903fe7bfffebcdae893b57f7b23',
    url: 'http://minio:9000/youth-memory-avatar/', versionOrdinal: 1, storageClass: 'STANDARD',
  }
  const target = {
    ...source, lastModified: '2026-07-22T02:02:53.229Z',
    etag: '0123456789abcdef0123456789abcdef-2',
    versionOrdinal: 7,
  }
  assert.deepEqual(canonicalize([JSON.stringify(source)]), canonicalize([JSON.stringify(target)]))
  assert.notDeepEqual(canonicalize([JSON.stringify(source)]), canonicalize([
    JSON.stringify({ ...target, storageClass: 'GLACIER' }),
  ]))
  for (const record of [
    '{"status":',
    JSON.stringify({ ...source, unexpected: true }),
    JSON.stringify({ ...source, url: 'http://user:secret@minio/youth-memory-avatar/' }),
    JSON.stringify({ ...source, url: 'https://minio.internal/youth-memory-avatar/' }),
    JSON.stringify({ ...source, key: '../member.png' }),
    JSON.stringify({ ...source, storageClass: '' }),
  ]) assert.throws(() => canonicalize([record]), /inventory|record|schema|path|url/i)
})

test('bounded child wait terminates, escalates and rejects exactly once on timeout', async () => {
  const child = fakeChild()
  const timers = []
  const promise = waitForBoundedChild(child, {
    timeoutMs: 100,
    killGraceMs: 10,
    setTimer: (callback) => { timers.push(callback); return timers.length },
    clearTimer: () => {},
  })
  timers[0]()
  assert.deepEqual(child.kills, ['SIGTERM'])
  timers[1]()
  assert.deepEqual(child.kills, ['SIGTERM', 'SIGKILL'])
  await assert.rejects(promise, /timed out/i)
  child.emit('exit', 0, null)
  child.emit('error', new Error('late error'))
})

test('bounded child wait clears timers and settles once on normal exit or spawn error', async () => {
  for (const event of ['exit', 'error']) {
    const child = fakeChild()
    const cleared = []
    const promise = waitForBoundedChild(child, {
      timeoutMs: 100,
      killGraceMs: 10,
      setTimer: () => 7,
      clearTimer: (id) => cleared.push(id),
    })
    if (event === 'exit') child.emit('exit', 0, null)
    else child.emit('error', new Error('spawn failed'))
    if (event === 'exit') await assert.doesNotReject(promise)
    else await assert.rejects(promise, /spawn failed/)
    assert.deepEqual(cleared, [7])
  }
})

test('a child timeout remains a workflow failure and still executes cleanup', async () => {
  const child = fakeChild()
  const timers = []
  let cleaned = false
  const workflow = executeRecoveryWorkflow({
    phases: ['RESTORE'],
    runPhase: async () => waitForBoundedChild(child, {
      timeoutMs: 100,
      killGraceMs: 10,
      setTimer: (callback) => { timers.push(callback); return timers.length },
      clearTimer: () => {},
    }),
    cleanup: async () => { cleaned = true },
  })
  await Promise.resolve()
  timers[0]()
  timers[1]()
  await assert.rejects(workflow, /timed out/i)
  assert.equal(cleaned, true)
})

test('RPO and RTO boundaries are inclusive and timestamp order is enforced', () => {
  const recoveryPointAt = '2026-07-20T00:00:00.000Z'
  assert.deepEqual(assertRecoveryObjectives({
    recoveryPointAt,
    simulatedFailureAt: '2026-07-20T23:59:59.000Z',
    recoveredAt: '2026-07-21T03:59:59.000Z',
  }), { rpoSeconds: 86399, rtoSeconds: 14400 })
  assert.deepEqual(assertRecoveryObjectives({
    recoveryPointAt,
    simulatedFailureAt: '2026-07-21T00:00:00.000Z',
    recoveredAt: '2026-07-21T04:00:00.000Z',
  }), { rpoSeconds: 86400, rtoSeconds: 14400 })
  assert.throws(() => assertRecoveryObjectives({
    recoveryPointAt,
    simulatedFailureAt: '2026-07-21T00:00:00.001Z',
    recoveredAt: '2026-07-21T04:00:00.001Z',
  }), /RPO/i)
  assert.throws(() => assertRecoveryObjectives({
    recoveryPointAt,
    simulatedFailureAt: '2026-07-20T01:00:00.000Z',
    recoveredAt: '2026-07-20T00:59:59.000Z',
  }), /timestamp/i)
})

test('immutable image validation rejects tag or target image drift', () => {
  const ids = { backend: `sha256:${'a'.repeat(64)}`, frontend: `sha256:${'b'.repeat(64)}` }
  assert.doesNotThrow(() => assertImmutableImageIds(ids, { ...ids }))
  assert.throws(() => assertImmutableImageIds(ids, { ...ids, frontend: `sha256:${'c'.repeat(64)}` }), /image/i)
  assert.throws(() => assertImmutableImageIds({ ...ids, backend: 'mutable:latest' }, ids), /image/i)
})

test('workflow records ordered phases and cleanup failure is aggregated with the operation failure', async () => {
  const calls = []
  const result = await executeRecoveryWorkflow({
    phases: ['CREATE_SOURCE', 'QUIESCE', 'RESTORE', 'VERIFY'],
    runPhase: async (phase) => calls.push(phase),
    cleanup: async () => calls.push('CLEANUP'),
  })
  assert.deepEqual(result.completedPhases, ['CREATE_SOURCE', 'QUIESCE', 'RESTORE', 'VERIFY'])
  assert.deepEqual(calls, ['CREATE_SOURCE', 'QUIESCE', 'RESTORE', 'VERIFY', 'CLEANUP'])

  await assert.rejects(executeRecoveryWorkflow({
    phases: ['CREATE_SOURCE', 'RESTORE'],
    runPhase: async (phase) => { if (phase === 'RESTORE') throw new Error('restore failed') },
    cleanup: async () => { throw new Error('residual volume') },
  }), (error) => error instanceof AggregateError && error.errors.length === 2)
})

test('cleanup deletes credentials/runtime only after both projects are proven absent and retains diagnostics otherwise', async () => {
  const removed = []
  await cleanupRecoveryRuns({
    source: run('source', 12000),
    target: run('target', 13000),
    down: async (state) => removed.push(`down:${state.role}`),
    assertAbsent: async (state) => removed.push(`absent:${state.role}`),
    removeRuntime: async (state) => removed.push(`runtime:${state.role}`),
    removeEnvironment: async (state) => removed.push(`env:${state.role}`),
  })
  assert.deepEqual(removed, [
    'down:source', 'absent:source', 'down:target', 'absent:target',
    'runtime:source', 'env:source', 'runtime:target', 'env:target',
  ])

  const retained = []
  await assert.rejects(cleanupRecoveryRuns({
    source: run('source', 12000), target: run('target', 13000),
    down: async () => {},
    assertAbsent: async (state) => { if (state.role === 'target') throw new Error('residual volume') },
    removeRuntime: async (state) => retained.push(`runtime:${state.role}`),
    removeEnvironment: async (state) => retained.push(`env:${state.role}`),
  }), (error) => error instanceof AggregateError && /cleanup/i.test(error.message))
  assert.deepEqual(retained, [])
})

test('recovery workspace is immediate, private, no-overwrite and rejects path/symlink escapes', async () => {
  const root = await makeRoot()
  const workspace = await createRecoveryWorkspace({ repositoryRoot: root, candidateSha: sha, runId: 'rc-1' })
  assert.equal(workspace, join(root, '.artifacts', 'recovery', '0123456789ab-rc-1'))
  assert.equal((await lstat(workspace)).mode & 0o777, 0o700)
  assert.equal((await lstat(join(workspace, 'private-backup'))).mode & 0o777, 0o700)
  await assert.rejects(createRecoveryWorkspace({ repositoryRoot: root, candidateSha: sha, runId: 'rc-1' }), /exists/i)
  await assert.rejects(createRecoveryWorkspace({ repositoryRoot: root, candidateSha: sha, runId: '../escape' }), /run-id/i)

  const root2 = await makeRoot()
  const external = join(tmpdir(), `ym-recovery-external-${Date.now()}`)
  paths.add(external)
  await mkdir(external)
  await mkdir(join(root2, '.artifacts'), { recursive: true })
  await symlink(external, join(root2, '.artifacts', 'recovery'))
  await assert.rejects(createRecoveryWorkspace({ repositoryRoot: root2, candidateSha: sha, runId: 'rc-2' }), /symlink|realpath/i)
})

test('report schema is exact, contains only fingerprints/counts and rejects secret-shaped content', async () => {
  const report = passingReport()
  assert.doesNotThrow(() => validateRecoveryReport(report))
  assert.throws(() => validateRecoveryReport({ ...report, email: 'person@example.test' }), /schema|sensitive/i)
  assert.throws(() => validateRecoveryReport({ ...report, source: { ...report.source, password: 'secret' } }), /schema|sensitive/i)
  assert.throws(() => validateRecoveryReport({ ...report, failureCode: 'token=abc' }), /secret|sensitive/i)
  assert.throws(() => validateRecoveryReport({ ...report, backup: { ...report.backup, manifestSha256: 'https://minio/x?X-Amz-Signature=x' } }), /hash|sensitive/i)
  assert.throws(() => validateRecoveryReport({ ...report, completedAt: '2026-07-20T00:02:59.999Z' }), /timestamp/i)

  const root = await makeRoot()
  const workspace = await createRecoveryWorkspace({ repositoryRoot: root, candidateSha: sha, runId: 'report' })
  const reportPath = join(workspace, 'recovery-report.json')
  await writeRecoveryReport(reportPath, report, workspace)
  assert.equal((await lstat(reportPath)).mode & 0o777, 0o600)
  assert.deepEqual(JSON.parse(await readFile(reportPath, 'utf8')), report)
  await assert.rejects(writeRecoveryReport(reportPath, report, workspace), /exist/i)
  const outside = join(root, 'outside.json')
  await assert.rejects(writeRecoveryReport(outside, report, workspace), /path/i)
})

test('failure report is a separate strict schema and records retained diagnostics without raw errors', () => {
  const report = {
    schemaVersion: 1,
    status: 'FAIL',
    candidateSha: sha,
    runId: 'rc-1',
    startedAt: '2026-07-20T00:00:00.000Z',
    completedAt: '2026-07-20T00:01:00.000Z',
    failedPhase: 'RESTORE_POSTGRES',
    failureCode: 'RECOVERY_PHASE_FAILED',
    sourceStatePath: '/owned/source/state.json',
    targetStatePath: '/owned/target/state.json',
    diagnosticsRetained: true,
    backupRetained: true,
    cleanup: {
      status: 'FAIL', sourceResourcesAbsent: false, targetResourcesAbsent: false,
      credentialsDeleted: false, runtimeDeleted: false, backupRetained: true,
    },
  }
  assert.doesNotThrow(() => validateRecoveryReport(report))
  assert.doesNotThrow(() => validateRecoveryReport({
    ...report,
    diagnosticsRetained: false,
    cleanup: {
      status: 'PASS', sourceResourcesAbsent: true, targetResourcesAbsent: true,
      credentialsDeleted: true, runtimeDeleted: true, backupRetained: true,
    },
  }))
  assert.throws(() => validateRecoveryReport({ ...report, rawError: 'password=bad' }), /sensitive|schema/i)
  assert.throws(() => validateRecoveryReport({ ...report, diagnosticsRetained: false }), /diagnostic|cleanup/i)
})

test('rollback baseline binds candidate, immutable images, joint manifest and fixed triggers without claiming traffic switch', () => {
  const baseline = passingReport().rollback
  assert.doesNotThrow(() => validateRollbackBaseline(baseline, sha))
  assert.throws(() => validateRollbackBaseline({ ...baseline, candidateSha: 'f'.repeat(40) }, sha), /candidate/i)
  assert.throws(() => validateRollbackBaseline({ ...baseline, trafficSwitch: 'EXECUTED' }, sha), /traffic/i)
  assert.throws(() => validateRollbackBaseline({
    ...baseline,
    triggers: { ...baseline.triggers, health: 'IGNORED' },
  }, sha), /trigger/i)
})

test('canonical hashing is stable across object key insertion order', () => {
  assert.equal(hashCanonical({ b: 2, a: [{ d: 4, c: 3 }] }), hashCanonical({ a: [{ c: 3, d: 4 }], b: 2 }))
})

test('the inherited application key contract includes card-background runtime settings', () => {
  assert.deepEqual([...RECOVERY_APPLICATION_KEYS], [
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
})

test('CLI is a real same-SHA two-run orchestrator and never shells secrets through argv or inherited output', async () => {
  const cli = await readFile(new URL('./run-recovery-rehearsal.mjs', import.meta.url), 'utf8')
  for (const helper of [
    'assertCleanWorktree', 'currentCandidateSha', 'writeAcceptanceEnvironment',
    'recoveryApplicationConfiguration', 'createImmutableRuntimeContext',
    'assertRuntimeContextIntegrity', 'assertDockerfileBaseImagesMultiArch',
    'assertProjectResourcesAbsent', 'cleanupRecoveryRuns', 'writeRecoveryReport',
  ]) assert.match(cli, new RegExp(`\\b${helper}\\b`))
  assert.match(cli, /sourceEnvironment/)
  assert.match(cli, /recoveryApplicationConfiguration:\s*recoveryApplicationConfiguration\(sourceEnvironment\)/)
  assert.match(cli, /--no-build/)
  assert.match(cli, /freshLogin/)
  assert.match(cli, /assertP0PrivacyEvidence/)
  assert.match(cli, /verifyTargetObjectExport/)
  assert.match(cli, /assertRestoredObjectExport/)
  assert.match(cli, /canonicalizeObjectInventoryRecords/)
  assert.match(cli, /canonicalizeObjectMetadataRecords/)
  assert.match(cli, /waitForBoundedChild/)
  assert.match(cli, /phaseTimeoutMs/)
  assert.doesNotMatch(cli, /privacy:\s*true/)
  assert.doesNotMatch(cli, /dataObjectConsistency:\s*true/)
  assert.match(cli, /detectPostBackupMarkers/)
  const targetInfra = cli.match(/phase = 'START_TARGET_INFRA'([\s\S]*?)phase = 'RESTORE_POSTGRES'/)?.[1]
  assert.ok(targetInfra)
  for (const service of ["'postgres'", "'minio'", "'mailpit'"]) assert.match(targetInfra, new RegExp(service))
  assert.doesNotMatch(targetInfra, /'minio-init'/)
  assert.match(cli, /resolvePostBackupMarkerPresence/)
  assert.match(cli, /async function jointSnapshot\(owned\)[\s\S]*?postBackupMarkerPresent:\s*await detectPostBackupMarkers\(owned\)/)
  assert.match(cli, /async function detectPostBackupMarkers\(owned\)[\s\S]*?to_regclass\('public\.recovery_post_backup_marker'\)[\s\S]*?minioMarkerPresent\(owned\)[\s\S]*?resolvePostBackupMarkerPresence/)
  assert.doesNotMatch(cli, /jointSnapshot\((?:source|target),\s*(?:true|false)\)/)
  assert.match(cli, /AbortSignal\.timeout/)
  assert.match(cli, /stdio:\s*\['ignore',\s*'pipe',\s*'pipe'\]/)
  assert.doesNotMatch(cli, /stdio:\s*'inherit'/)
  assert.doesNotMatch(cli, /console\.(?:log|error)\([^)]*(?:token|password|email|contact|url)/i)
})

test('pinned mc transfer script covers every private media bucket, metadata manifest and permissions', async () => {
  const script = await readFile(new URL('../minio/recovery-transfer.sh', import.meta.url), 'utf8')
  assert.match(script, /^#!\/bin\/sh\n/m)
  assert.match(script, /set -eu/)
  for (const bucket of RECOVERY_BUCKET_NAMES) assert.match(script, new RegExp(bucket))
  assert.match(script, /metadata\.jsonl/)
  assert.match(script, /mc (?:mirror|cp)/)
  assert.match(script, /--preserve/)
  assert.match(script, /umask 077/)
  assert.match(script, /chmod 600/)
  assert.doesNotMatch(script, /^\s*find\s/m)
  assert.doesNotMatch(script, /echo .*MINIO_(?:ACCESS_KEY|SECRET_KEY)/)
  assert.doesNotMatch(script, /\bgrep\b/)
  assert.match(script, /mc stat --json/)
})

test('recovery bucket contract substitutes one validated card-background bucket', () => {
  const configuredBuckets = recoveryLib.recoveryBucketNames('tenant-card-background')
  assert.deepEqual(configuredBuckets, [
    'youth-memory-avatar',
    'tenant-card-background',
    'youth-memory-memories',
    'youth-memory-site',
    'youth-memory-temp',
  ])
  assert.deepEqual(recoveryLib.recoveryBucketNames(), RECOVERY_BUCKET_NAMES)
  const customRecord = JSON.stringify({
    status: 'success', type: 'file', lastModified: '2026-07-22T02:02:48.959Z', size: 70,
    key: 'card-backgrounds/member.png', etag: 'e2f45903fe7bfffebcdae893b57f7b23',
    url: 'http://minio:9000/tenant-card-background/', versionOrdinal: 1, storageClass: 'STANDARD',
  })
  assert.deepEqual(canonicalizeObjectInventoryRecords([customRecord], configuredBuckets), [{
    path: 'tenant-card-background/card-backgrounds/member.png', size: 70, storageClass: 'STANDARD',
  }])
  assert.throws(() => canonicalizeObjectInventoryRecords([customRecord]), /url/i)
  for (const bucket of ['unsafe/bucket', '-leading-hyphen', 'UPPERCASE', 'ab', 'youth-memory-avatar']) {
    assert.throws(() => recoveryLib.recoveryBucketNames(bucket), /bucket/i)
  }
})

test('marker shell path accepts only the fixed mc single JSON missing record and fails closed otherwise', async () => {
  const root = await makeRoot()
  const bin = join(root, 'bin')
  await mkdir(bin)
  const fakeMc = join(bin, 'mc')
  await writeFile(fakeMc, `#!/bin/sh
case "\${MC_TEST_MODE:-}" in
  present) exit 0 ;;
  missing) printf '%s\\n' '{"status":"error","error":{"message":"Unable to stat \`recovery/youth-memory-temp/recovery-post-backup-marker\`.","cause":{"message":"Object does not exist","error":{}},"type":"fatal"}}' >&2; exit 1 ;;
  invalid_access) printf '%s\\n%s\\n' '{"status":"error","error":{"message":"Unable to list folder.","cause":{"message":"The Access Key Id you provided does not exist in our records.","error":{"Code":"InvalidAccessKeyId"}},"type":"fatal"}}' '{"status":"error","error":{"message":"Unable to stat \`recovery/youth-memory-temp/recovery-post-backup-marker\`.","cause":{"message":"Object does not exist","error":{}},"type":"fatal"}}' >&2; exit 1 ;;
  network) printf '%s\\n%s\\n' '{"status":"error","error":{"message":"dial tcp: connection refused","type":"fatal"}}' '{"status":"error","error":{"message":"Unable to stat \`recovery/youth-memory-temp/recovery-post-backup-marker\`.","cause":{"message":"Object does not exist","error":{}},"type":"fatal"}}' >&2; exit 1 ;;
  trailing) printf '%s\\n%s\\n' '{"status":"error","error":{"message":"Unable to stat \`recovery/youth-memory-temp/recovery-post-backup-marker\`.","cause":{"message":"Object does not exist","error":{}},"type":"fatal"}}' 'tail' >&2; exit 1 ;;
  blank_line) printf '%s\\n\\n' '{"status":"error","error":{"message":"Unable to stat \`recovery/youth-memory-temp/recovery-post-backup-marker\`.","cause":{"message":"Object does not exist","error":{}},"type":"fatal"}}' >&2; exit 1 ;;
  extra_field) printf '%s\\n' '{"status":"error","error":{"message":"Unable to stat \`recovery/youth-memory-temp/recovery-post-backup-marker\`.","cause":{"message":"Object does not exist","error":{}},"type":"fatal"},"extra":true}' >&2; exit 1 ;;
  malicious) printf '%s\\n' '{"status":"error","error":{"message":"Unable to stat \`recovery/youth-memory-temp/recovery-post-backup-marker\`.","cause":{"message":"InvalidAccessKeyId: Object does not exist","error":{}},"type":"fatal"}}' >&2; exit 1 ;;
  malformed) printf '%s\\n' '{"status":"error","error":' >&2; exit 1 ;;
  denied) printf '%s\\n' '{"status":"error","error":{"cause":{"error":{"Code":"AccessDenied"}}}}' >&2; exit 1 ;;
esac
`, { mode: 0o700 })
  await chmod(fakeMc, 0o700)
  const script = new URL('../minio/recovery-transfer.sh', import.meta.url)
  const invoke = (mode) => spawnSync('/bin/sh', [script.pathname, 'marker-exists', '/backup'], {
    encoding: 'utf8',
    env: {
      PATH: bin,
      MC_TEST_MODE: mode,
      MINIO_ACCESS_KEY: 'test-access',
      MINIO_SECRET_KEY: 'test-secret',
    },
  })
  const missing = invoke('missing')
  assert.equal(missing.status, 0)
  assert.equal(missing.stdout.trim(), 'ABSENT')
  assert.equal(missing.stderr, '')
  const present = invoke('present')
  assert.equal(present.status, 0)
  assert.equal(present.stdout.trim(), 'PRESENT')
  for (const mode of ['invalid_access', 'network', 'trailing', 'blank_line', 'extra_field', 'malicious', 'malformed', 'denied']) {
    const rejected = invoke(mode)
    assert.notEqual(rejected.status, 0)
    assert.equal(rejected.stdout, '')
    assert.equal(rejected.stderr, '')
  }
})

const RECOVERY_BUCKET_NAMES = [
  'youth-memory-avatar', 'youth-memory-card-background', 'youth-memory-memories',
  'youth-memory-site', 'youth-memory-temp',
]

function run(role, basePort) {
  return {
    role,
    candidateSha: sha,
    projectName: `ym-acceptance-${sha.slice(0, 12)}-${role === 'source' ? 'a12345' : 'b12345'}`,
    ports: {
      postgres: basePort + 1, minio: basePort + 2, minioConsole: basePort + 3,
      mailpitSmtp: basePort + 4, mailpitHttp: basePort + 5, backend: basePort + 6, frontend: basePort + 7,
    },
    volumes: {
      postgres: `ym-acceptance-${role}_postgres_data`,
      minio: `ym-acceptance-${role}_minio_data`,
    },
  }
}

function snapshot() {
  return {
    databaseFingerprint: '1'.repeat(64),
    objectInventoryFingerprint: '2'.repeat(64),
    activeMediaFingerprint: '3'.repeat(64),
    databaseRows: 12,
    objectCount: 1,
    activeMediaCount: 1,
    postBackupMarkerPresent: false,
  }
}

function passingReport() {
  const sourceSnapshot = snapshot()
  const targetSnapshot = { ...sourceSnapshot, postBackupMarkerPresent: false }
  return {
    schemaVersion: 1,
    status: 'PASS',
    candidateSha: sha,
    runId: 'rc-1',
    startedAt: '2026-07-20T00:00:00.000Z',
    recoveryPointAt: '2026-07-20T00:01:00.000Z',
    simulatedFailureAt: '2026-07-20T00:02:00.000Z',
    recoveredAt: '2026-07-20T00:03:00.000Z',
    completedAt: '2026-07-20T00:04:00.000Z',
    source: { projectName: `ym-acceptance-${sha.slice(0, 12)}-a12345`, serviceCount: 6 },
    target: { projectName: `ym-acceptance-${sha.slice(0, 12)}-b12345`, serviceCount: 6 },
    backup: {
      manifestSha256: '4'.repeat(64), postgresSha256: '5'.repeat(64),
      objectInventorySha256: '6'.repeat(64), objectCount: 1, bucketCount: RECOVERY_BUCKET_NAMES.length,
      privateBackupRetained: true,
    },
    sourceSnapshot,
    targetSnapshot,
    checks: {
      flyway: true, health: true, profile: true, directory: true, map: true,
      contactDecrypt: true, adminAudit: true, anonymous403: true, signed200: true,
      presignedTtlSeconds: 300, privacy: true, dataObjectConsistency: true,
      postBackupMarkerAbsent: true,
    },
    objectives: { rpoSeconds: 60, rpoLimitSeconds: 86400, rtoSeconds: 60, rtoLimitSeconds: 14400 },
    gates: { ST04: { status: 'PASS', actual: '1/1' }, ST06: { status: 'PASS', actual: '1/1' } },
    rollback: {
      candidateSha: sha,
      imageIds: { backend: `sha256:${'a'.repeat(64)}`, frontend: `sha256:${'b'.repeat(64)}` },
      jointManifestSha256: '4'.repeat(64),
      triggers: { ...ROLLBACK_TRIGGERS },
      trafficSwitch: 'NOT_EXECUTED',
    },
    cleanup: {
      status: 'PASS', sourceResourcesAbsent: true, targetResourcesAbsent: true,
      credentialsDeleted: true, runtimeDeleted: true, backupRetained: true,
    },
  }
}

async function makeRoot() {
  const root = join(tmpdir(), `ym-recovery-${Date.now()}-${Math.random().toString(16).slice(2)}`)
  paths.add(root)
  await mkdir(root, { recursive: true })
  return root
}

function privacyEvidence() {
  const contact = { type: 'WECHAT', maskedValue: 'wx***ue', visibleToActiveUsers: true }
  const cardStyle = {
    background: 'GRAIN', backgroundAssetId: null, accent: 'DEFAULT', avatarShape: 'CIRCLE',
    showAvatar: true, showRealNameBadge: true, showBio: true, showCity: true,
    showGraduationYear: true, showClassName: true, showCurrentStatus: true,
  }
  const profile = {
    nickname: '恢复用户', realName: '恢复', className: '验收班', major: '软件工程',
    graduationYear: 2026, currentCityCode: '110100', currentStatus: 'WORKING', bio: '恢复数据',
    directoryVisible: true, showRealName: true, showAvatar: true,
    avatarAssetId: '00000000-0000-0000-0000-000000000001', contacts: [contact], cardStyle,
  }
  const directoryItem = {
    userId: '00000000-0000-0000-0000-000000000001', nickname: '恢复用户', realName: '恢复',
    className: '验收班', major: '软件工程', graduationYear: 2026, currentCityCode: '110100',
    currentStatus: 'WORKING', bio: '恢复数据', avatarAssetId: profile.avatarAssetId, contacts: [contact],
  }
  const mapProfile = {
    cityCode: '110100', districtCode: null, locationLat: null, locationLng: null, locationText: null,
    locationPrecision: 'CITY', availabilityStatus: 'OPEN_TO_MEET', foodTags: ['COFFEE'],
    message: '恢复后见', visible: true, moderationStatus: 'NORMAL',
    privacyPolicyVersion: '2026-07-v1', privacyConfirmedAt: '2026-07-20T00:00:00Z',
    updatedAt: '2026-07-20T00:00:00Z',
  }
  const mapMember = {
    userId: directoryItem.userId, nickname: '恢复用户', realName: '恢复', avatarAssetId: profile.avatarAssetId,
    cityCode: '110100', districtCode: null, locationLat: null, locationLng: null, locationText: null,
    availabilityStatus: 'OPEN_TO_MEET', foodTags: ['COFFEE'], message: '恢复后见', contacts: [contact],
    updatedAt: '2026-07-20T00:00:00Z',
  }
  return {
    login: envelope({ accessToken: 'header.payload.signature', expiresAt: '2026-07-20T02:00:00Z' }),
    currentAccount: envelope({
      userId: directoryItem.userId, role: 'ADMIN', accountStatus: 'ACTIVE', rejectionReason: null,
      capabilities: ['PROFILE_READ'],
    }),
    profile: envelope(profile),
    directory: envelope({ items: [directoryItem], page: 1, pageSize: 20, total: 1 }),
    mapProfile: envelope(mapProfile),
    mapMembers: envelope({ items: [mapMember], page: 1, pageSize: 20, total: 1 }),
    contacts: envelope([contact]),
  }
}

function envelope(data) {
  return { code: 0, message: '成功', data, timestamp: '2026-07-20T00:00:00' }
}

function fakeChild() {
  const child = new EventEmitter()
  child.stdout = new PassThrough()
  child.stderr = new PassThrough()
  child.kills = []
  child.kill = (signal) => { child.kills.push(signal); return true }
  return child
}
