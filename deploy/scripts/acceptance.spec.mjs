import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { EventEmitter } from 'node:events'
import { chmod, lstat, mkdir, mkdtemp, readFile, readdir, realpath, rename, rm, stat, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import test, { after } from 'node:test'
import { promisify } from 'node:util'

import {
  ACCEPTANCE_ENVIRONMENT_KEYS,
  ACCEPTANCE_PROJECT_PATTERN,
  REGISTRY_PREFLIGHT_RETRY_DELAYS_MS,
  assertCleanStatus,
  assertDistinctPorts,
  assertDockerfileBaseImagesMultiArch,
  assertExactMigrationVersions,
  assertMinimumDockerComposeVersion,
  assertProjectResourcesAbsent,
  assertRuntimeContextIntegrity,
  cleanupFailedAcceptanceStartup,
  composeArguments,
  createAcceptanceState,
  createImmutableRuntimeContext,
  currentCandidateSha,
  expectedMigrationVersions,
  mergeAcceptanceEnvironment,
  readEnvironmentFile,
  readOwnedState,
  removeOwnedEnvironment,
  removeImmutableRuntimeContext,
  validateOwnedState,
  validateAcceptancePortBindings,
  validateMultiArchitectureImageIndex,
  withFailureCleanup,
  recoveryApplicationConfiguration,
  writeAcceptanceEnvironment,
} from './acceptance-lib.mjs'
import {
  validateEmptyBusinessBaseline,
  validateMediaFetchResults,
  validatePresignedAccess,
  validateSyntheticMediaTransition,
} from './acceptance-verification.mjs'

const repositoryRoot = new URL('../..', import.meta.url)
const execFileAsync = promisify(execFile)
const temporaryPaths = new Set()

after(async () => {
  await Promise.all([...temporaryPaths].map((path) => rm(path, { recursive: true, force: true })))
})

test('the single Compose file preserves local defaults and isolates the acceptance profile', async () => {
  const composeFiles = (await readdir(repositoryRoot))
    .filter((name) => /^docker-compose(?:\..+)?\.ya?ml$/.test(name))
  assert.deepEqual(composeFiles, ['docker-compose.yml'])

  const compose = await readFile(new URL('../../docker-compose.yml', import.meta.url), 'utf8')
  const dockerIgnore = await readFile(new URL('../../.dockerignore', import.meta.url), 'utf8')
  const envExample = await readFile(new URL('../../.env.example', import.meta.url), 'utf8')

  for (const service of ['postgres', 'minio', 'minio-init', 'mailpit', 'backend', 'frontend', 'pgadmin']) {
    assert.match(compose, new RegExp(`^  ${service}:`, 'm'))
  }
  assert.match(serviceBlock(compose, 'backend'), /profiles: \["app", "acceptance"\]/)
  assert.match(serviceBlock(compose, 'frontend'), /profiles: \["app", "acceptance"\]/)
  assert.match(serviceBlock(compose, 'pgadmin'), /profiles: \["dev"\]/)
  assert.match(serviceBlock(compose, 'minio-init'), /profiles: \["acceptance"\]/)
  assert.match(serviceBlock(compose, 'mailpit'), /profiles: \["acceptance"\]/)
  assert.doesNotMatch(serviceBlock(compose, 'postgres'), /profiles:/)
  assert.doesNotMatch(serviceBlock(compose, 'minio'), /profiles:/)
  assert.doesNotMatch(compose, /:latest\b/)
  const imageReferences = [...compose.matchAll(/^\s+image:\s+(\S+)\s*$/gm)]
    .map((match) => match[1])
  assert.equal(imageReferences.length, 5)
  for (const imageReference of imageReferences) {
    assert.match(imageReference, /@sha256:[0-9a-f]{64}$/)
  }
  assert.match(compose, /postgres@sha256:e013e867e712fec275706a6c51c966f0bb0c93cfa8f51000f85a15f9865a28cb/)
  assert.match(compose, /minio\/minio@sha256:a1ea29fa28355559ef137d71fc570e508a214ec84ff8083e39bc5428980b015e/)
  assert.match(compose, /minio\/mc@sha256:a7fe349ef4bd8521fb8497f55c6042871b2ae640607cf99d9bede5e9bdf11727/)
  assert.match(compose, /axllent\/mailpit@sha256:5a49a77c5bdbe7c5474450b4f46348d09949df3695257729c93a30369382d4f6/)
  assert.match(compose, /dpage\/pgadmin4:9\.5@sha256:2a830466aafd9cbc2aea0f76ff81a80dbbba819f2f5db7e69cb40e9cbdb6bc7b/)
  for (const portLine of compose.split(/\r?\n/).filter((line) => /^\s+- ".*:\d+"\s*$/.test(line))) {
    assert.match(portLine, /- "127\.0\.0\.1:/)
  }
  assert.match(compose, /127\.0\.0\.1:\$\{ACCEPTANCE_POSTGRES_PORT:-\$\{POSTGRES_PORT:-5432\}\}:5432/)
  assert.match(compose, /127\.0\.0\.1:\$\{ACCEPTANCE_MINIO_PORT:-9000\}:9000/)
  assert.match(compose, /127\.0\.0\.1:\$\{ACCEPTANCE_MAILPIT_HTTP_PORT:-8025\}:8025/)
  assert.match(compose, /127\.0\.0\.1:\$\{ACCEPTANCE_BACKEND_PORT:-\$\{BACKEND_PORT:-8080\}\}:8080/)
  assert.match(compose, /127\.0\.0\.1:\$\{ACCEPTANCE_FRONTEND_PORT:-\$\{FRONTEND_PORT:-80\}\}:80/)
  assert.match(compose, /127\.0\.0\.1:\$\{PGADMIN_PORT:-5050\}:8080/)
  assert.match(compose, /MINIO_ENDPOINT: http:\/\/minio:9000/)
  assert.match(compose, /MINIO_PUBLIC_ENDPOINT: \$\{MINIO_PUBLIC_ENDPOINT:-http:\/\/127\.0\.0\.1:\$\{ACCEPTANCE_MINIO_PORT:-9000\}\}/)
  assert.match(compose, /ADMIN_BOOTSTRAP_ENABLED: \$\{ADMIN_BOOTSTRAP_ENABLED:-false\}/)
  assert.match(compose, /SPRING_MAIL_HOST: \$\{SPRING_MAIL_HOST:-smtp\.example\.com\}/)
  assert.match(compose, /condition: service_healthy/)
  assert.match(compose, /postgres_data:\s*$/m)
  assert.match(compose, /minio_data:\s*$/m)
  assert.doesNotMatch(compose, /change_me|minioadmin/i)
  assert.match(compose, /context: \$\{ACCEPTANCE_RUNTIME_CONTEXT:-\.\}\/backend/)
  assert.match(compose, /context: \$\{ACCEPTANCE_RUNTIME_CONTEXT:-\.\}\s*$/m)
  assert.match(compose, /\$\{ACCEPTANCE_RUNTIME_CONTEXT:-\.\}\/deploy\/minio\/init-acceptance-buckets\.sh/)
  assert.match(compose, /restart: \$\{ACCEPTANCE_RESTART_POLICY:-unless-stopped\}/)
  assert.match(dockerIgnore, /^\.artifacts\/$/m)
  assert.match(envExample, /^MINIO_PUBLIC_ENDPOINT=$/m)
  for (const key of ['POSTGRES_PASSWORD', 'MINIO_ROOT_PASSWORD', 'ADMIN_BOOTSTRAP_PASSWORD']) {
    const assignments = compose.split(/\r?\n/).filter((line) => line.includes(`${key}:`))
    assert.ok(assignments.length > 0)
    for (const assignment of assignments) assert.match(assignment, new RegExp(`${key}:\\s*\\$\\{`))
  }
})

test('acceptance Compose config does not require an inactive pgAdmin password', async () => {
  const root = await temporaryRepository()
  const runtime = await writeAcceptanceEnvironment({
    repositoryRoot: root,
    runDirectory: join(root, '.artifacts', 'acceptance', 'compose-config'),
    candidateSha: '0123456789abcdef0123456789abcdef01234567',
    ports: completePorts(15100),
  })
  const environment = await readEnvironmentFile(runtime.envFile)
  environment.ACCEPTANCE_RUNTIME_CONTEXT = await realpath(repositoryRoot)
  assert.deepEqual(Object.keys(environment).sort(), [...ACCEPTANCE_ENVIRONMENT_KEYS].sort())
  assert.equal(Object.hasOwn(environment, 'PGADMIN_DEFAULT_PASSWORD'), false)

  const emptyEnvironmentFile = join(root, 'empty.env')
  await writeFile(emptyEnvironmentFile, '')
  await assert.doesNotReject(execFileAsync('docker', [
    'compose',
    '--env-file', emptyEnvironmentFile,
    '-f', join(await realpath(repositoryRoot), 'docker-compose.yml'),
    '--profile', 'acceptance',
    'config',
    '--quiet',
  ], {
    cwd: root,
    encoding: 'utf8',
    env: {
      HOME: root,
      PATH: process.env.PATH,
      ...environment,
    },
  }))
})

test('Compose sends one card-background configuration to backend runtime and bucket provisioning', async () => {
  const root = await temporaryRepository()
  const runtime = await writeAcceptanceEnvironment({
    repositoryRoot: root,
    runDirectory: join(root, '.artifacts', 'acceptance', 'card-background-config'),
    candidateSha: '0123456789abcdef0123456789abcdef01234567',
    ports: completePorts(15200),
  })
  const environment = await readEnvironmentFile(runtime.envFile)
  Object.assign(environment, {
    MEDIA_CARD_BACKGROUND_BUCKET: 'tenant-card-background',
    MEDIA_CARD_BACKGROUND_MAX_BYTES: '7340032',
    MEDIA_CARD_BACKGROUND_MAX_PIXELS: '12000000',
  })
  const emptyEnvironmentFile = join(root, 'empty.env')
  await writeFile(emptyEnvironmentFile, '')
  const { stdout } = await execFileAsync('docker', [
    'compose',
    '--env-file', emptyEnvironmentFile,
    '-f', join(await realpath(repositoryRoot), 'docker-compose.yml'),
    '--profile', 'acceptance',
    'config',
  ], {
    cwd: root,
    encoding: 'utf8',
    env: { PATH: process.env.PATH, ...environment },
  })

  const backend = serviceBlock(stdout, 'backend')
  const minioInit = serviceBlock(stdout, 'minio-init')
  for (const service of [backend, minioInit]) {
    assert.equal(composeEnvironmentValue(service, 'MEDIA_CARD_BACKGROUND_BUCKET'), 'tenant-card-background')
  }
  assert.equal(composeEnvironmentValue(backend, 'MEDIA_CARD_BACKGROUND_MAX_BYTES'), '7340032')
  assert.equal(composeEnvironmentValue(backend, 'MEDIA_CARD_BACKGROUND_MAX_PIXELS'), '12000000')
})

test('local and acceptance MinIO initializers provision the configured card-background bucket', async () => {
  const root = trackTemporaryPath(join(tmpdir(), `ym-card-bucket-init-${process.pid}-${crypto.randomUUID()}`))
  const bin = join(root, 'bin')
  const minioDirectory = join(root, 'deploy', 'minio')
  await mkdir(bin, { recursive: true })
  await mkdir(minioDirectory, { recursive: true })
  await writeFile(join(bin, 'docker'), '#!/bin/sh\nexit 0\n', { mode: 0o700 })
  await chmod(join(bin, 'docker'), 0o700)
  const localInit = await readFile(new URL('../minio/init-buckets.sh', import.meta.url), 'utf8')
  const localScript = join(minioDirectory, 'init-buckets.sh')
  await writeFile(localScript, localInit, { mode: 0o700 })
  await chmod(localScript, 0o700)
  const local = await execFileAsync('/bin/bash', [localScript], {
    encoding: 'utf8',
    env: {
      PATH: `${bin}:${process.env.PATH}`,
      MINIO_ACCESS_KEY: 'test-access',
      MINIO_SECRET_KEY: 'test-secret',
      MINIO_NETWORK: 'test-network',
      MEDIA_CARD_BACKGROUND_BUCKET: 'tenant-card-background',
    },
  })
  assert.match(local.stdout, /创建\/确认 bucket：tenant-card-background/)
  assert.doesNotMatch(local.stdout, /创建\/确认 bucket：youth-memory-card-background/)
  await assert.rejects(execFileAsync('/bin/bash', [localScript], {
    encoding: 'utf8',
    env: {
      PATH: `${bin}:${process.env.PATH}`,
      MINIO_ACCESS_KEY: 'test-access',
      MINIO_SECRET_KEY: 'test-secret',
      MINIO_NETWORK: 'test-network',
      MEDIA_CARD_BACKGROUND_BUCKET: 'youth-memory-avatar',
    },
  }))

  const callLog = join(root, 'mc-calls.log')
  const fakeMc = join(bin, 'mc')
  await writeFile(fakeMc, '#!/bin/sh\nprintf "%s\\n" "$*" >> "$MC_CALL_LOG"\n', { mode: 0o700 })
  await chmod(fakeMc, 0o700)
  const acceptanceScript = new URL('../minio/init-acceptance-buckets.sh', import.meta.url)
  await execFileAsync('/bin/sh', [acceptanceScript.pathname], {
    encoding: 'utf8',
    env: {
      PATH: `${bin}:${process.env.PATH}`,
      MC_CALL_LOG: callLog,
      MINIO_ACCESS_KEY: 'test-access',
      MINIO_SECRET_KEY: 'test-secret',
      MEDIA_CARD_BACKGROUND_BUCKET: 'tenant-card-background',
    },
  })
  const calls = await readFile(callLog, 'utf8')
  assert.match(calls, /acceptance\/tenant-card-background/)
  assert.doesNotMatch(calls, /acceptance\/youth-memory-card-background/)

  for (const bucket of ['unsafe/bucket', 'youth-memory-avatar']) {
    await assert.rejects(execFileAsync('/bin/sh', [acceptanceScript.pathname], {
      encoding: 'utf8',
      env: {
        PATH: `${bin}:${process.env.PATH}`,
        MC_CALL_LOG: callLog,
        MINIO_ACCESS_KEY: 'test-access',
        MINIO_SECRET_KEY: 'test-secret',
        MEDIA_CARD_BACKGROUND_BUCKET: bucket,
      },
    }))
  }
})

test('Docker Compose preflight accepts 2.24.4 or newer and rejects older or ambiguous output', () => {
  for (const version of ['2.24.4', 'v2.24.4', '2.24.5', '2.25.0', '2.40.3-desktop.1', '3.0.0']) {
    assert.doesNotThrow(() => assertMinimumDockerComposeVersion(version))
  }
  for (const version of ['2.24.3', '2.23.99', '1.29.2', 'v2', '', 'Docker Compose version v2.24.4']) {
    assert.throws(() => assertMinimumDockerComposeVersion(version), /Compose|2\.24\.4|version/i)
  }
})

test('every Dockerfile stage preserves the documented pinned multi-architecture contract', async () => {
  const contracts = new Map([
    ['../../backend/Dockerfile', [
      'FROM maven:3.9.9-eclipse-temurin-21-alpine@sha256:5a8b906c4faa11d33f6c74758f67db8eac25441e14b0729f6d50ff78992be58a AS build',
      'FROM eclipse-temurin:21-jre-alpine@sha256:3f08b13888f595cc49edabea7250ba69499ba25602b267da591720769400e08c',
    ]],
    ['../../frontend/Dockerfile', [
      'FROM node:22-alpine@sha256:c610fcdfb1d5b4740dd70c284ed3cb16bb857e0f7166196e36a5501df7a3aa32 AS build',
      'FROM nginx:1.27-alpine@sha256:65645c7bb6a0661892a8b03b89d0743208a18dd2f3f17a54ef4b76fb8e2f2a10',
    ]],
  ])
  for (const [path, expectedFromLines] of contracts) {
    const source = await readFile(new URL(path, import.meta.url), 'utf8')
    const fromLines = source.split(/\r?\n/).filter((line) => /^FROM\s+/i.test(line))
    assert.deepEqual(fromLines, expectedFromLines)
  }
  const documentation = await readFile(new URL('../../docs/隔离验收环境.md', import.meta.url), 'utf8')
  for (const expectedFromLines of contracts.values()) {
    for (const line of expectedFromLines) {
      const image = line.replace(/^FROM\s+/, '').replace(/\s+AS\s+\S+$/i, '')
      assert.match(documentation, new RegExp(image.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))
    }
  }
  assert.match(documentation, /registry-1\.docker\.io/)
  assert.match(documentation, /linux\/amd64/)
  assert.match(documentation, /linux\/arm64\/v8/)
  assert.match(documentation, /docker buildx imagetools inspect --raw/)
  assert.match(documentation, /冻结.*快照/s)
  assert.match(documentation, /不.*--env-file/s)
  assert.match(documentation, /每次.*启动.*在线|每次.*验收.*在线/s)
  assert.match(documentation, /离线.*(?:单元|契约)测试.*不能.*在线/s)
  assert.doesNotMatch(documentation, /2026-07-18 核对时/)
})

test('OCI image-index parser requires the pinned raw digest plus amd64 and arm64/v8 manifests', () => {
  const index = {
    schemaVersion: 2,
    mediaType: 'application/vnd.oci.image.index.v1+json',
    manifests: [
      { digest: `sha256:${'1'.repeat(64)}`, platform: { os: 'linux', architecture: 'amd64' } },
      { digest: `sha256:${'2'.repeat(64)}`, platform: { os: 'linux', architecture: 'arm64', variant: 'v8' } },
    ],
  }
  const raw = Buffer.from(JSON.stringify(index))
  const pinnedDigest = `sha256:${createHash('sha256').update(raw).digest('hex')}`

  assert.doesNotThrow(() => validateMultiArchitectureImageIndex({ rawManifest: raw, pinnedDigest }))
  assert.throws(() => validateMultiArchitectureImageIndex({
    rawManifest: raw,
    pinnedDigest: `sha256:${'f'.repeat(64)}`,
  }), /digest/i)
  assert.throws(() => validateMultiArchitectureImageIndex({
    rawManifest: Buffer.from(JSON.stringify({
      schemaVersion: 2,
      mediaType: 'application/vnd.oci.image.manifest.v1+json',
      config: {},
      layers: [],
    })),
    pinnedDigest: `sha256:${createHash('sha256').update(Buffer.from(JSON.stringify({
      schemaVersion: 2,
      mediaType: 'application/vnd.oci.image.manifest.v1+json',
      config: {},
      layers: [],
    }))).digest('hex')}`,
  }), /index|manifest/i)
  for (const manifests of [
    index.manifests.filter(({ platform }) => platform.architecture !== 'arm64'),
    index.manifests.map((manifest) => manifest.platform.architecture === 'arm64'
      ? { ...manifest, platform: { ...manifest.platform, variant: 'v7' } }
      : manifest),
  ]) {
    const candidate = Buffer.from(JSON.stringify({ ...index, manifests }))
    assert.throws(() => validateMultiArchitectureImageIndex({
      rawManifest: candidate,
      pinnedDigest: `sha256:${createHash('sha256').update(candidate).digest('hex')}`,
    }), /amd64|arm64|v8|platform/i)
  }
  for (const rawManifest of [Buffer.alloc(0), Buffer.from('{not-json')]) {
    assert.throws(() => validateMultiArchitectureImageIndex({
      rawManifest,
      pinnedDigest: `sha256:${createHash('sha256').update(rawManifest).digest('hex')}`,
    }), /manifest|index|JSON|empty/i)
  }
})

test('Dockerfile image preflight inspects mutable tags and binds their raw registry indexes to pinned digests', async () => {
  const root = trackTemporaryPath(join(tmpdir(), `ym-acceptance-images-${process.pid}-${crypto.randomUUID()}`))
  await mkdir(join(root, 'backend'), { recursive: true })
  await mkdir(join(root, 'frontend'), { recursive: true })
  const rawManifest = Buffer.from(JSON.stringify({
    schemaVersion: 2,
    mediaType: 'application/vnd.docker.distribution.manifest.list.v2+json',
    manifests: [
      { digest: `sha256:${'3'.repeat(64)}`, platform: { os: 'linux', architecture: 'amd64' } },
      { digest: `sha256:${'4'.repeat(64)}`, platform: { os: 'linux', architecture: 'arm64', variant: 'v8' } },
    ],
  }))
  const digest = createHash('sha256').update(rawManifest).digest('hex')
  await writeFile(join(root, 'backend', 'Dockerfile'), [
    `FROM maven:3.9@sha256:${digest} AS build`,
    `FROM eclipse-temurin:21@sha256:${digest}`,
    '',
  ].join('\n'))
  await writeFile(join(root, 'frontend', 'Dockerfile'), [
    `FROM node:22@sha256:${digest} AS build`,
    `FROM nginx:1.27@sha256:${digest}`,
    '',
  ].join('\n'))
  const calls = []

  await assertDockerfileBaseImagesMultiArch({
    runtimeContext: root,
    commandRunner: async (command, args) => {
      calls.push([command, args])
      return { stdout: rawManifest }
    },
  })

  assert.deepEqual(calls, [
    ['docker', ['buildx', 'imagetools', 'inspect', '--raw', 'maven:3.9']],
    ['docker', ['buildx', 'imagetools', 'inspect', '--raw', 'eclipse-temurin:21']],
    ['docker', ['buildx', 'imagetools', 'inspect', '--raw', 'node:22']],
    ['docker', ['buildx', 'imagetools', 'inspect', '--raw', 'nginx:1.27']],
  ])
  await assert.rejects(assertDockerfileBaseImagesMultiArch({
    runtimeContext: root,
    commandRunner: async () => ({ stdout: Buffer.alloc(0) }),
  }), /manifest|index|empty/i)
})

test('Dockerfile image preflight retries a bounded number of transient registry EOF failures', async () => {
  const root = await registryPreflightFixture()
  let calls = 0
  const delays = []

  await assert.doesNotReject(assertDockerfileBaseImagesMultiArch({
    runtimeContext: root.runtimeContext,
    commandRunner: async () => {
      calls += 1
      if (calls <= 2) {
        const error = new Error('docker buildx imagetools inspect failed')
        error.stderr = 'failed to fetch oauth token: unexpected EOF'
        throw error
      }
      return { stdout: root.rawManifest }
    },
    retryDelay: async (attempt) => { delays.push(attempt) },
  }))

  assert.equal(calls, 6)
  assert.deepEqual(delays, [1, 2])
})

test('Dockerfile image preflight fails after three transient registry EOF attempts', async () => {
  const root = await registryPreflightFixture()
  let calls = 0
  const delays = []
  const error = new Error('docker buildx imagetools inspect failed for https://registry-1.docker.io/v2/: unexpected EOF')

  await assert.rejects(assertDockerfileBaseImagesMultiArch({
    runtimeContext: root.runtimeContext,
    commandRunner: async () => {
      calls += 1
      throw error
    },
    retryDelay: async (attempt) => { delays.push(attempt) },
  }), /EOF/i)

  assert.equal(calls, 3)
  assert.deepEqual(delays, [1, 2])
})

test('Dockerfile image preflight does not retry local Docker, context or buildx plugin failures', async () => {
  const root = await registryPreflightFixture()
  for (const failure of [
    { message: 'Cannot connect to the Docker daemon at unix:///var/run/docker.sock. Is the docker daemon running?', code: 'ECONNREFUSED' },
    { message: 'docker context "desktop-linux" is unavailable: connection refused', code: 'ECONNREFUSED' },
    { message: "docker: 'buildx' is not a docker command while requesting https://registry-1.docker.io/v2/", code: 'ECONNREFUSED' },
    { message: 'unknown command: buildx while requesting https://registry-1.docker.io/v2/', code: 'ECONNREFUSED' },
    { message: 'exec: docker-buildx: executable file not found while requesting https://registry-1.docker.io/v2/', code: 'ECONNREFUSED' },
    { message: 'failed to find buildx plugin while requesting https://registry-1.docker.io/v2/', code: 'ECONNREFUSED' },
  ]) {
    let calls = 0
    let retries = 0
    const error = Object.assign(new Error(failure.message), failure)
    await assert.rejects(assertDockerfileBaseImagesMultiArch({
      runtimeContext: root.runtimeContext,
      commandRunner: async () => {
        calls += 1
        throw error
      },
      retryDelay: async () => { retries += 1 },
    }), /Docker|context|buildx|plugin/i)
    assert.equal(calls, 1)
    assert.equal(retries, 0)
  }
})

test('Dockerfile image preflight retries registry-scoped connection failures and has fixed retry delays', async () => {
  const root = await registryPreflightFixture()
  let calls = 0
  const delays = []
  const error = Object.assign(
    new Error('failed to request https://registry-1.docker.io/v2/: connection refused'),
    { code: 'ECONNREFUSED' },
  )

  await assert.doesNotReject(assertDockerfileBaseImagesMultiArch({
    runtimeContext: root.runtimeContext,
    commandRunner: async () => {
      calls += 1
      if (calls === 1) throw error
      return { stdout: root.rawManifest }
    },
    retryDelay: async (attempt) => { delays.push(attempt) },
  }))

  assert.deepEqual(REGISTRY_PREFLIGHT_RETRY_DELAYS_MS, [250, 500])
  assert.equal(calls, 5)
  assert.deepEqual(delays, [1])
})

test('Dockerfile image preflight retries Docker Hub 429 and 5xx responses before completing every image', async () => {
  const root = await registryPreflightFixture()
  const expectedTags = [
    'maven:3.9',
    'maven:3.9',
    'eclipse-temurin:21',
    'node:22',
    'nginx:1.27',
  ]
  for (const stderr of [
    'Get "https://registry-1.docker.io/v2/": 429 Too Many Requests',
    'failed to fetch oauth token: Get "https://auth.docker.io/token": 503 Service Unavailable',
  ]) {
    const tags = []
    const delays = []
    await assert.doesNotReject(assertDockerfileBaseImagesMultiArch({
      runtimeContext: root.runtimeContext,
      commandRunner: async (_command, args) => {
        tags.push(args.at(-1))
        if (tags.length === 1) {
          const error = new Error('docker buildx imagetools inspect failed')
          error.stderr = stderr
          throw error
        }
        return { stdout: root.rawManifest }
      },
      retryDelay: async (attempt) => { delays.push(attempt) },
    }))
    assert.deepEqual(tags, expectedTags)
    assert.deepEqual(delays, [1])
  }
})

test('Dockerfile image preflight does not retry permanent registry or manifest validation failures', async () => {
  const root = await registryPreflightFixture()
  let unauthorizedCalls = 0
  const unauthorizedError = new Error('docker buildx imagetools inspect failed: 401 Unauthorized')
  unauthorizedError.stderr = 'failed to authorize: 401 Unauthorized'

  await assert.rejects(assertDockerfileBaseImagesMultiArch({
    runtimeContext: root.runtimeContext,
    commandRunner: async () => {
      unauthorizedCalls += 1
      throw unauthorizedError
    },
    retryDelay: async () => { throw new Error('permanent errors must not delay') },
  }), /authorize|Unauthorized/i)
  assert.equal(unauthorizedCalls, 1)

  for (const invalidManifest of [
    Buffer.from('{not-json'),
    Buffer.from(JSON.stringify({
      schemaVersion: 2,
      mediaType: 'application/vnd.oci.image.manifest.v1+json',
      config: {},
      layers: [],
    })),
    Buffer.from(JSON.stringify({
      schemaVersion: 2,
      mediaType: 'application/vnd.oci.image.index.v1+json',
      manifests: [
        { digest: `sha256:${'3'.repeat(64)}`, platform: { os: 'linux', architecture: 'amd64' } },
      ],
    })),
    Buffer.concat([root.rawManifest, Buffer.from('\n')]),
  ]) {
    let manifestCalls = 0
    await assert.rejects(assertDockerfileBaseImagesMultiArch({
      runtimeContext: root.runtimeContext,
      commandRunner: async () => {
        manifestCalls += 1
        return { stdout: invalidManifest }
      },
      retryDelay: async () => { throw new Error('invalid manifests must not delay') },
    }), /manifest|index|JSON|digest/i)
    assert.equal(manifestCalls, 1)
  }
})

test('run, state and environment paths reject intermediate symlinks and external realpaths', async () => {
  const root = await temporaryRepository()
  const candidateSha = 'abcdef0123456789abcdef0123456789abcdef01'
  const external = trackTemporaryPath(join(tmpdir(), `ym-acceptance-external-${crypto.randomUUID()}`))
  await mkdir(external, { recursive: true })
  const linkedRun = join(root, '.artifacts', 'acceptance', 'linked-run')
  await symlink(external, linkedRun, 'dir')
  await assert.rejects(writeAcceptanceEnvironment({
    repositoryRoot: root,
    runDirectory: linkedRun,
    candidateSha,
    ports: completePorts(13000),
  }), /symlink|realpath|escape/i)

  const state = createAcceptanceState({
    repositoryRoot: root,
    runDirectory: linkedRun,
    projectName: 'ym-acceptance-abcdef012345-789abc',
    candidateSha,
    envFile: join(linkedRun, 'acceptance.env'),
    ports: completePorts(13000),
  })
  await writeFile(join(external, 'acceptance.env'), 'POSTGRES_DB=outside\n', { mode: 0o600 })
  await writeFile(join(external, 'state.json'), `${JSON.stringify(state)}\n`, { mode: 0o600 })
  await assert.rejects(readOwnedState(join(linkedRun, 'state.json'), root), /symlink|realpath|escape/i)
  await assert.rejects(removeOwnedEnvironment(state, root), /symlink|realpath|escape/i)
})

test('state ownership and project-name guard reject cross-project teardown', async () => {
  const root = await temporaryRepository()
  const runDirectory = join(root, '.artifacts', 'acceptance', 'run-1')
  await mkdir(runDirectory, { recursive: true })
  const state = createAcceptanceState({
    repositoryRoot: root,
    runDirectory,
    projectName: 'ym-acceptance-a1b2c3d4e5f6-789abc',
    candidateSha: 'a1b2c3d4e5f6789abcdef0123456789abcdef012',
    envFile: join(runDirectory, 'acceptance.env'),
    ports: completePorts(18080),
  })

  assert.equal(state.schemaVersion, 5)
  assert.equal(state.composeFile, join(runDirectory, 'runtime-context', 'docker-compose.yml'))
  assert.equal(Object.hasOwn(state, 'composeFiles'), false)
  assert.match(state.projectName, ACCEPTANCE_PROJECT_PATTERN)
  const currentHead = state.candidateSha
  await assert.doesNotReject(validateOwnedState(state, root, { currentHead, requireCurrentHead: true }))
  await assert.rejects(
    validateOwnedState({ ...state, projectName: 'youth-memory' }, root, { currentHead, requireCurrentHead: true }),
    /project/i,
  )
  await assert.rejects(
    validateOwnedState({ ...state, repositoryRoot: join(root, 'other') }, root, { currentHead }),
    /ownership/i,
  )
  await assert.rejects(validateOwnedState({ ...state, runDirectory: tmpdir() }, root, { currentHead }), /artifact/i)
  await assert.rejects(validateOwnedState({
    ...state,
    ports: { frontend: state.ports.frontend },
  }, root, { currentHead }), /port/i)
  await assert.rejects(
    validateOwnedState(state, root, { currentHead: 'f'.repeat(40), requireCurrentHead: true }),
    /candidate/i,
  )
  await assert.doesNotReject(validateOwnedState(state, root, { currentHead: 'f'.repeat(40) }))
  await assert.rejects(
    validateOwnedState({ ...state, schemaVersion: 4 }, root, { currentHead }),
    /ownership|schema/i,
  )
})

test('generated runtime credentials are private, non-placeholder and not returned to callers', async () => {
  const root = await temporaryRepository()
  const runDirectory = join(root, '.artifacts', 'acceptance', 'run-2')
  const result = await writeAcceptanceEnvironment({
    repositoryRoot: root,
    runDirectory,
    candidateSha: '0123456789abcdef0123456789abcdef01234567',
    ports: {
      postgres: 12001,
      minio: 12002,
      minioConsole: 12003,
      mailpitSmtp: 12004,
      mailpitHttp: 12005,
      backend: 12006,
      frontend: 12007,
    },
  })
  const stat = await lstat(result.envFile)
  const env = await readFile(result.envFile, 'utf8')

  assert.equal(stat.mode & 0o777, 0o600)
  assert.match(result.projectName, ACCEPTANCE_PROJECT_PATTERN)
  assert.match(result.projectName, /^ym-acceptance-0123456789ab-[0-9a-f]{6,}$/)
  assert.equal(Object.hasOwn(result, 'secrets'), false)
  assert.doesNotMatch(JSON.stringify(result), /POSTGRES_PASSWORD|JWT_SECRET|ADMIN_BOOTSTRAP_PASSWORD/)
  assert.doesNotMatch(env, /change_me|minioadmin/)
  for (const name of [
    'POSTGRES_PASSWORD',
    'MINIO_ACCESS_KEY',
    'MINIO_SECRET_KEY',
    'JWT_SECRET',
    'INVITE_CODE_PEPPER',
    'CONTACT_ENCRYPTION_KEYS_V1',
    'ADMIN_BOOTSTRAP_PASSWORD',
  ]) {
    assert.match(env, new RegExp(`^${name}=\\S+$`, 'm'))
  }
  assert.match(env, /^E2E_BASE_URL=http:\/\/127\.0\.0\.1:\d+$/m)
  assert.match(env, /^E2E_MAILPIT_URL=http:\/\/127\.0\.0\.1:\d+$/m)
  assert.match(env, /^POSTGRES_DB=youth_memory_acc_[0-9a-f]{8}_[0-9a-f]{6,}$/m)
})

test('recovery target inherits required application settings while infrastructure remains isolated', async () => {
  const root = await temporaryRepository()
  const source = await writeAcceptanceEnvironment({
    repositoryRoot: root,
    runDirectory: join(root, '.artifacts', 'acceptance', 'recovery-source'),
    candidateSha: '0123456789abcdef0123456789abcdef01234567',
    ports: completePorts(12100),
  })
  const sourceEnvironment = await readEnvironmentFile(source.envFile)
  const inherited = recoveryApplicationConfiguration(sourceEnvironment)
  const target = await writeAcceptanceEnvironment({
    repositoryRoot: root,
    runDirectory: join(root, '.artifacts', 'acceptance', 'recovery-target'),
    candidateSha: '0123456789abcdef0123456789abcdef01234567',
    ports: completePorts(13100),
    recoveryApplicationConfiguration: inherited,
  })
  const targetEnvironment = await readEnvironmentFile(target.envFile)
  assert.deepEqual(recoveryApplicationConfiguration(targetEnvironment), inherited)
  assert.equal(targetEnvironment.E2E_ADMIN_EMAIL, inherited.ADMIN_BOOTSTRAP_EMAIL)
  assert.equal(targetEnvironment.E2E_ADMIN_PASSWORD, inherited.ADMIN_BOOTSTRAP_PASSWORD)
  for (const key of ['POSTGRES_DB', 'POSTGRES_PASSWORD', 'MINIO_ACCESS_KEY', 'MINIO_SECRET_KEY']) {
    assert.notEqual(targetEnvironment[key], sourceEnvironment[key])
  }
  await assert.rejects(writeAcceptanceEnvironment({
    repositoryRoot: root,
    runDirectory: join(root, '.artifacts', 'acceptance', 'recovery-invalid'),
    candidateSha: '0123456789abcdef0123456789abcdef01234567',
    ports: completePorts(14100),
    recoveryApplicationConfiguration: { ...inherited, POSTGRES_PASSWORD: 'forbidden' },
  }), /application configuration/i)
})

test('acceptance environment uses an exact key schema and cannot inject process or Compose controls', async () => {
  const root = await temporaryRepository()
  const runtime = await writeAcceptanceEnvironment({
    repositoryRoot: root,
    runDirectory: join(root, '.artifacts', 'acceptance', 'run-exact-environment'),
    candidateSha: '234567890abcdef1234567890abcdef123456789',
    ports: completePorts(12500),
  })
  const original = await readFile(runtime.envFile, 'utf8')
  const environment = await readEnvironmentFile(runtime.envFile)

  assert.deepEqual(Object.keys(environment).sort(), [...ACCEPTANCE_ENVIRONMENT_KEYS].sort())
  assert.equal(environment.ACCEPTANCE_RESTART_POLICY, 'no')
  assert.equal(environment.ADMIN_BOOTSTRAP_ENABLED, 'true')
  assert.equal(environment.SPRING_PROFILES_ACTIVE, 'prod')
  assert.equal(environment.AMAP_ENABLED, 'false')
  assert.equal(environment.APP_REVISION, runtime.candidateSha)
  assert.equal(environment.APP_SOURCE_STATE, 'clean')
  assert.equal(Object.hasOwn(environment, 'VITE_AMAP_WEB_KEY'), false)
  assert.equal(environment.MINIO_PUBLIC_ENDPOINT, `http://127.0.0.1:${environment.ACCEPTANCE_MINIO_PORT}`)
  assert.equal(environment.MEDIA_CARD_BACKGROUND_BUCKET, 'youth-memory-card-background')
  assert.equal(environment.MEDIA_CARD_BACKGROUND_MAX_BYTES, '10485760')
  assert.equal(environment.MEDIA_CARD_BACKGROUND_MAX_PIXELS, '20000000')
  assert.equal(environment.SPRING_MAIL_HOST, 'mailpit')
  assert.equal(environment.SPRING_MAIL_PORT, '1025')
  assert.equal(environment.SPRING_MAIL_USERNAME, '')
  assert.equal(environment.SPRING_MAIL_PASSWORD, '')
  const merged = mergeAcceptanceEnvironment({
    PATH: '/trusted/bin',
    HOME: '/trusted/home',
    SPRING_PROFILES_ACTIVE: 'attacker',
    MINIO_PUBLIC_ENDPOINT: 'https://attacker.invalid',
    SPRING_MAIL_HOST: 'attacker.invalid',
    APP_REVISION: 'attacker',
    APP_SOURCE_STATE: 'dirty',
  }, environment)
  assert.equal(merged.PATH, '/trusted/bin')
  assert.equal(merged.HOME, '/trusted/home')
  assert.equal(merged.COMPOSE_PROJECT_NAME, runtime.projectName)
  assert.equal(merged.SPRING_PROFILES_ACTIVE, 'prod')
  assert.equal(merged.MINIO_PUBLIC_ENDPOINT, environment.MINIO_PUBLIC_ENDPOINT)
  assert.equal(merged.SPRING_MAIL_HOST, 'mailpit')
  assert.equal(merged.APP_REVISION, runtime.candidateSha)
  assert.equal(merged.APP_SOURCE_STATE, 'clean')

  const mutations = [
    original.replace(/^POSTGRES_USER=.*\n/m, ''),
    `${original}POSTGRES_USER=duplicate\n`,
    `${original}PATH=/attacker/bin\n`,
    `${original}DOCKER_HOST=tcp://attacker.invalid:2375\n`,
    `${original}DOCKER_CONTEXT=attacker\n`,
    `${original}COMPOSE_FILE=/tmp/attacker.yml\n`,
    `${original}COMPOSE_PROFILES=attacker\n`,
    `${original}ILLEGAL-KEY=value\n`,
    original.replace(/^APP_REVISION=.*$/m, 'APP_REVISION=attacker'),
    original.replace(/^APP_SOURCE_STATE=clean$/m, 'APP_SOURCE_STATE=dirty'),
    original.replace(/^ACCEPTANCE_RESTART_POLICY=no$/m, 'ACCEPTANCE_RESTART_POLICY=unless-stopped'),
    original.replace(/^ADMIN_BOOTSTRAP_ENABLED=true$/m, 'ADMIN_BOOTSTRAP_ENABLED=false'),
    original.replace(/^SPRING_PROFILES_ACTIVE=prod$/m, 'SPRING_PROFILES_ACTIVE=dev'),
    original.replace(/^MINIO_PUBLIC_ENDPOINT=.*$/m, 'MINIO_PUBLIC_ENDPOINT=https://attacker.invalid'),
    original.replace(/^SPRING_MAIL_HOST=mailpit$/m, 'SPRING_MAIL_HOST=attacker.invalid'),
    original.replace(/^MEDIA_CARD_BACKGROUND_BUCKET=.*$/m, 'MEDIA_CARD_BACKGROUND_BUCKET=unsafe/bucket'),
    original.replace(/^MEDIA_CARD_BACKGROUND_MAX_BYTES=.*$/m, 'MEDIA_CARD_BACKGROUND_MAX_BYTES=0'),
    original.replace(/^MEDIA_CARD_BACKGROUND_MAX_PIXELS=.*$/m, 'MEDIA_CARD_BACKGROUND_MAX_PIXELS=not-a-number'),
  ]
  for (const mutation of mutations) {
    await writeFile(runtime.envFile, mutation, { mode: 0o600 })
    await assert.rejects(readEnvironmentFile(runtime.envFile), /environment|schema|duplicate|key/i)
    await assert.rejects(readOwnedState(runtime.stateFile, root, { requireRuntimeContext: false }),
      /environment|schema|duplicate|key/i)
  }
  assert.throws(() => mergeAcceptanceEnvironment({}, { ...environment, PATH: '/attacker/bin' }),
    /environment|schema|key/i)
})

test('dirty worktrees and migration drift are hard failures', async () => {
  assert.doesNotThrow(() => assertCleanStatus(''))
  for (const dirty of [' M README.md\n', '?? local.txt\n', 'A  staged.txt\n']) {
    assert.throws(() => assertCleanStatus(dirty), /clean/i)
  }

  const root = await temporaryRepository()
  const migrations = join(root, 'backend', 'src', 'main', 'resources', 'db', 'migration')
  await mkdir(migrations, { recursive: true })
  await writeFile(join(migrations, 'V1__base.sql'), '-- base\n')
  await writeFile(join(migrations, 'V2_1__next.sql'), '-- next\n')
  assert.deepEqual(await expectedMigrationVersions(root), ['1', '2.1'])
  assert.doesNotThrow(() => assertExactMigrationVersions(['1', '2.1'], ['2.1', '1']))
  assert.throws(() => assertExactMigrationVersions(['1', '2.1'], ['1']), /Flyway/i)
  assert.throws(() => assertExactMigrationVersions(['1', '2.1'], ['1', '2.1', '3']), /Flyway/i)
})

test('acceptance service ports must be distinct valid loopback ports', () => {
  assert.doesNotThrow(() => assertDistinctPorts({ frontend: 12001, backend: 12002 }))
  assert.throws(() => assertDistinctPorts({ frontend: 12001, backend: 12001 }), /port/i)
  assert.throws(() => assertDistinctPorts({ frontend: 0 }), /port/i)
})

test('state and environment require the exact acceptance port schema and bindings', () => {
  const ports = completePorts(14000)
  const environment = completeEnvironmentPorts(ports)
  assert.doesNotThrow(() => validateAcceptancePortBindings(ports, environment))

  for (const invalidPorts of [
    { frontend: ports.frontend },
    { ...ports, proxy: 14999 },
    { ...ports, backend: 0 },
    { ...ports, backend: ports.frontend },
  ]) assert.throws(() => validateAcceptancePortBindings(invalidPorts, environment), /port/i)

  const missing = { ...environment }
  delete missing.ACCEPTANCE_BACKEND_PORT
  const extra = { ...environment, ACCEPTANCE_PROXY_PORT: '14999' }
  const invalid = { ...environment, ACCEPTANCE_BACKEND_PORT: '0' }
  const drifted = { ...environment, ACCEPTANCE_BACKEND_PORT: String(ports.backend + 50) }
  for (const candidate of [missing, extra, invalid, drifted]) {
    assert.throws(() => validateAcceptancePortBindings(ports, candidate), /port/i)
  }
})

test('environment generation rejects an extra state port key', async () => {
  const root = await temporaryRepository()
  await assert.rejects(writeAcceptanceEnvironment({
    repositoryRoot: root,
    runDirectory: join(root, '.artifacts', 'acceptance', 'run-extra-port'),
    candidateSha: 'abcdefabcdefabcdefabcdefabcdefabcdefabcd',
    ports: { ...completePorts(14500), proxy: 14999 },
  }), /port/i)
})

test('owned state loading rejects an environment port that drifts from state', async () => {
  const root = await temporaryRepository()
  const ports = completePorts(15000)
  const runtime = await writeAcceptanceEnvironment({
    repositoryRoot: root,
    runDirectory: join(root, '.artifacts', 'acceptance', 'run-port-binding'),
    candidateSha: '1234567890abcdef1234567890abcdef12345678',
    ports,
  })
  await assert.doesNotReject(readOwnedState(runtime.stateFile, root, { requireRuntimeContext: false }))
  const environment = await readFile(runtime.envFile, 'utf8')
  await writeFile(runtime.envFile, environment.replace(
    `ACCEPTANCE_BACKEND_PORT=${ports.backend}`,
    `ACCEPTANCE_BACKEND_PORT=${ports.backend + 1}`,
  ), { mode: 0o600 })
  await assert.rejects(readOwnedState(runtime.stateFile, root, { requireRuntimeContext: false }), /port/i)
  await writeFile(runtime.envFile, environment.replace(
    `ACCEPTANCE_RUNTIME_CONTEXT=${runtime.runtimeContext}`,
    `ACCEPTANCE_RUNTIME_CONTEXT=${join(tmpdir(), 'external-runtime-context')}`,
  ), { mode: 0o600 })
  await assert.rejects(readOwnedState(runtime.stateFile, root, { requireRuntimeContext: false }), /runtime context/i)
  const otherProject = `ym-acceptance-${runtime.candidateSha.slice(0, 12)}-ffffff`
  await writeFile(runtime.envFile, environment.replace(
    `COMPOSE_PROJECT_NAME=${runtime.projectName}`,
    `COMPOSE_PROJECT_NAME=${otherProject}`,
  ), { mode: 0o600 })
  await assert.rejects(readOwnedState(runtime.stateFile, root, { requireRuntimeContext: false }), /project/i)
  await writeFile(runtime.envFile, environment.replace(
    `COMPOSE_PROJECT_NAME=${runtime.projectName}\n`,
    '',
  ), { mode: 0o600 })
  await assert.rejects(readOwnedState(runtime.stateFile, root, { requireRuntimeContext: false }),
    /project|schema|environment/i)
  await writeFile(runtime.envFile, `${environment}COMPOSE_PROJECT_NAME=${otherProject}\n`, { mode: 0o600 })
  await assert.rejects(readOwnedState(runtime.stateFile, root, { requireRuntimeContext: false }), /duplicate|project/i)
})

test('owned state exposes one frozen validated environment snapshot unaffected by later file mutation', async () => {
  const root = await temporaryRepository()
  const runtime = await writeAcceptanceEnvironment({
    repositoryRoot: root,
    runDirectory: join(root, '.artifacts', 'acceptance', 'run-environment-snapshot'),
    candidateSha: '34567890abcdef1234567890abcdef1234567890',
    ports: completePorts(15200),
  })
  const state = await readOwnedState(runtime.stateFile, root, { requireRuntimeContext: false })
  const capturedJwtSecret = state.validatedEnvironment.JWT_SECRET
  const original = await readFile(runtime.envFile, 'utf8')
  await writeFile(runtime.envFile, original.replace(
    `JWT_SECRET=${capturedJwtSecret}`,
    'JWT_SECRET=valid-but-later-file-mutation',
  ), { mode: 0o600 })

  assert.equal(Object.isFrozen(state.validatedEnvironment), true)
  assert.equal(state.validatedEnvironment.JWT_SECRET, capturedJwtSecret)
  assert.throws(() => { state.validatedEnvironment.JWT_SECRET = 'in-memory-mutation' }, TypeError)
  assert.equal(state.validatedEnvironment.JWT_SECRET, capturedJwtSecret)
})

test('immutable runtime context keeps the candidate single compose and init files despite worktree mutation', async () => {
  const root = await temporaryGitRepository()
  const runDirectory = join(root, '.artifacts', 'acceptance', 'run-runtime-context')
  const candidateSha = (await execFileAsync('git', ['rev-parse', 'HEAD'], {
    cwd: root,
    encoding: 'utf8',
  })).stdout.trim()
  const runtime = await writeAcceptanceEnvironment({
    repositoryRoot: root,
    runDirectory,
    candidateSha,
    ports: completePorts(15500),
  })
  await writeFile(join(root, 'candidate.txt'), 'mutated-worktree\n')
  await writeFile(join(root, 'docker-compose.yml'), 'services:\n  mutated: {}\n')
  await writeFile(join(root, 'deploy', 'minio', 'init-acceptance-buckets.sh'), '# mutated worktree\n')
  const runtimeDirectory = runtime.runtimeContext

  await createImmutableRuntimeContext({ repositoryRoot: root, runDirectory, runtimeDirectory, candidateSha })
  assert.equal(await readFile(join(runtimeDirectory, 'candidate.txt'), 'utf8'), 'committed-candidate\n')
  assert.equal(await readFile(join(runtimeDirectory, 'docker-compose.yml'), 'utf8'), 'services: {}\n')
  assert.equal(await readFile(join(runtimeDirectory, 'deploy', 'minio', 'init-acceptance-buckets.sh'), 'utf8'),
    '# candidate init\n')
  const state = await readOwnedState(runtime.stateFile, root)
  assert.equal(state.composeFile, join(runtimeDirectory, 'docker-compose.yml'))
  const candidateCompose = join(runtimeDirectory, 'docker-compose.yml')
  await writeFile(candidateCompose, 'services:\n  drifted: {}\n')
  await assert.rejects(assertRuntimeContextIntegrity(state), /integrity|content|candidate/i)
  await writeFile(candidateCompose, 'services: {}\n')
  await chmod(join(runtimeDirectory, 'candidate.txt'), 0o755)
  await assert.rejects(assertRuntimeContextIntegrity(state), /mode|integrity/i)
  await chmod(join(runtimeDirectory, 'candidate.txt'), 0o644)
  const extraFile = join(runtimeDirectory, 'extra.txt')
  await writeFile(extraFile, 'extra\n')
  await assert.rejects(assertRuntimeContextIntegrity(state), /extra|integrity/i)
  await rm(extraFile)
  const extraDirectory = join(runtimeDirectory, 'extra-empty-directory')
  await mkdir(extraDirectory)
  await assert.rejects(assertRuntimeContextIntegrity(state), /extra|integrity/i)
  await rm(extraDirectory, { recursive: true })
  const initScript = join(runtimeDirectory, 'deploy', 'minio', 'init-acceptance-buckets.sh')
  await rm(initScript)
  await assert.rejects(assertRuntimeContextIntegrity(state), /missing|integrity|runtime file/i)
  await writeFile(initScript, '# candidate init\n')
  await assert.doesNotReject(assertRuntimeContextIntegrity(state))
  await removeImmutableRuntimeContext({ repositoryRoot: root, runDirectory, runtimeDirectory })
  await assert.rejects(lstat(runtimeDirectory), { code: 'ENOENT' })

  await assert.rejects(createImmutableRuntimeContext({
    repositoryRoot: root,
    runDirectory,
    runtimeDirectory: trackTemporaryPath(join(tmpdir(), `ym-external-runtime-${crypto.randomUUID()}`)),
    candidateSha,
  }), /runtime context|owned|outside/i)
})

test('SHA-256 repositories export and verify the complete candidate runtime by their native object format', async () => {
  const root = await temporaryGitRepository('sha256')
  const candidateSha = await currentCandidateSha(root)
  assert.match(candidateSha, /^[0-9a-f]{64}$/)
  const runDirectory = join(root, '.artifacts', 'acceptance', 'run-sha256-runtime')
  const runtime = await writeAcceptanceEnvironment({
    repositoryRoot: root,
    runDirectory,
    candidateSha,
    ports: completePorts(15700),
  })

  await createImmutableRuntimeContext({
    repositoryRoot: root,
    runDirectory,
    runtimeDirectory: runtime.runtimeContext,
    candidateSha,
  })
  const state = await readOwnedState(runtime.stateFile, root, { requireCurrentHead: true })

  assert.equal(state.objectFormat, 'sha256')
  assert.equal(state.candidateSha, candidateSha)
  await assert.doesNotReject(assertRuntimeContextIntegrity(state))
  assert.equal(await readFile(join(runtime.runtimeContext, 'candidate.txt'), 'utf8'), 'committed-candidate\n')
})

test('immutable runtime context rejects tracked symlinks and removes the failed export', async () => {
  const root = await temporaryGitRepository()
  await symlink('/tmp', join(root, 'tracked-link'))
  await execFileAsync('git', ['add', 'tracked-link'], { cwd: root })
  await execFileAsync('git', [
    '-c', 'user.name=Acceptance Test',
    '-c', 'user.email=acceptance@example.invalid',
    'commit', '-m', 'add symlink',
  ], { cwd: root })
  const candidateSha = (await execFileAsync('git', ['rev-parse', 'HEAD'], {
    cwd: root,
    encoding: 'utf8',
  })).stdout.trim()
  const runDirectory = join(root, '.artifacts', 'acceptance', 'run-symlink-export')
  const runtimeDirectory = join(runDirectory, 'runtime-context')
  await mkdir(runDirectory, { recursive: true })

  await assert.rejects(createImmutableRuntimeContext({
    repositoryRoot: root,
    runDirectory,
    runtimeDirectory,
    candidateSha,
  }), /symlink/i)
  await assert.rejects(lstat(runtimeDirectory), { code: 'ENOENT' })
})

test('compose arguments use one candidate runtime compose file and the acceptance profile', () => {
  const runtimeDirectory = '/owned/run/runtime-context'
  const state = {
    projectName: 'ym-acceptance-abcdef012345-789abc',
    envFile: '/owned/run/acceptance.env',
    composeFile: `${runtimeDirectory}/docker-compose.yml`,
  }
  assert.deepEqual(composeArguments(state, ['config', '--quiet']), [
    'compose', '--project-name', state.projectName,
    '-f', state.composeFile,
    '--profile', 'acceptance',
    'config', '--quiet',
  ])
  assert.equal(composeArguments(state, ['config']).includes('--env-file'), false)
})

test('resource-absence verification checks owned containers, volumes and networks', async () => {
  const projectName = 'ym-acceptance-abcdef012345-789abc'
  const calls = []
  const emptyRunner = async (command, args) => {
    calls.push([command, args])
    return { stdout: '' }
  }
  await assert.doesNotReject(assertProjectResourcesAbsent(projectName, { commandRunner: emptyRunner }))
  assert.deepEqual(calls.map(([, args]) => args[0]), ['ps', 'volume', 'network'])
  for (const [, args] of calls) {
    assert.ok(args.includes(`label=com.docker.compose.project=${projectName}`))
  }

  await assert.rejects(assertProjectResourcesAbsent(projectName, {
    commandRunner: async (_command, args) => ({ stdout: args[0] === 'volume' ? 'owned-volume\n' : '' }),
  }), /volume/i)
})

test('failure cleanup preserves both operation and cleanup errors', async () => {
  const operationError = new Error('docker build failed')
  const cleanupError = new Error('runtime cleanup failed')
  await assert.rejects(withFailureCleanup(
    async () => { throw operationError },
    async () => { throw cleanupError },
  ), (error) => error instanceof AggregateError
    && error.errors.includes(operationError)
    && error.errors.includes(cleanupError))
})

test('startup cleanup retains retry state when Compose down or resource absence proof fails', async () => {
  for (const failurePoint of ['down', 'absence']) {
    const root = await temporaryRepository()
    const runDirectory = join(root, '.artifacts', 'acceptance', `cleanup-${failurePoint}`)
    await mkdir(join(runDirectory, 'runtime-context'), { recursive: true })
    const envFile = join(runDirectory, 'acceptance.env')
    await writeFile(envFile, 'retained-secret-material\n', { mode: 0o600 })
    let runtimeRemoved = false
    let environmentRemoved = false
    const downError = new Error('compose down failed')
    const absenceError = new Error('resource absence failed')

    await assert.rejects(cleanupFailedAcceptanceStartup({
      runtimeReady: true,
      state: { projectName: 'ym-acceptance-abcdef012345-789abc' },
      environment: {},
      runtime: { repositoryRoot: root, runDirectory, runtimeContext: join(runDirectory, 'runtime-context') },
      downRunner: async () => {
        if (failurePoint === 'down') throw downError
      },
      resourceAbsenceChecker: async () => {
        if (failurePoint === 'absence') throw absenceError
      },
      runtimeRemover: async () => { runtimeRemoved = true },
      environmentRemover: async () => { environmentRemoved = true },
    }), (error) => error instanceof AggregateError
      && error.errors.includes(failurePoint === 'down' ? downError : absenceError))

    assert.equal(runtimeRemoved, false)
    assert.equal(environmentRemoved, false)
    assert.equal((await lstat(join(runDirectory, 'runtime-context'))).isDirectory(), true)
    assert.equal((await lstat(envFile)).isFile(), true)
  }
})

test('startup cleanup deletes runtime only after successful down and absence proof, and aggregates every error', async () => {
  const events = []
  const state = { projectName: 'ym-acceptance-abcdef012345-789abc' }
  await assert.doesNotReject(cleanupFailedAcceptanceStartup({
    runtimeReady: true,
    state,
    environment: {},
    runtime: { repositoryRoot: '/repo', runDirectory: '/run', runtimeContext: '/run/runtime-context' },
    downRunner: async () => { events.push('down') },
    resourceAbsenceChecker: async () => { events.push('absence') },
    runtimeRemover: async () => { events.push('runtime') },
    environmentRemover: async (ownedState, repositoryRoot) => {
      assert.equal(ownedState, state)
      assert.equal(repositoryRoot, '/repo')
      events.push('environment')
    },
  }))
  assert.deepEqual(events, ['down', 'absence', 'runtime', 'environment'])

  const operationError = new Error('startup operation failed')
  const downError = new Error('compose down failed')
  const absenceError = new Error('resource absence failed')
  await assert.rejects(withFailureCleanup(
    async () => { throw operationError },
    async () => cleanupFailedAcceptanceStartup({
      runtimeReady: true,
      state: { projectName: 'ym-acceptance-abcdef012345-789abc' },
      environment: {},
      runtime: { repositoryRoot: '/repo', runDirectory: '/run', runtimeContext: '/run/runtime-context' },
      downRunner: async () => { throw downError },
      resourceAbsenceChecker: async () => { throw absenceError },
      runtimeRemover: async () => { throw new Error('runtime removal must not run') },
      environmentRemover: async () => { throw new Error('environment removal must not run') },
    }),
  ), (error) => error instanceof AggregateError
    && error.errors.length === 3
    && error.errors.includes(operationError)
    && error.errors.includes(downError)
    && error.errors.includes(absenceError))
})

test('startup cleanup retains the environment when runtime removal fails', async () => {
  const runtimeError = new Error('runtime removal failed')
  let environmentRemoved = false
  await assert.rejects(cleanupFailedAcceptanceStartup({
    runtimeReady: true,
    state: { projectName: 'ym-acceptance-abcdef012345-789abc' },
    environment: {},
    runtime: { repositoryRoot: '/repo', runDirectory: '/run', runtimeContext: '/run/runtime-context' },
    downRunner: async () => {},
    resourceAbsenceChecker: async () => {},
    runtimeRemover: async () => { throw runtimeError },
    environmentRemover: async () => { environmentRemoved = true },
  }), (error) => error instanceof AggregateError && error.errors.includes(runtimeError))
  assert.equal(environmentRemoved, false)
})

test('startup cleanup reports environment deletion failure with the startup error', async () => {
  const operationError = new Error('startup operation failed')
  const environmentError = new Error('environment deletion failed')
  await assert.rejects(withFailureCleanup(
    async () => { throw operationError },
    async () => cleanupFailedAcceptanceStartup({
      runtimeReady: true,
      state: { projectName: 'ym-acceptance-abcdef012345-789abc' },
      environment: {},
      runtime: { repositoryRoot: '/repo', runDirectory: '/run', runtimeContext: '/run/runtime-context' },
      downRunner: async () => {},
      resourceAbsenceChecker: async () => {},
      runtimeRemover: async () => {},
      environmentRemover: async () => { throw environmentError },
    }),
  ), (error) => error instanceof AggregateError
    && error.errors.length === 2
    && error.errors.includes(operationError)
    && error.errors.includes(environmentError))
})

test('successful startup cleanup deletes acceptance.env but preserves state.json', async () => {
  const root = await temporaryRepository()
  const runtime = await writeAcceptanceEnvironment({
    repositoryRoot: root,
    runDirectory: join(root, '.artifacts', 'acceptance', 'cleanup-environment'),
    candidateSha: '0123456789abcdef0123456789abcdef01234567',
    ports: completePorts(16100),
  })
  const state = await readOwnedState(runtime.stateFile, root, { requireRuntimeContext: false })
  await mkdir(state.runtimeContext)

  await cleanupFailedAcceptanceStartup({
    runtimeReady: true,
    state,
    environment: state.validatedEnvironment,
    runtime: { ...runtime, repositoryRoot: root },
    downRunner: async () => {},
    resourceAbsenceChecker: async () => {},
    runtimeRemover: removeImmutableRuntimeContext,
    environmentRemover: removeOwnedEnvironment,
  })

  await assert.rejects(lstat(runtime.envFile), { code: 'ENOENT' })
  assert.equal((await lstat(runtime.stateFile)).isFile(), true)
})

test('pre-runtime startup failure removes credentials after proving resources absent', async () => {
  const root = await temporaryRepository()
  const runtime = await writeAcceptanceEnvironment({
    repositoryRoot: root,
    runDirectory: join(root, '.artifacts', 'acceptance', 'cleanup-before-runtime'),
    candidateSha: '0123456789abcdef0123456789abcdef01234567',
    ports: completePorts(17100),
  })
  const state = await readOwnedState(runtime.stateFile, root, { requireRuntimeContext: false })
  const operationError = new Error('resource preflight failed after validation')
  const events = []

  await assert.rejects(withFailureCleanup(
    async () => { throw operationError },
    async () => cleanupFailedAcceptanceStartup({
      runtimeReady: false,
      state,
      environment: state.validatedEnvironment,
      runtime: { ...runtime, repositoryRoot: root },
      downRunner: async () => { throw new Error('Compose down must not run before runtime creation') },
      resourceAbsenceChecker: async (projectName) => {
        assert.equal(projectName, state.projectName)
        events.push('absence')
      },
      runtimeRemover: async (paths) => {
        assert.equal(paths.runtimeDirectory, state.runtimeContext)
        events.push('runtime')
      },
      environmentRemover: async (ownedState, ownedRepositoryRoot) => {
        events.push('environment')
        await removeOwnedEnvironment(ownedState, ownedRepositoryRoot)
      },
    }),
  ), (error) => error === operationError)

  assert.deepEqual(events, ['absence', 'runtime', 'environment'])
  await assert.rejects(lstat(runtime.envFile), { code: 'ENOENT' })
  assert.equal((await lstat(runtime.stateFile)).isFile(), true)
})

test('pre-runtime startup failure retains credentials when project resources remain', async () => {
  const operationError = new Error('startup operation failed')
  const absenceError = new Error('project resources remain')
  let runtimeRemoved = false
  let environmentRemoved = false
  await assert.rejects(withFailureCleanup(
    async () => { throw operationError },
    async () => cleanupFailedAcceptanceStartup({
      runtimeReady: false,
      state: { projectName: 'ym-acceptance-abcdef012345-789abc' },
      environment: {},
      runtime: { repositoryRoot: '/repo', runDirectory: '/run', runtimeContext: '/run/runtime-context' },
      downRunner: async () => { throw new Error('Compose down must not run before runtime creation') },
      resourceAbsenceChecker: async () => { throw absenceError },
      runtimeRemover: async () => { runtimeRemoved = true },
      environmentRemover: async () => { environmentRemoved = true },
    }),
  ), (error) => error instanceof AggregateError
    && error.errors.length === 2
    && error.errors.includes(operationError)
    && error.errors.includes(absenceError))
  assert.equal(runtimeRemoved, false)
  assert.equal(environmentRemoved, false)
})

test('pre-runtime startup failure retains credentials when retry state is missing', async () => {
  for (const retryState of [
    { state: undefined, environment: {} },
    { state: { projectName: 'ym-acceptance-abcdef012345-789abc' }, environment: undefined },
  ]) {
    let absenceChecked = false
    let runtimeRemoved = false
    let environmentRemoved = false
    await assert.rejects(cleanupFailedAcceptanceStartup({
      runtimeReady: false,
      ...retryState,
      runtime: { repositoryRoot: '/repo', runDirectory: '/run', runtimeContext: '/run/runtime-context' },
      downRunner: async () => { throw new Error('Compose down must not run before runtime creation') },
      resourceAbsenceChecker: async () => { absenceChecked = true },
      runtimeRemover: async () => { runtimeRemoved = true },
      environmentRemover: async () => { environmentRemoved = true },
    }), (error) => error instanceof AggregateError
      && error.errors.some((nestedError) => /missing retry state/i.test(nestedError.message)))
    assert.equal(absenceChecked, false)
    assert.equal(runtimeRemoved, false)
    assert.equal(environmentRemoved, false)
  }
})

test('pre-runtime environment deletion failure is aggregated with the operation error', async () => {
  const operationError = new Error('startup operation failed')
  const environmentError = new Error('environment deletion failed')
  await assert.rejects(withFailureCleanup(
    async () => { throw operationError },
    async () => cleanupFailedAcceptanceStartup({
      runtimeReady: false,
      state: { projectName: 'ym-acceptance-abcdef012345-789abc' },
      environment: {},
      runtime: { repositoryRoot: '/repo', runDirectory: '/run', runtimeContext: '/run/runtime-context' },
      downRunner: async () => { throw new Error('Compose down must not run before runtime creation') },
      resourceAbsenceChecker: async () => {},
      runtimeRemover: async () => {},
      environmentRemover: async () => { throw environmentError },
    }),
  ), (error) => error instanceof AggregateError
    && error.errors.length === 2
    && error.errors.includes(operationError)
    && error.errors.includes(environmentError))
})

test('presigned access judgments reject unreachable hosts, invalid TTLs and bad HTTP outcomes', () => {
  const validUrl = 'http://127.0.0.1:19000/youth-memory-avatar/object?X-Amz-Expires=300&signature=test'
  const parsed = validatePresignedAccess({ accessUrl: validUrl, responseTtl: 300, expectedMinioPort: 19000 })
  assert.equal(parsed.hostname, '127.0.0.1')
  assert.doesNotThrow(() => validateMediaFetchResults({
    anonymousStatus: 403,
    signedStatus: 200,
    signedByteLength: 8,
  }))

  for (const candidate of [
    { accessUrl: validUrl, responseTtl: 0, expectedMinioPort: 19000 },
    { accessUrl: validUrl, responseTtl: 301, expectedMinioPort: 19000 },
    { accessUrl: validUrl, responseTtl: Number.NaN, expectedMinioPort: 19000 },
    { accessUrl: validUrl.replace('300', '299'), responseTtl: 300, expectedMinioPort: 19000 },
    { accessUrl: validUrl.replace('127.0.0.1', 'localhost'), responseTtl: 300, expectedMinioPort: 19000 },
    { accessUrl: validUrl, responseTtl: 300, expectedMinioPort: 19001 },
  ]) assert.throws(() => validatePresignedAccess(candidate), /presign|TTL|loopback|port/i)

  for (const outcome of [
    { anonymousStatus: 401, signedStatus: 200, signedByteLength: 8 },
    { anonymousStatus: 403, signedStatus: 204, signedByteLength: 8 },
    { anonymousStatus: 403, signedStatus: 200, signedByteLength: 0 },
  ]) assert.throws(() => validateMediaFetchResults(outcome), /media|anonymous|signed/i)
})

test('business baseline and synthetic transition judgments enforce exact P0 counts', () => {
  const baseline = p0Counts()
  assert.doesNotThrow(() => validateEmptyBusinessBaseline(baseline))
  assert.doesNotThrow(() => validateSyntheticMediaTransition(baseline, { ...baseline, mediaAssets: 1 }))
  assert.throws(() => validateEmptyBusinessBaseline({ ...baseline, inviteCodes: 1 }), /baseline/i)
  assert.throws(() => validateEmptyBusinessBaseline({
    ...baseline,
    memberActivityEvents: 1,
  }), /baseline/i)
  assert.throws(() => validateSyntheticMediaTransition(baseline, {
    ...baseline,
    mediaAssets: 1,
    contactViewLogs: 1,
  }), /unexpected|transition/i)
  const missing = { ...baseline }
  delete missing.adminAuditLogs
  assert.throws(() => validateEmptyBusinessBaseline(missing), /count|schema/i)
})

test('acceptance E2E bridge maps only browser controls from the validated state snapshot', async () => {
  const bridge = await import('./run-acceptance-e2e.mjs')
  assert.equal(typeof bridge.buildAcceptanceE2eEnvironment, 'function')
  assert.equal(typeof bridge.resolveLoopbackBaseUrl, 'function')
  const validatedEnvironment = Object.freeze({
    E2E_ADMIN_EMAIL: 'acceptance-admin@example.invalid',
    E2E_ADMIN_PASSWORD: 'acceptance-password',
    POSTGRES_PASSWORD: 'database-secret',
    MINIO_ACCESS_KEY: 'object-store-access',
    MINIO_SECRET_KEY: 'object-store-secret',
    JWT_SECRET: 'jwt-secret',
  })
  const state = {
    ports: { backend: 32106, mailpitHttp: 32105 },
    validatedEnvironment,
  }
  const environment = bridge.buildAcceptanceE2eEnvironment({
    processEnvironment: {
      PATH: process.env.PATH,
      HOME: process.env.HOME,
      TMPDIR: '/tmp',
      LANG: 'C.UTF-8',
      LC_ALL: 'C.UTF-8',
      TZ: 'Asia/Shanghai',
      CI: '0',
      E2E_BASE_URL: 'http://attacker.invalid:9000',
      E2E_API_BASE_URL: 'http://attacker.invalid:9001/api/v1',
      E2E_MAILPIT_URL: 'http://attacker.invalid:9002',
      E2E_ADMIN_EMAIL: 'attacker@example.invalid',
      E2E_ADMIN_PASSWORD: 'attacker-password',
      API_PROXY_TARGET: 'http://attacker.invalid:9003',
      VITE_API_BASE_URL: 'http://attacker.invalid:9004/api/v1',
      VITE_API_PROXY_TARGET: 'http://attacker.invalid:9005',
      POSTGRES_PASSWORD: 'parent-database-secret',
      MINIO_ACCESS_KEY: 'parent-object-store-access',
      MINIO_SECRET_KEY: 'parent-object-store-secret',
      JWT_SECRET: 'parent-jwt-secret',
      DATABASE_URL: 'postgresql://database-secret',
      AWS_SECRET_ACCESS_KEY: 'aws-secret',
      GH_TOKEN: 'github-token',
      UNKNOWN_TOKEN: 'unknown-token',
      APP_SECRET: 'application-secret',
      NODE_OPTIONS: '--import=/tmp/attacker.mjs',
      PLAYWRIGHT_BROWSERS_PATH: '/tmp/attacker-browsers',
      PLAYWRIGHT_UNKNOWN_CONTROL: 'attacker-control',
      VITE_UNKNOWN_CONTROL: 'attacker-vite-control',
      AMAP_ENABLED: 'true',
      AMAP_WEB_KEY: 'attackerPublicWebKey123456',
      AMAP_SECURITY_CODE_FILE: '/tmp/attacker-amap-security-code',
      UNKNOWN_ENVIRONMENT_KEY: 'unknown-value',
    },
    state,
    baseUrl: 'http://127.0.0.1:43174',
  })

  assert.deepEqual(environment, {
    PATH: process.env.PATH,
    HOME: process.env.HOME,
    TMPDIR: '/tmp',
    LANG: 'C.UTF-8',
    LC_ALL: 'C.UTF-8',
    TZ: 'Asia/Shanghai',
    CI: '1',
    E2E_ADMIN_EMAIL: validatedEnvironment.E2E_ADMIN_EMAIL,
    E2E_ADMIN_PASSWORD: validatedEnvironment.E2E_ADMIN_PASSWORD,
    E2E_MAILPIT_URL: 'http://127.0.0.1:32105',
    API_PROXY_TARGET: 'http://127.0.0.1:32106',
    E2E_BASE_URL: 'http://127.0.0.1:43174',
    AMAP_ENABLED: 'false',
  })
  for (const forbidden of [
    'E2E_API_BASE_URL',
    'VITE_API_BASE_URL',
    'VITE_API_PROXY_TARGET',
    'POSTGRES_PASSWORD',
    'MINIO_ACCESS_KEY',
    'MINIO_SECRET_KEY',
    'JWT_SECRET',
    'DATABASE_URL',
    'AWS_SECRET_ACCESS_KEY',
    'GH_TOKEN',
    'UNKNOWN_TOKEN',
    'APP_SECRET',
    'NODE_OPTIONS',
    'PLAYWRIGHT_BROWSERS_PATH',
    'PLAYWRIGHT_UNKNOWN_CONTROL',
    'VITE_UNKNOWN_CONTROL',
    'AMAP_WEB_KEY',
    'AMAP_SECURITY_CODE_FILE',
    'UNKNOWN_ENVIRONMENT_KEY',
  ]) assert.equal(Object.hasOwn(environment, forbidden), false, forbidden)
  await assert.doesNotReject(execFileAsync('pnpm', ['--version'], { env: environment, encoding: 'utf8' }))
})

test('acceptance E2E bridge enables AMap only from explicit paired external files', async () => {
  const bridge = await import('./run-acceptance-e2e.mjs')
  assert.equal(typeof bridge.resolveAmapE2eConfiguration, 'function')
  assert.equal(typeof bridge.disposeAmapE2eConfiguration, 'function')
  const root = await mkdtemp(join(tmpdir(), 'ym-amap-e2e-'))
  temporaryPaths.add(root)
  const webKeyFile = join(root, 'web-key')
  const securityCodeFile = join(root, 'security-code')
  await writeFile(webKeyFile, 'publicWebKey123456\n', { mode: 0o600 })
  await writeFile(securityCodeFile, 'privateSecurityCode123456\n', { mode: 0o600 })

  const amap = await bridge.resolveAmapE2eConfiguration({ webKeyFile, securityCodeFile })
  assert.equal(amap.enabled, true)
  assert.equal(Object.hasOwn(amap, 'webKey'), false)
  assert.notEqual(amap.webKeyFile, webKeyFile)
  assert.notEqual(amap.securityCodeFile, securityCodeFile)
  assert.equal(dirname(amap.webKeyFile), dirname(amap.securityCodeFile))
  const stableDirectory = dirname(amap.securityCodeFile)
  assert.equal(stableDirectory.startsWith(`${await realpath(tmpdir())}/ym-amap-e2e-`), true)
  assert.equal(amap.webKeyFile.endsWith('/web-key'), true)
  assert.equal(amap.securityCodeFile.endsWith('/security-code'), true)
  assert.equal((await stat(stableDirectory)).mode & 0o777, 0o700)
  assert.equal((await stat(amap.webKeyFile)).mode & 0o777, 0o600)
  assert.equal((await stat(amap.securityCodeFile)).mode & 0o777, 0o600)
  assert.equal(await readFile(amap.webKeyFile, 'utf8'), 'publicWebKey123456')
  assert.equal(await readFile(amap.securityCodeFile, 'utf8'), 'privateSecurityCode123456')
  const validatedEnvironment = Object.freeze({
    E2E_ADMIN_EMAIL: 'acceptance-admin@example.invalid',
    E2E_ADMIN_PASSWORD: 'acceptance-password',
  })
  const environment = bridge.buildAcceptanceE2eEnvironment({
    processEnvironment: { PATH: process.env.PATH, HOME: process.env.HOME },
    state: { ports: { backend: 32106, mailpitHttp: 32105 }, validatedEnvironment },
    baseUrl: 'http://127.0.0.1:43174',
    amap,
  })
  assert.equal(environment.AMAP_ENABLED, 'true')
  assert.equal(environment.AMAP_WEB_KEY_FILE, amap.webKeyFile)
  assert.equal(environment.AMAP_SECURITY_CODE_FILE, amap.securityCodeFile)
  assert.equal(Object.hasOwn(environment, 'AMAP_WEB_KEY'), false)
  assert.equal(JSON.stringify(environment).includes('publicWebKey123456'), false)
  assert.equal(JSON.stringify(environment).includes('privateSecurityCode123456'), false)
  await bridge.disposeAmapE2eConfiguration(amap)
  await assert.rejects(lstat(stableDirectory), { code: 'ENOENT' })

  await assert.rejects(
    bridge.resolveAmapE2eConfiguration({ webKeyFile }),
    /paired|together|成对/i,
  )
  await assert.rejects(
    bridge.resolveAmapE2eConfiguration({ securityCodeFile }),
    /paired|together|成对/i,
  )
  await assert.rejects(
    bridge.resolveAmapE2eConfiguration({ webKeyFile: 'relative-key', securityCodeFile }),
    /absolute|绝对/i,
  )
  const linkedSecurityCode = join(root, 'linked-security-code')
  await symlink(securityCodeFile, linkedSecurityCode)
  await assert.rejects(
    bridge.resolveAmapE2eConfiguration({ webKeyFile, securityCodeFile: linkedSecurityCode }),
    /regular|symbolic|普通|符号/i,
  )
  await chmod(securityCodeFile, 0o644)
  await assert.rejects(
    bridge.resolveAmapE2eConfiguration({ webKeyFile, securityCodeFile }),
    /permissions|0600|permission/i,
  )
  await chmod(securityCodeFile, 0o600)
  await writeFile(webKeyFile, 'your_amap_web_key\n', { mode: 0o600 })
  await assert.rejects(
    bridge.resolveAmapE2eConfiguration({ webKeyFile, securityCodeFile }),
    /placeholder|invalid|占位|非法/i,
  )
})

test('AMap credential ingestion reads one no-follow descriptor and isolates later path replacement', async () => {
  const bridge = await import('./run-acceptance-e2e.mjs')
  const root = await mkdtemp(join(tmpdir(), 'ym-amap-race-'))
  temporaryPaths.add(root)
  const webKeyFile = join(root, 'web-key')
  const securityCodeFile = join(root, 'security-code')
  await writeFile(webKeyFile, 'publicWebKeyOriginal123\n', { mode: 0o600 })
  await writeFile(securityCodeFile, 'securityCodeOriginal123\n', { mode: 0o600 })

  let replaced = false
  const amap = await bridge.resolveAmapE2eConfiguration(
    { webKeyFile, securityCodeFile },
    {
      afterCredentialOpen: async ({ label, path }) => {
        if (label !== 'AMap security code') return
        replaced = true
        await rename(path, `${path}.opened`)
        await writeFile(path, 'attackerReplacement123\n', { mode: 0o600 })
      },
    },
  )
  assert.equal(replaced, true)
  assert.equal(await readFile(amap.securityCodeFile, 'utf8'), 'securityCodeOriginal123')
  await writeFile(securityCodeFile, 'laterMutation123456\n', { mode: 0o600 })
  assert.equal(await readFile(amap.securityCodeFile, 'utf8'), 'securityCodeOriginal123')
  const stableDirectory = dirname(amap.securityCodeFile)
  await bridge.disposeAmapE2eConfiguration(amap)
  await assert.rejects(lstat(stableDirectory), { code: 'ENOENT' })
})

test('AMap credential ingestion rejects descriptor permission drift and cleans partial stable state', async () => {
  const bridge = await import('./run-acceptance-e2e.mjs')
  const root = await mkdtemp(join(tmpdir(), 'ym-amap-drift-'))
  temporaryPaths.add(root)
  const webKeyFile = join(root, 'web-key')
  const securityCodeFile = join(root, 'security-code')
  await writeFile(webKeyFile, 'publicWebKey123456\n', { mode: 0o600 })
  await writeFile(securityCodeFile, 'securityCode123456\n', { mode: 0o600 })
  let stableDirectory
  await assert.rejects(bridge.resolveAmapE2eConfiguration(
    { webKeyFile, securityCodeFile },
    {
      stableDirectoryCreated: (path) => { stableDirectory = path },
      afterCredentialOpen: async ({ label, handle }) => {
        if (label === 'AMap security code') await handle.chmod(0o644)
      },
    },
  ), /permissions|0600|permission/i)
  assert.equal(typeof stableDirectory, 'string')
  await assert.rejects(lstat(stableDirectory), { code: 'ENOENT' })
})

test('AMap stable credential copies are removed before failure or parent-signal propagation', async () => {
  const bridge = await import('./run-acceptance-e2e.mjs')
  const root = await mkdtemp(join(tmpdir(), 'ym-amap-cleanup-'))
  temporaryPaths.add(root)
  const webKeyFile = join(root, 'web-key')
  const securityCodeFile = join(root, 'security-code')
  await writeFile(webKeyFile, 'publicWebKey123456\n', { mode: 0o600 })
  await writeFile(securityCodeFile, 'securityCode123456\n', { mode: 0o600 })

  for (const outcome of ['failure', 'signal']) {
    const amap = await bridge.resolveAmapE2eConfiguration({ webKeyFile, securityCodeFile })
    const stableDirectory = dirname(amap.securityCodeFile)
    const signalSource = new EventEmitter()
    const propagated = []
    let stableCredentialsRemoved = false
    const processController = {
      pid: 42,
      exitCode: undefined,
      kill(_pid, signal) {
        assert.equal(stableCredentialsRemoved, true)
        propagated.push(signal)
      },
    }
    const resourceCleanup = async () => {
      await bridge.disposeAmapE2eConfiguration(amap)
      await assert.rejects(lstat(stableDirectory), { code: 'ENOENT' })
      stableCredentialsRemoved = true
    }
    if (outcome === 'failure') {
      await assert.rejects(bridge.runAcceptanceE2eAndPropagate({
        state: { candidateSha: 'a'.repeat(40) },
        environment: {},
        candidateChecker: async () => {},
        childRunner: async () => { throw new Error('child failed') },
        signalSource,
        processController,
        resourceCleanup,
      }), /child failed/)
      await assert.rejects(lstat(stableDirectory), { code: 'ENOENT' })
    } else {
      await bridge.runAcceptanceE2eAndPropagate({
        state: { candidateSha: 'a'.repeat(40) },
        environment: {},
        candidateChecker: async () => {},
        childRunner: async () => ({ code: null, signal: 'SIGTERM' }),
        signalSource,
        processController,
        resourceCleanup,
      })
      assert.deepEqual(propagated, ['SIGTERM'])
    }
  }
})

test('acceptance E2E bridge rejects non-canonical or non-loopback browser base URLs', async () => {
  const { resolveLoopbackBaseUrl } = await import('./run-acceptance-e2e.mjs')
  assert.equal(resolveLoopbackBaseUrl(undefined), 'http://127.0.0.1:5174')
  assert.equal(resolveLoopbackBaseUrl('http://127.0.0.1:43174'), 'http://127.0.0.1:43174')
  for (const candidate of [
    'https://127.0.0.1:43174',
    'http://example.com:43174',
    'http://user:password@127.0.0.1:43174',
    'http://127.0.0.1:43174/path',
    'http://127.0.0.1:43174?query=1',
    'http://127.0.0.1:43174#fragment',
    'http://127.0.0.1',
    'http://127.0.0.1:0',
    'http://127.0.0.1:65536',
  ]) assert.throws(() => resolveLoopbackBaseUrl(candidate), /loopback|base URL|port/i)
})

test('acceptance E2E entrypoint exposes help and binds owned current-HEAD runtime before spawn', async () => {
  const bridge = await import('./run-acceptance-e2e.mjs')
  assert.equal(typeof bridge.assertAcceptanceE2eCandidateIntegrity, 'function')
  assert.equal(typeof bridge.runBoundAcceptanceE2e, 'function')
  const state = { candidateSha: 'a'.repeat(40) }
  const events = []
  let guardRound = 0
  const candidateChecker = async (ownedState) => {
    guardRound += 1
    const round = guardRound === 1 ? 'pre' : 'post'
    await bridge.assertAcceptanceE2eCandidateIntegrity(ownedState, {
      repositoryRoot: '/owned/repository',
      cleanWorktree: async () => { events.push(`${round}:clean`) },
      readCandidateSha: async () => {
        events.push(`${round}:head`)
        return ownedState.candidateSha
      },
      runtimeIntegrity: async () => { events.push(`${round}:runtime`) },
    })
  }
  const result = await bridge.runBoundAcceptanceE2e({
    state,
    environment: { PATH: '/trusted/bin' },
    candidateChecker,
    childRunner: async () => {
      events.push('spawn')
      events.push('child-exit-9')
      return { code: 9, signal: null }
    },
  })
  events.push('propagate-exit')
  assert.deepEqual(result, { code: 9, signal: null })
  assert.deepEqual(events, [
    'pre:clean', 'pre:head', 'pre:runtime',
    'spawn', 'child-exit-9',
    'post:clean', 'post:head', 'post:runtime',
    'propagate-exit',
  ])
  await assert.rejects(bridge.assertAcceptanceE2eCandidateIntegrity(state, {
    repositoryRoot: '/owned/repository',
    cleanWorktree: async () => {},
    readCandidateSha: async () => 'b'.repeat(40),
    runtimeIntegrity: async () => { throw new Error('runtime check must not run after SHA drift') },
  }), /candidate|HEAD|SHA/i)
  let successfulChildGuardCalls = 0
  await assert.rejects(bridge.runBoundAcceptanceE2e({
    state,
    environment: { PATH: '/trusted/bin' },
    candidateChecker: async () => {
      successfulChildGuardCalls += 1
      if (successfulChildGuardCalls === 2) throw new Error('post-child candidate drift')
    },
    childRunner: async () => ({ code: 0, signal: null }),
  }), /post-child candidate drift/)
  assert.equal(successfulChildGuardCalls, 2)

  const script = new URL('./run-acceptance-e2e.mjs', import.meta.url)
  const source = await readFile(script, 'utf8')
  const help = source.indexOf("process.argv.includes('--help')")
  const stateLoad = source.indexOf('await readOwnedState(')
  const amapResolution = source.indexOf('const amap = await resolveAmapE2eConfiguration(')
  const unknownArgumentCheck = source.indexOf('if (args.length > 0)')
  const absoluteStateCheck = source.indexOf("if (!isAbsolute(stateFile))")
  const spawnIndex = source.indexOf("spawn('pnpm'")
  const boundRun = source.indexOf('await runAcceptanceE2eAndPropagate(')
  assert.ok(help >= 0 && help < stateLoad)
  assert.match(source, /console\.log\('Usage:.*--state.*--base-url/s)
  assert.ok(unknownArgumentCheck >= 0 && unknownArgumentCheck < amapResolution)
  assert.ok(absoluteStateCheck >= 0 && absoluteStateCheck < amapResolution)
  assert.match(source.slice(stateLoad, boundRun), /requireCurrentHead:\s*true/)
  assert.ok(stateLoad < boundRun)
  assert.ok(spawnIndex > boundRun)
  assert.match(source, /assertCleanWorktree/)
  assert.match(source, /currentCandidateSha/)
  assert.match(source, /assertRuntimeContextIntegrity/)
  assert.match(source, /\['--dir', 'frontend', 'test:e2e'\]/)
  assert.doesNotMatch(source.slice(spawnIndex), /E2E_ADMIN_PASSWORD/)
})

test('parent SIGINT, SIGTERM and SIGHUP wait for child and post-check before preserving signal semantics', async () => {
  const bridge = await import('./run-acceptance-e2e.mjs')
  assert.equal(typeof bridge.runFrontendE2e, 'function')
  assert.equal(typeof bridge.runAcceptanceE2eAndPropagate, 'function')

  for (const parentSignal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
    const events = []
    const signalSource = new EventEmitter()
    const child = new EventEmitter()
    let forwardedSignals = 0
    child.kill = (signal) => {
      forwardedSignals += 1
      events.push(`forward:${signal}`)
      queueMicrotask(() => {
        events.push(`child-settled:${signal}`)
        child.emit('exit', null, signal)
      })
      return true
    }
    let candidateChecks = 0
    const processController = {
      pid: 12345,
      exitCode: undefined,
      kill(pid, signal) {
        assert.equal(pid, this.pid)
        for (const candidate of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
          assert.equal(signalSource.listenerCount(candidate), 0)
        }
        events.push(`propagate:${signal}`)
      },
    }
    const execution = bridge.runAcceptanceE2eAndPropagate({
      state: { candidateSha: 'a'.repeat(40) },
      environment: { PATH: process.env.PATH },
      candidateChecker: async () => {
        candidateChecks += 1
        events.push(candidateChecks === 1 ? 'pre-check' : 'post-check')
      },
      signalSource,
      childRunner: (environment, signalCoordinator) => bridge.runFrontendE2e(environment, {
        signalCoordinator,
        spawnChild: () => {
          events.push('spawn')
          return child
        },
      }),
      processController,
    })
    await Promise.resolve()
    await Promise.resolve()
    assert.equal(signalSource.emit(parentSignal), true)
    assert.equal(signalSource.emit(parentSignal), true)
    await execution

    assert.equal(forwardedSignals, 1)
    assert.deepEqual(events, [
      'pre-check',
      'spawn',
      `forward:${parentSignal}`,
      `child-settled:${parentSignal}`,
      'post-check',
      `propagate:${parentSignal}`,
    ])
    for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
      assert.equal(signalSource.listenerCount(signal), 0)
    }
    assert.equal(child.listenerCount('exit'), 0)
    assert.equal(child.listenerCount('error'), 0)
  }
})

test('post-check failure outranks a parent signal and child-owned signal exits keep existing propagation', async () => {
  const bridge = await import('./run-acceptance-e2e.mjs')
  const signalSource = new EventEmitter()
  const child = new EventEmitter()
  child.kill = (signal) => {
    queueMicrotask(() => child.emit('exit', null, signal))
    return true
  }
  const propagatedSignals = []
  const processController = {
    pid: 12345,
    exitCode: undefined,
    kill(_pid, signal) { propagatedSignals.push(signal) },
  }
  let candidateChecks = 0
  const failedPostCheck = bridge.runAcceptanceE2eAndPropagate({
    state: { candidateSha: 'a'.repeat(40) },
    environment: { PATH: process.env.PATH },
    candidateChecker: async () => {
      candidateChecks += 1
      if (candidateChecks === 2) throw new Error('post-check candidate drift')
    },
    signalSource,
    childRunner: (environment, signalCoordinator) => bridge.runFrontendE2e(environment, {
      signalCoordinator,
      spawnChild: () => child,
    }),
    processController,
  })
  await Promise.resolve()
  await Promise.resolve()
  signalSource.emit('SIGTERM')
  await assert.rejects(failedPostCheck, /post-check candidate drift/)
  assert.deepEqual(propagatedSignals, [])
  assert.equal(signalSource.listenerCount('SIGTERM'), 0)

  candidateChecks = 0
  await bridge.runAcceptanceE2eAndPropagate({
    state: { candidateSha: 'a'.repeat(40) },
    environment: { PATH: process.env.PATH },
    candidateChecker: async () => { candidateChecks += 1 },
    childRunner: async () => ({ code: null, signal: 'SIGHUP', parentSignal: undefined }),
    processController,
  })
  assert.equal(candidateChecks, 2)
  assert.deepEqual(propagatedSignals, ['SIGHUP'])
})

test('acceptance E2E runbooks document the parent allowlist and two-sided drift rejection', async () => {
  for (const path of ['../../docs/隔离验收环境.md', '../../frontend/README.md']) {
    const documentation = await readFile(new URL(path, import.meta.url), 'utf8')
    assert.match(documentation, /显式白名单.*PATH.*HOME.*TMPDIR.*LANG.*LC_ALL.*TZ/s)
    assert.match(documentation, /CI=1/)
    assert.match(documentation, /NODE_OPTIONS.*PLAYWRIGHT_\*.*VITE_\*.*未知/s)
    assert.match(documentation, /执行前后.*工作树.*HEAD.*运行上下文.*漂移.*失败/s)
    assert.match(documentation, /SIGINT.*SIGTERM.*SIGHUP.*child.*结算.*post-check.*原信号/s)
    assert.match(documentation, /post-check.*失败.*优先.*信号/s)
  }
})

test('up, verify and down entrypoints expose help before Docker execution', async () => {
  for (const [script, runtimeMarker] of [
    ['acceptance-up.mjs', 'currentCandidateSha(repositoryRoot)'],
    ['acceptance-verify.mjs', 'readOwnedState(stateFile'],
    ['acceptance-down.mjs', "readOwnedState(argumentValue('--state')"],
  ]) {
    const source = await readFile(new URL(script, import.meta.url), 'utf8')
    assert.match(source, /process\.argv\.includes\('--help'\)/)
    assert.match(source, /Usage:/)
    assert.ok(source.indexOf("process.argv.includes('--help')") < source.indexOf(runtimeMarker),
      `${script} must handle help before reading runtime state`)
    const composePreflight = source.indexOf('await assertDockerComposeVersion()')
    assert.ok(composePreflight > source.indexOf("process.argv.includes('--help')")
      && composePreflight < source.indexOf(runtimeMarker),
    `${script} must verify Docker Compose >=2.24.4 before reading runtime state`)
  }
})

test('entrypoints consume the environment snapshot from owned state without rereading the env file', async () => {
  for (const script of ['acceptance-up.mjs', 'acceptance-verify.mjs', 'acceptance-down.mjs']) {
    const source = await readFile(new URL(script, import.meta.url), 'utf8')
    assert.doesNotMatch(source, /readEnvironmentFile/)
    assert.match(source, /validatedEnvironment/)
  }
})

test('down proves project resources absent before deleting runtime context, credentials or reporting success', async () => {
  const source = await readFile(new URL('./acceptance-down.mjs', import.meta.url), 'utf8')
  const composeDown = source.indexOf("await run('docker', composeArguments(state, ['down', '--volumes', '--remove-orphans'])")
  const resourceAbsence = source.indexOf('await assertProjectResourcesAbsent(state.projectName)')
  const contextCleanup = source.indexOf('await removeImmutableRuntimeContext')
  const credentialCleanup = source.indexOf('await removeOwnedEnvironment')
  const successOutput = source.indexOf("console.log('Acceptance stack and isolated volumes removed")
  assert.ok(composeDown >= 0 && composeDown < resourceAbsence)
  assert.ok(resourceAbsence < contextCleanup && contextCleanup < credentialCleanup)
  assert.ok(credentialCleanup < successOutput)
})

test('verify and down explicitly recheck the complete candidate runtime tree before use', async () => {
  for (const script of ['acceptance-verify.mjs', 'acceptance-down.mjs']) {
    const source = await readFile(new URL(script, import.meta.url), 'utf8')
    const stateLoad = source.indexOf('await readOwnedState(')
    const integrityCheck = source.indexOf('await assertRuntimeContextIntegrity(state)')
    const composeOrRuntimeUse = script === 'acceptance-verify.mjs'
      ? source.indexOf('await waitForJson(')
      : source.indexOf("await run('docker', composeArguments(state")
    assert.ok(stateLoad >= 0 && stateLoad < integrityCheck && integrityCheck < composeOrRuntimeUse)
  }
})

test('verification source checks health, Flyway success, empty baseline and browser-reachable presign', async () => {
  const source = await readFile(new URL('./acceptance-verify.mjs', import.meta.url), 'utf8')
  assert.match(source, /actuator\/health/)
  assert.match(source, /\/healthz/)
  assert.match(source, /flyway_schema_history/)
  assert.match(source, /success\s*=\s*false/)
  assert.match(source, /ADMIN_BOOTSTRAP/)
  assert.match(source, /access-url/)
  for (const bucket of [
    'youth-memory-avatar',
    'youth-memory-card-background',
    'youth-memory-memories',
    'youth-memory-site',
    'youth-memory-temp',
  ]) assert.match(source, new RegExp(bucket))
  assert.match(source, /validatePresignedAccess/)
  assert.match(source, /validateMediaFetchResults/)
  assert.match(source, /validateEmptyBusinessBaseline/)
  assert.match(source, /validateSyntheticMediaTransition/)
  assert.match(source, /messages\.length\s*!==\s*0/)
  for (const table of [
    'user_contacts',
    'food_map_profiles',
    'food_map_profile_tags',
    'media_assets',
    'invite_codes',
    'admin_audit_logs',
    'contact_view_logs',
    'member_activity_events',
  ]) assert.match(source, new RegExp(table))
  assert.match(source, /baselineBeforeSyntheticChecks/)
  assert.match(source, /afterSyntheticChecks/)
  assert.match(source, /syntheticMediaAssetsCreated/)
  assert.doesNotMatch(source, /syntheticMediaAssetsCreated:\s*1/)
  assert.match(source, /fetch\(accessUrl/)
  assert.doesNotMatch(source, /console\.(?:log|error)\([^\n]*(?:password|secret|token|accessUrl)/i)
})

test('up rejects dirty state and resource reuse before build', async () => {
  const source = await readFile(new URL('./acceptance-up.mjs', import.meta.url), 'utf8')
  const cleanIndex = source.indexOf('await assertCleanWorktree(repositoryRoot)')
  const cleanCalls = [...source.matchAll(/await assertCleanWorktree\(repositoryRoot\)/g)].map((match) => match.index)
  const environmentWriteIndex = source.indexOf('const runtime = await writeAcceptanceEnvironment')
  const initialStateLoadIndex = source.indexOf('await readOwnedState(runtime.stateFile')
  const initialEnvironmentLoadIndex = source.indexOf('mergeAcceptanceEnvironment(process.env, state.validatedEnvironment)')
  const absentIndex = source.indexOf('await assertProjectResourcesAbsent(runtime.projectName)')
  const buildIndex = source.indexOf("['build', 'backend', 'frontend']")
  const imagePreflightIndex = source.indexOf('await assertDockerfileBaseImagesMultiArch(')
  const upIndex = source.indexOf("'up', '-d', '--no-build'")
  assert.ok(cleanIndex >= 0 && cleanIndex < environmentWriteIndex)
  assert.ok(environmentWriteIndex < initialStateLoadIndex)
  assert.ok(initialStateLoadIndex < initialEnvironmentLoadIndex)
  assert.ok(initialEnvironmentLoadIndex < absentIndex && absentIndex < buildIndex)
  assert.equal(cleanCalls.length, 3)
  assert.ok(cleanCalls[1] > absentIndex && cleanCalls[1] < buildIndex)
  assert.match(source.slice(cleanCalls[1], buildIndex), /currentCandidateSha\(repositoryRoot\).*candidateSha/s)
  assert.match(source, /createImmutableRuntimeContext/)
  assert.match(source, /cleanupFailedAcceptanceStartup/)
  assert.match(source, /removeOwnedEnvironment/)
  assert.match(source, /environmentRemover:\s*removeOwnedEnvironment/)
  assert.match(source, /withFailureCleanup/)
  assert.doesNotMatch(source, /resolve\(repositoryRoot, 'docker-compose/)
  assert.equal([...source.matchAll(/await assertRuntimeContextIntegrity\(state\)/g)].length, 3)
  assert.ok(imagePreflightIndex > cleanCalls[1] && imagePreflightIndex < buildIndex)
  assert.ok(cleanCalls[2] > buildIndex && cleanCalls[2] < upIndex)
  const startup = source.slice(upIndex, source.indexOf('console.log(`Acceptance stack started'))
  const infraUp = startup.indexOf("'postgres', 'minio', 'mailpit',")
  const minioInitUp = startup.indexOf("'up', '-d', '--no-build', '--no-deps', 'minio-init'")
  const minioInitWait = startup.indexOf("composeArguments(state, ['wait', 'minio-init'])")
  const appUp = startup.indexOf("'backend', 'frontend',")
  assert.ok(infraUp >= 0 && infraUp < minioInitUp)
  assert.ok(minioInitUp < minioInitWait && minioInitWait < appUp)
  assert.match(startup, /'up', '-d', '--no-build', '--wait', '--wait-timeout', '180',\s*'postgres', 'minio', 'mailpit',\s*\]/s)
  assert.match(startup, /'up', '-d', '--no-build', '--wait', '--wait-timeout', '360',\s*'backend', 'frontend',\s*\]/s)
  for (const command of startup.matchAll(/composeArguments\(state, \[([\s\S]*?)\]\)/g)) {
    if (command[1].includes("'--wait'")) assert.doesNotMatch(command[1], /minio-init/)
  }
  const library = await readFile(new URL('./acceptance-lib.mjs', import.meta.url), 'utf8')
  assert.match(library, /volume/)
  assert.match(library, /container/)
})

test('recovery source stages one-shot MinIO initialization without reinitializing the target', async () => {
  const source = await readFile(new URL('./run-recovery-rehearsal.mjs', import.meta.url), 'utf8')
  const sourceStartup = source.slice(
    source.indexOf("phase = 'START_SOURCE'"),
    source.indexOf("phase = 'SEED_SOURCE'"),
  )
  const infraUp = sourceStartup.indexOf("'postgres', 'minio', 'mailpit',")
  const minioInitUp = sourceStartup.indexOf("'up', '-d', '--no-build', '--no-deps', 'minio-init'")
  const minioInitWait = sourceStartup.indexOf("composeArguments(source.state, ['wait', 'minio-init'])")
  const appUp = sourceStartup.indexOf("'backend', 'frontend',")
  assert.ok(infraUp >= 0 && infraUp < minioInitUp)
  assert.ok(minioInitUp < minioInitWait && minioInitWait < appUp)
  for (const command of sourceStartup.matchAll(/composeArguments\(source\.state, \[([\s\S]*?)\]\)/g)) {
    if (command[1].includes("'--wait'")) assert.doesNotMatch(command[1], /minio-init/)
  }

  const targetStartup = source.slice(
    source.indexOf("phase = 'START_TARGET_INFRA'"),
    source.indexOf("phase = 'RESTORE_POSTGRES'"),
  )
  assert.doesNotMatch(targetStartup, /minio-init/)
})

async function registryPreflightFixture() {
  const runtimeContext = trackTemporaryPath(join(
    tmpdir(),
    `ym-acceptance-registry-${process.pid}-${crypto.randomUUID()}`,
  ))
  await mkdir(join(runtimeContext, 'backend'), { recursive: true })
  await mkdir(join(runtimeContext, 'frontend'), { recursive: true })
  const rawManifest = Buffer.from(JSON.stringify({
    schemaVersion: 2,
    mediaType: 'application/vnd.oci.image.index.v1+json',
    manifests: [
      { digest: `sha256:${'3'.repeat(64)}`, platform: { os: 'linux', architecture: 'amd64' } },
      { digest: `sha256:${'4'.repeat(64)}`, platform: { os: 'linux', architecture: 'arm64', variant: 'v8' } },
    ],
  }))
  const digest = createHash('sha256').update(rawManifest).digest('hex')
  await writeFile(join(runtimeContext, 'backend', 'Dockerfile'), [
    `FROM maven:3.9@sha256:${digest} AS build`,
    `FROM eclipse-temurin:21@sha256:${digest}`,
    '',
  ].join('\n'))
  await writeFile(join(runtimeContext, 'frontend', 'Dockerfile'), [
    `FROM node:22@sha256:${digest} AS build`,
    `FROM nginx:1.27@sha256:${digest}`,
    '',
  ].join('\n'))
  return { runtimeContext, rawManifest }
}

async function temporaryRepository() {
  const root = trackTemporaryPath(join(tmpdir(), `ym-acceptance-contract-${process.pid}-${crypto.randomUUID()}`))
  await mkdir(root, { recursive: true })
  await execFileAsync('git', ['init', '--quiet', '--object-format=sha1'], { cwd: root })
  await mkdir(join(root, '.artifacts', 'acceptance'), { recursive: true })
  await writeFile(join(root, 'docker-compose.yml'), 'services: {}\n')
  await chmod(root, 0o700)
  return realpath(root)
}

async function temporaryGitRepository(objectFormat = 'sha1') {
  const root = trackTemporaryPath(join(tmpdir(), `ym-acceptance-git-${process.pid}-${crypto.randomUUID()}`))
  await mkdir(root, { recursive: true })
  await execFileAsync('git', ['init', '--quiet', `--object-format=${objectFormat}`], { cwd: root })
  await writeFile(join(root, 'candidate.txt'), 'committed-candidate\n')
  await writeFile(join(root, 'docker-compose.yml'), 'services: {}\n')
  await mkdir(join(root, 'deploy', 'minio'), { recursive: true })
  await writeFile(join(root, 'deploy', 'minio', 'init-acceptance-buckets.sh'), '# candidate init\n')
  await execFileAsync('git', ['add', '.'], { cwd: root })
  await execFileAsync('git', [
    '-c', 'user.name=Acceptance Test',
    '-c', 'user.email=acceptance@example.invalid',
    'commit', '--quiet', '-m', 'candidate',
  ], { cwd: root })
  return realpath(root)
}

function serviceBlock(compose, serviceName) {
  const match = compose.match(new RegExp(`^  ${serviceName}:\\n([\\s\\S]*?)(?=^  [a-zA-Z0-9_-]+:\\n|^volumes:\\n)`, 'm'))
  assert.ok(match, `missing Compose service block: ${serviceName}`)
  return match[0]
}

function composeEnvironmentValue(service, key) {
  const match = service.match(new RegExp(`^      ${key}: (?:"([^"]*)"|(\\S+))$`, 'm'))
  assert.ok(match, `missing Compose environment key: ${key}`)
  return match[1] ?? match[2]
}

function trackTemporaryPath(path) {
  temporaryPaths.add(path)
  return path
}

function completePorts(start) {
  return {
    postgres: start + 1,
    minio: start + 2,
    minioConsole: start + 3,
    mailpitSmtp: start + 4,
    mailpitHttp: start + 5,
    backend: start + 6,
    frontend: start + 7,
  }
}

function completeEnvironmentPorts(ports) {
  return {
    ACCEPTANCE_POSTGRES_PORT: String(ports.postgres),
    ACCEPTANCE_MINIO_PORT: String(ports.minio),
    ACCEPTANCE_MINIO_CONSOLE_PORT: String(ports.minioConsole),
    ACCEPTANCE_MAILPIT_SMTP_PORT: String(ports.mailpitSmtp),
    ACCEPTANCE_MAILPIT_HTTP_PORT: String(ports.mailpitHttp),
    ACCEPTANCE_BACKEND_PORT: String(ports.backend),
    ACCEPTANCE_FRONTEND_PORT: String(ports.frontend),
  }
}

function p0Counts() {
  return {
    totalUsers: 1,
    activeAdmins: 1,
    nonAdminUsers: 0,
    userContacts: 0,
    cityCatalog: 36,
    foodMapProfiles: 0,
    foodMapProfileTags: 0,
    mediaAssets: 0,
    inviteCodes: 0,
    adminAuditLogs: 0,
    contactViewLogs: 0,
    memberActivityEvents: 0,
  }
}
