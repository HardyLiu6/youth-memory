import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

import {
  findTrackedBoundaryViolations,
  scanArtifactsForSecret,
} from './scan-amap-secret-boundary.mjs'

test('tracked boundary accepts public runtime config and server-only secret file references', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ym-amap-safe-'))
  await mkdir(join(root, 'frontend', 'src'), { recursive: true })
  await writeFile(join(root, 'frontend', 'src', 'config.ts'),
    "window.__YM_RUNTIME_CONFIG__ = { amapWebKey: 'public', amapServiceHost: '/_AMapService' }\n")
  await writeFile(join(root, 'frontend', '.env.production'), 'VITE_AMAP_WEB_KEY=\n')
  await writeFile(join(root, 'frontend', 'Dockerfile'), 'ARG VITE_API_BASE_URL=/api/v1\n')
  await writeFile(join(root, 'docker-compose.yml'),
    'environment:\n  AMAP_SECURITY_CODE_FILE: /run/secrets/amap_security_code\n')

  const violations = await findTrackedBoundaryViolations(root, [
    'frontend/src/config.ts',
    'frontend/.env.production',
    'frontend/Dockerfile',
    'docker-compose.yml',
  ])

  assert.deepEqual(violations, [])
})

test('tracked boundary rejects committed AMap secrets and client or build-time secret access', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ym-amap-leak-'))
  await mkdir(join(root, 'frontend', 'src'), { recursive: true })
  await writeFile(join(root, 'frontend', '.env.development'),
    'VITE_AMAP_WEB_KEY=publicKey123456\nVITE_AMAP_SECURITY_CODE=secretCode123456\n')
  await writeFile(join(root, 'frontend', 'src', 'loader.ts'),
    "window._AMapSecurityConfig = { securityJsCode: 'secretCode123456' }\n")
  await writeFile(join(root, 'frontend', 'Dockerfile'), 'ARG AMAP_SECURITY_CODE\n')
  await writeFile(join(root, 'docker-compose.yml'),
    'services:\n  frontend:\n    build:\n      args:\n        AMAP_SECURITY_CODE: ${AMAP_SECURITY_CODE}\n')

  const violations = await findTrackedBoundaryViolations(root, [
    'frontend/.env.development',
    'frontend/src/loader.ts',
    'frontend/Dockerfile',
    'docker-compose.yml',
  ])

  assert.equal(violations.length, 5)
  assert.ok(violations.every((violation) => !violation.includes('secretCode123456')))
})

test('artifact scan reports paths without echoing the secret', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ym-amap-artifact-'))
  const secret = 'artifactSecret1234567890'
  const safe = join(root, 'safe.js')
  const leaked = join(root, 'leaked.js')
  await writeFile(safe, 'window.config = { enabled: true }\n')
  await writeFile(leaked, `window.config = { token: '${secret}' }\n`)

  const violations = await scanArtifactsForSecret([root], secret)

  assert.deepEqual(violations, [leaked])
  assert.ok(violations.every((violation) => !violation.includes(secret)))
  assert.doesNotMatch(JSON.stringify(violations), new RegExp(secret))
  assert.equal((await readFile(safe, 'utf8')).includes(secret), false)
})
