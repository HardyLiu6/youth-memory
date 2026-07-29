import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import {
  chmod,
  lstat,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import test from 'node:test'

const execFileAsync = promisify(execFile)
const scriptPath = new URL('./configure-local-amap.mjs', import.meta.url)

async function fixture() {
  const directory = await mkdtemp(join(tmpdir(), 'youth-memory-amap-config-'))
  const sourcePath = join(directory, 'frontend.env')
  const envFilePath = join(directory, '.env')
  const secretFilePath = join(directory, '.secrets', 'amap-security-code')
  await writeFile(sourcePath, [
    'VITE_API_BASE_URL=/api/v1',
    'VITE_AMAP_WEB_KEY=publicWebKey1234567890',
    'AMAP_SECURITY_CODE=serverSecurityCode1234567890',
  ].join('\n'), { mode: 0o600 })
  await writeFile(envFilePath, [
    'POSTGRES_PASSWORD=preserve-database-secret',
    'AMAP_ENABLED=false',
    'AMAP_WEB_KEY=',
    'AMAP_SECURITY_CODE_FILE=./deploy/nginx/amap-security-code.disabled',
  ].join('\n'), { mode: 0o600 })
  return { directory, sourcePath, envFilePath, secretFilePath }
}

test('migrates legacy frontend values atomically without disclosing them', async (context) => {
  const paths = await fixture()
  context.after(() => rm(paths.directory, { recursive: true, force: true }))

  const result = await execFileAsync(process.execPath, [
    scriptPath.pathname,
    '--source', paths.sourcePath,
    '--env-file', paths.envFilePath,
    '--secret-file', paths.secretFilePath,
  ])
  const env = await readFile(paths.envFilePath, 'utf8')
  const secret = await readFile(paths.secretFilePath, 'utf8')

  assert.match(env, /^POSTGRES_PASSWORD=preserve-database-secret$/mu)
  assert.match(env, /^VITE_API_BASE_URL=\/api\/v1$/mu)
  assert.match(env, /^API_PROXY_TARGET=http:\/\/127\.0\.0\.1:8080$/mu)
  assert.match(env, /^AMAP_ENABLED=true$/mu)
  assert.match(env, /^AMAP_WEB_KEY=publicWebKey1234567890$/mu)
  assert.match(env, /^AMAP_SECURITY_CODE_FILE=.*amap-security-code$/mu)
  assert.match(env, /^VITE_AMAP_DEBUG=false$/mu)
  assert.equal(secret, 'serverSecurityCode1234567890\n')
  assert.equal((await lstat(paths.secretFilePath)).mode & 0o777, 0o600)
  assert.doesNotMatch(result.stdout + result.stderr, /publicWebKey|serverSecurityCode/u)

  const firstEnv = env
  await execFileAsync(process.execPath, [
    scriptPath.pathname,
    '--source', paths.sourcePath,
    '--env-file', paths.envFilePath,
    '--secret-file', paths.secretFilePath,
  ])
  assert.equal(await readFile(paths.envFilePath, 'utf8'), firstEnv)
})

test('removes the legacy source only when explicitly requested', async (context) => {
  const paths = await fixture()
  context.after(() => rm(paths.directory, { recursive: true, force: true }))

  await execFileAsync(process.execPath, [
    scriptPath.pathname,
    '--source', paths.sourcePath,
    '--env-file', paths.envFilePath,
    '--secret-file', paths.secretFilePath,
    '--remove-source',
  ])
  await assert.rejects(lstat(paths.sourcePath), { code: 'ENOENT' })
})

test('rejects invalid values and symbolic links without changing targets', async (context) => {
  const paths = await fixture()
  context.after(() => rm(paths.directory, { recursive: true, force: true }))
  const originalEnv = await readFile(paths.envFilePath, 'utf8')
  await writeFile(paths.sourcePath, [
    'VITE_AMAP_WEB_KEY=short',
    'AMAP_SECURITY_CODE=serverSecurityCode1234567890',
  ].join('\n'))

  await assert.rejects(execFileAsync(process.execPath, [
    scriptPath.pathname,
    '--source', paths.sourcePath,
    '--env-file', paths.envFilePath,
    '--secret-file', paths.secretFilePath,
  ]))
  assert.equal(await readFile(paths.envFilePath, 'utf8'), originalEnv)

  await rm(paths.sourcePath)
  await symlink(paths.envFilePath, paths.sourcePath)
  await assert.rejects(execFileAsync(process.execPath, [
    scriptPath.pathname,
    '--source', paths.sourcePath,
    '--env-file', paths.envFilePath,
    '--secret-file', paths.secretFilePath,
  ]))

  await rm(paths.sourcePath)
  await writeFile(paths.sourcePath, [
    'VITE_AMAP_WEB_KEY=publicWebKey1234567890',
    'AMAP_SECURITY_CODE=serverSecurityCode1234567890',
  ].join('\n'))
  await mkdir(join(paths.directory, '.secrets'))
  await symlink(paths.envFilePath, paths.secretFilePath)
  await assert.rejects(execFileAsync(process.execPath, [
    scriptPath.pathname,
    '--source', paths.sourcePath,
    '--env-file', paths.envFilePath,
    '--secret-file', paths.secretFilePath,
  ]))
  assert.equal(await readFile(paths.envFilePath, 'utf8'), originalEnv)
})
