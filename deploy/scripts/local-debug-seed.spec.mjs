import assert from 'node:assert/strict'
import { createDecipheriv, createHmac } from 'node:crypto'
import { access, readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import test from 'node:test'

const projectRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const sqlPath = join(
  projectRoot,
  'deploy',
  'postgres',
  'dev-data',
  '2026-07-29_seed_local_debug_accounts.sql',
)
const generatorPath = join(projectRoot, 'deploy', 'scripts', 'generate-local-debug-seed-material.mjs')
const runnerPath = join(projectRoot, 'deploy', 'scripts', 'seed-local-debug-data.sh')

test('repository archives a non-Flyway local seed SQL and executable helpers', async () => {
  await access(sqlPath)
  await access(generatorPath)
  await access(runnerPath)

  assert.doesNotMatch(sqlPath, /[/\\](?:V|R)\d*__/u)
})

test('seed SQL covers the fixed account matrix and remains idempotent', async () => {
  const sql = await readFile(sqlPath, 'utf8')

  assert.match(sql, /\\set ON_ERROR_STOP on/u)
  assert.match(sql, /\bBEGIN;/u)
  assert.match(sql, /\bCOMMIT;/u)
  assert.match(sql, /crypt\(:'seed_password', gen_salt\('bf', 10\)\)/u)
  assert.match(sql, /ON CONFLICT \(id\) DO UPDATE/u)
  assert.match(sql, /ON CONFLICT \(id\) DO NOTHING/u)
  for (const status of ['ACTIVE', 'PENDING', 'REJECTED', 'DISABLED', 'DELETED']) {
    assert.match(sql, new RegExp(`'${status}'`, 'u'))
  }
  for (const precision of ['CITY', 'DISTRICT', 'PRECISE']) {
    assert.match(sql, new RegExp(`'${precision}'`, 'u'))
  }
  for (const contactType of [
    'WECHAT', 'QQ', 'PHONE', 'EMAIL', 'WEIBO', 'XIAOHONGSHU', 'DOUYIN', 'OTHER',
  ]) {
    assert.match(sql, new RegExp(`'${contactType}'`, 'u'))
  }
  assert.match(sql, /privacy_policy_version/u)
  assert.match(sql, /moderation_status/u)
  assert.match(sql, /INSERT INTO member_activity_events\s*\(\s*id,\s*actor_user_id,\s*activity_type,\s*visibility_scope,\s*created_at,\s*suppressed_at\s*\)/u)
  assert.match(sql, /'PROFILE_UPDATED'/u)
  assert.match(sql, /'CONTACTS_UPDATED'/u)
  assert.match(sql, /'FOOD_MAP_JOINED'/u)
  assert.match(sql, /'FOOD_MAP_STATUS_CHANGED'/u)
  assert.match(sql, /'2026-07-29T0[1-9]:00:00Z'::timestamptz/u)
  const activityInsert = sql.match(
    /INSERT INTO member_activity_events[\s\S]*?(?=\nINSERT INTO invite_codes)/u,
  )?.[0]
  assert.ok(activityInsert)
  assert.match(activityInsert, /ON CONFLICT \(id\) DO NOTHING;/u)
  assert.doesNotMatch(activityInsert, /DO UPDATE|suppressed_at\s*=/u)
  assert.doesNotMatch(
    sql,
    /member_activity_events\s*\([^)]*(?:email|contact_value|message|location_(?:lat|lng|text))/isu,
  )
  assert.doesNotMatch(sql, /local-debug-shared-password|debug_wechat_2026/u)
  assert.doesNotMatch(sqlPath, /db[/\\]migration/u)
})

test('material generator matches application HMAC and AES-GCM formats without exposing keys', async () => {
  const module = await import(pathToFileURL(generatorPath).href)
  const key = Buffer.from('0123456789abcdef0123456789abcdef')
  const encodedKey = key.toString('base64')
  const pepper = 'local-debug-pepper-for-test'
  const inviteCode = 'YM-LOCAL-DEBUG-TEST'
  let nonceByte = 0
  const material = module.generateSeedMaterial({
    keyId: 'V1',
    encodedKey,
    inviteCodePepper: pepper,
    inviteCode,
    randomBytes: (size) => {
      const value = Buffer.alloc(size, nonceByte)
      nonceByte += 1
      return value
    },
  })

  const expectedHash = createHmac('sha256', pepper)
    .update(inviteCode.trim().toLowerCase(), 'utf8')
    .digest('hex')
  assert.equal(material.inviteCodeHash, expectedHash)
  assert.deepEqual(Object.keys(material.contactCiphertexts).sort(), [
    'DOUYIN', 'EMAIL', 'OTHER', 'PHONE', 'QQ', 'WECHAT', 'WEIBO', 'XIAOHONGSHU',
  ])

  const ciphertext = Buffer.from(material.contactCiphertexts.WECHAT, 'base64')
  const nonce = ciphertext.subarray(0, 12)
  const payload = ciphertext.subarray(12)
  const encrypted = payload.subarray(0, -16)
  const tag = payload.subarray(-16)
  const decipher = createDecipheriv('aes-256-gcm', key, nonce)
  decipher.setAAD(Buffer.from('V1', 'utf8'))
  decipher.setAuthTag(tag)
  const plaintext = Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8')
  assert.equal(plaintext, 'debug_wechat_2026')

  const serialized = module.renderPsqlVariables(material)
  assert.doesNotMatch(serialized, new RegExp(encodedKey.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&'), 'u'))
  assert.doesNotMatch(serialized, new RegExp(pepper, 'u'))
  assert.doesNotMatch(serialized, /debug_wechat_2026/u)
})

test('runner keeps credentials local, validates dependencies and removes temporary SQL', async () => {
  const runner = await readFile(runnerPath, 'utf8')

  for (const contract of [
    'umask 077',
    '.local/local-debug-accounts.env',
    'chmod 600',
    'mktemp',
    'trap cleanup EXIT',
    'docker compose',
    'exec -T postgres',
    'generate-local-debug-seed-material.mjs',
    '2026-07-29_seed_local_debug_accounts.sql',
    'CONTACT_ENCRYPTION_KEYS_V1',
  ]) {
    assert.match(runner, new RegExp(contract.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&'), 'u'))
  }
  assert.doesNotMatch(runner, /set -x/u)
  assert.doesNotMatch(runner, /CONTACT_ENCRYPTION_KEY_V1/u)
  assert.match(runner, /key_variable="CONTACT_ENCRYPTION_KEYS_\$\{current_key_id\}"/u)
  assert.doesNotMatch(runner, /cat ["']?\$\{?credentials/u)
})

test('local runtime credentials are excluded from Git and Docker contexts', async () => {
  const [gitignore, dockerignore] = await Promise.all([
    readFile(join(projectRoot, '.gitignore'), 'utf8'),
    readFile(join(projectRoot, '.dockerignore'), 'utf8'),
  ])

  assert.match(gitignore, /^\.local\/$/mu)
  assert.match(dockerignore, /^\.local\/$/mu)
})
