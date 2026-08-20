import { execFile } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { chmod, lstat, mkdir, readFile, readdir, realpath, rm, unlink, writeFile } from 'node:fs/promises'
import net from 'node:net'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)

export const ACCEPTANCE_PROJECT_PATTERN = /^ym-acceptance-[0-9a-f]{12}-[0-9a-f]{6,}$/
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
export const ACCEPTANCE_ENVIRONMENT_KEYS = Object.freeze([
  'COMPOSE_PROJECT_NAME',
  'ACCEPTANCE_POSTGRES_PORT',
  'ACCEPTANCE_MINIO_PORT',
  'ACCEPTANCE_MINIO_CONSOLE_PORT',
  'ACCEPTANCE_MAILPIT_SMTP_PORT',
  'ACCEPTANCE_MAILPIT_HTTP_PORT',
  'ACCEPTANCE_BACKEND_PORT',
  'ACCEPTANCE_FRONTEND_PORT',
  'POSTGRES_DB',
  'POSTGRES_USER',
  'POSTGRES_PASSWORD',
  'MINIO_ACCESS_KEY',
  'MINIO_SECRET_KEY',
  'MEDIA_CARD_BACKGROUND_BUCKET',
  'MEDIA_CARD_BACKGROUND_MAX_BYTES',
  'MEDIA_CARD_BACKGROUND_MAX_PIXELS',
  'JWT_SECRET',
  'INVITE_CODE_PEPPER',
  'CONTACT_ENCRYPTION_CURRENT_KEY_ID',
  'CONTACT_ENCRYPTION_KEYS_V1',
  'ADMIN_BOOTSTRAP_EMAIL',
  'ADMIN_BOOTSTRAP_PASSWORD',
  'E2E_BASE_URL',
  'E2E_API_BASE_URL',
  'E2E_MAILPIT_URL',
  'E2E_ADMIN_EMAIL',
  'E2E_ADMIN_PASSWORD',
  'VITE_API_BASE_URL',
  'AMAP_ENABLED',
  'APP_REVISION',
  'APP_SOURCE_STATE',
  'ACCEPTANCE_RUNTIME_CONTEXT',
  'ACCEPTANCE_RESTART_POLICY',
  'SPRING_PROFILES_ACTIVE',
  'MINIO_PUBLIC_ENDPOINT',
  'MINIO_REGION',
  'JWT_EXPIRE_SECONDS',
  'ADMIN_BOOTSTRAP_ENABLED',
  'SPRING_MAIL_HOST',
  'SPRING_MAIL_PORT',
  'SPRING_MAIL_USERNAME',
  'SPRING_MAIL_PASSWORD',
  'SPRING_MAIL_PROPERTIES_MAIL_SMTP_AUTH',
  'SPRING_MAIL_PROPERTIES_MAIL_SMTP_STARTTLS_ENABLE',
  'APP_ADMISSION_EMAIL_FROM',
])
const GIT_OBJECT_FORMATS = Object.freeze({ sha1: 40, sha256: 64 })
const STATE_SCHEMA_VERSION = 5
const MINIMUM_DOCKER_COMPOSE_VERSION = [2, 24, 4]
const REGISTRY_PREFLIGHT_MAX_ATTEMPTS = 3
export const REGISTRY_PREFLIGHT_RETRY_DELAYS_MS = Object.freeze([250, 500])
const RETRYABLE_REGISTRY_NETWORK_CODES = new Set([
  'ECONNABORTED', 'ECONNREFUSED', 'ECONNRESET', 'EAI_AGAIN', 'EHOSTUNREACH', 'ENETUNREACH', 'ETIMEDOUT',
])
const PORT_NAMES = ['postgres', 'minio', 'minioConsole', 'mailpitSmtp', 'mailpitHttp', 'backend', 'frontend']
const ENVIRONMENT_PORT_NAMES = {
  postgres: 'ACCEPTANCE_POSTGRES_PORT',
  minio: 'ACCEPTANCE_MINIO_PORT',
  minioConsole: 'ACCEPTANCE_MINIO_CONSOLE_PORT',
  mailpitSmtp: 'ACCEPTANCE_MAILPIT_SMTP_PORT',
  mailpitHttp: 'ACCEPTANCE_MAILPIT_HTTP_PORT',
  backend: 'ACCEPTANCE_BACKEND_PORT',
  frontend: 'ACCEPTANCE_FRONTEND_PORT',
}

export async function currentCandidateSha(repositoryRoot) {
  const objectFormat = await gitObjectFormat(repositoryRoot)
  const { stdout } = await execFileAsync('git', ['rev-parse', 'HEAD'], {
    cwd: repositoryRoot,
    encoding: 'utf8',
  })
  const sha = stdout.trim().toLowerCase()
  assertGitObjectId(sha, objectFormat, 'Unable to resolve a full candidate SHA')
  return sha
}

export async function gitObjectFormat(repositoryRoot, { commandRunner = execFileAsync } = {}) {
  const { stdout } = await commandRunner('git', ['rev-parse', '--show-object-format'], {
    cwd: repositoryRoot,
    encoding: 'utf8',
  })
  const objectFormat = stdout.trim()
  if (!Object.hasOwn(GIT_OBJECT_FORMATS, objectFormat)) throw new Error('Unsupported Git object format')
  return objectFormat
}

export function assertCleanStatus(status) {
  if (status.trim().length > 0) {
    throw new Error('Acceptance candidates require a clean worktree, including no untracked files')
  }
}

export function assertDistinctPorts(ports) {
  const values = Object.values(ports)
  if (values.some((port) => !Number.isInteger(port) || port < 1 || port > 65_535)
      || new Set(values).size !== values.length) {
    throw new Error('Acceptance ports must be distinct valid TCP ports')
  }
}

export function assertMinimumDockerComposeVersion(versionOutput) {
  const version = String(versionOutput ?? '').trim()
  const match = version.match(/^v?(\d+)\.(\d+)\.(\d+)(?:[-+][0-9A-Za-z.-]+)?$/)
  if (!match) throw new Error('Unable to verify Docker Compose version; 2.24.4 or newer is required')
  const actual = match.slice(1).map(Number)
  for (let index = 0; index < MINIMUM_DOCKER_COMPOSE_VERSION.length; index += 1) {
    if (actual[index] > MINIMUM_DOCKER_COMPOSE_VERSION[index]) return
    if (actual[index] < MINIMUM_DOCKER_COMPOSE_VERSION[index]) {
      throw new Error('Docker Compose 2.24.4 or newer is required')
    }
  }
}

export async function assertDockerComposeVersion({ commandRunner = execFileAsync } = {}) {
  const { stdout } = await commandRunner('docker', ['compose', 'version', '--short'], {
    encoding: 'utf8',
  })
  assertMinimumDockerComposeVersion(stdout)
}

export function validateMultiArchitectureImageIndex({ rawManifest, pinnedDigest }) {
  const raw = Buffer.isBuffer(rawManifest) ? rawManifest : Buffer.from(rawManifest ?? '')
  if (raw.length === 0) throw new Error('Registry image manifest is empty')
  if (!/^sha256:[0-9a-f]{64}$/.test(pinnedDigest ?? '')) {
    throw new Error('Dockerfile image digest is invalid')
  }
  const actualDigest = `sha256:${createHash('sha256').update(raw).digest('hex')}`
  if (actualDigest !== pinnedDigest) {
    throw new Error('Registry image index digest does not match the Dockerfile pin')
  }

  let index
  try {
    index = JSON.parse(raw.toString('utf8'))
  } catch {
    throw new Error('Registry image manifest is not valid JSON')
  }
  const indexMediaTypes = new Set([
    'application/vnd.oci.image.index.v1+json',
    'application/vnd.docker.distribution.manifest.list.v2+json',
  ])
  if (!indexMediaTypes.has(index?.mediaType) || !Array.isArray(index.manifests)) {
    throw new Error('Registry response is not a multi-architecture image index')
  }
  const platforms = index.manifests.map((manifest) => manifest?.platform ?? {})
  const hasAmd64 = platforms.some((platform) => platform.os === 'linux' && platform.architecture === 'amd64')
  const hasArm64V8 = platforms.some((platform) => platform.os === 'linux'
    && platform.architecture === 'arm64' && platform.variant === 'v8')
  if (!hasAmd64 || !hasArm64V8) {
    throw new Error('Image index must contain linux/amd64 and linux/arm64/v8 platforms')
  }
}

export async function assertDockerfileBaseImagesMultiArch({
  runtimeContext,
  commandRunner = execFileAsync,
  retryDelay = waitForRegistryPreflightRetry,
}) {
  const baseImages = []
  for (const relativeDockerfile of [join('backend', 'Dockerfile'), join('frontend', 'Dockerfile')]) {
    const source = await readFile(join(runtimeContext, relativeDockerfile), 'utf8')
    for (const line of source.split(/\r?\n/)) {
      const from = line.match(/^\s*FROM\s+([^\s]+)(?:\s+AS\s+[^\s]+)?\s*$/i)
      if (!from) continue
      const reference = from[1]
      const pinned = reference.match(/^([a-z0-9]+(?:[._-][a-z0-9]+)*:[A-Za-z0-9][A-Za-z0-9._-]*)@(sha256:[0-9a-f]{64})$/)
      if (!pinned) throw new Error(`Dockerfile base image is not a pinned Docker Official Image: ${relativeDockerfile}`)
      baseImages.push({ tag: pinned[1], pinnedDigest: pinned[2] })
    }
  }
  if (baseImages.length === 0) throw new Error('No Dockerfile base images were found for registry preflight')

  for (const image of baseImages) {
    const { stdout } = await inspectRegistryImageIndexWithRetry({ image, commandRunner, retryDelay })
    validateMultiArchitectureImageIndex({ rawManifest: stdout, pinnedDigest: image.pinnedDigest })
  }
}

async function inspectRegistryImageIndexWithRetry({ image, commandRunner, retryDelay }) {
  for (let attempt = 1; attempt <= REGISTRY_PREFLIGHT_MAX_ATTEMPTS; attempt += 1) {
    try {
      return await commandRunner(
        'docker',
        ['buildx', 'imagetools', 'inspect', '--raw', image.tag],
        { encoding: null, maxBuffer: 20 * 1024 * 1024 },
      )
    } catch (error) {
      if (attempt === REGISTRY_PREFLIGHT_MAX_ATTEMPTS || !isRetryableRegistryPreflightError(error)) throw error
      await retryDelay(attempt)
    }
  }
  throw new Error('Registry image preflight retry attempts were exhausted')
}

function isRetryableRegistryPreflightError(error) {
  const details = [error?.message, error?.stderr]
    .map((value) => Buffer.isBuffer(value) ? value.toString('utf8') : String(value ?? ''))
    .join('\n')
    .toLowerCase()
  if (/(?:cannot connect to (?:the )?docker daemon|docker daemon|docker context|docker:\s*['"]?buildx['"]?\s+is not a docker command|unknown command:\s*buildx|exec:\s*docker-buildx|buildx plugin|failed to find buildx|docker cli plugin)/.test(details)) {
    return false
  }
  if (!/(?:registry-1\.docker\.io|(?:auth|registry)\.docker\.io|docker\.io\/(?:v2|token)|docker hub|(?:oauth|anonymous|bearer) token)/.test(details)) {
    return false
  }
  const code = typeof error?.code === 'string' ? error.code.toUpperCase() : ''
  if (RETRYABLE_REGISTRY_NETWORK_CODES.has(code)) {
    return true
  }
  return /\b(?:unexpected\s+)?eof\b/.test(details)
    || /\b(?:connection reset|connection refused|network is unreachable|no route to host)\b/.test(details)
    || /\b(?:i\/o|tls handshake|client) timeout\b/.test(details)
    || /\btemporary failure(?: in name resolution)?\b/.test(details)
    || /\b(?:429|500|502|503|504)\b/.test(details)
}

function waitForRegistryPreflightRetry(attempt) {
  const delay = REGISTRY_PREFLIGHT_RETRY_DELAYS_MS[attempt - 1]
  return new Promise((resolveWait) => setTimeout(resolveWait, delay))
}

export function validateAcceptancePortBindings(ports, environment) {
  assertExactAcceptancePorts(ports)
  const actualPortKeys = Object.keys(environment ?? {}).filter((key) => /^ACCEPTANCE_.+_PORT$/.test(key)).sort()
  const expectedPortKeys = Object.values(ENVIRONMENT_PORT_NAMES).sort()
  if (JSON.stringify(actualPortKeys) !== JSON.stringify(expectedPortKeys)) {
    throw new Error('Acceptance environment port keys do not match the required schema')
  }
  for (const [stateName, environmentName] of Object.entries(ENVIRONMENT_PORT_NAMES)) {
    const value = environment[environmentName]
    if (!/^[1-9][0-9]{0,4}$/.test(value ?? '') || Number(value) !== ports[stateName]) {
      throw new Error(`Acceptance environment port binding is invalid for ${environmentName}`)
    }
  }
}

export async function assertCleanWorktree(repositoryRoot) {
  const { stdout } = await execFileAsync(
    'git',
    ['status', '--porcelain=v1', '--untracked-files=all'],
    { cwd: repositoryRoot, encoding: 'utf8' },
  )
  assertCleanStatus(stdout)
}

export async function expectedMigrationVersions(repositoryRoot) {
  const migrationDirectory = resolve(repositoryRoot, 'backend', 'src', 'main', 'resources', 'db', 'migration')
  const versions = (await readdir(migrationDirectory, { withFileTypes: true }))
    .filter((entry) => entry.isFile())
    .map((entry) => entry.name.match(/^V(.+?)__.+\.sql$/i)?.[1])
    .filter(Boolean)
    .map((version) => version.replaceAll('_', '.'))
  if (versions.length === 0) throw new Error('No versioned Flyway migrations were found')
  return [...new Set(versions)].sort(versionOrder)
}

export function assertExactMigrationVersions(expected, actual) {
  const normalizedExpected = [...new Set(expected)].sort(versionOrder)
  const normalizedActual = [...new Set(actual)].sort(versionOrder)
  if (JSON.stringify(normalizedExpected) !== JSON.stringify(normalizedActual)) {
    throw new Error('Flyway applied versions do not exactly match repository migrations')
  }
}

export function createAcceptanceState({
  repositoryRoot,
  runDirectory,
  projectName,
  candidateSha,
  objectFormat = inferredObjectFormat(candidateSha),
  envFile,
  runtimeContext,
  ports,
}) {
  const ownedRunDirectory = resolve(runDirectory)
  const ownedRuntimeContext = resolve(runtimeContext ?? join(ownedRunDirectory, 'runtime-context'))
  return {
    schemaVersion: STATE_SCHEMA_VERSION,
    owner: 'youth-memory-acceptance',
    repositoryRoot: resolve(repositoryRoot),
    runDirectory: ownedRunDirectory,
    projectName,
    candidateSha,
    objectFormat,
    envFile: resolve(envFile),
    runtimeContext: ownedRuntimeContext,
    composeFile: join(ownedRuntimeContext, 'docker-compose.yml'),
    ports: { ...ports },
    createdAt: new Date().toISOString(),
  }
}

export async function validateOwnedState(state, repositoryRoot, { currentHead, requireCurrentHead = false } = {}) {
  const root = await realpath(repositoryRoot)
  if (!state || state.schemaVersion !== STATE_SCHEMA_VERSION || state.owner !== 'youth-memory-acceptance') {
    throw new Error('Acceptance state ownership marker is invalid')
  }
  assertExactAcceptancePorts(state.ports)
  const repositoryObjectFormat = await gitObjectFormat(root)
  if (state.objectFormat !== repositoryObjectFormat) throw new Error('Acceptance Git object format does not match repository')
  if (resolve(state.repositoryRoot) !== root) throw new Error('Acceptance state ownership does not match repository')
  if (!ACCEPTANCE_PROJECT_PATTERN.test(state.projectName ?? '')) throw new Error('Unsafe acceptance project name')
  assertGitObjectId(state.candidateSha, repositoryObjectFormat, 'Invalid acceptance candidate SHA')
  if (requireCurrentHead) {
    const head = (currentHead ?? await currentCandidateSha(root)).toLowerCase()
    assertGitObjectId(head, repositoryObjectFormat, 'Invalid current candidate SHA')
    if (state.candidateSha !== head) throw new Error('Acceptance candidate SHA does not match current HEAD')
  }
  if (!state.projectName.startsWith(`ym-acceptance-${state.candidateSha.slice(0, 12)}-`)) {
    throw new Error('Acceptance project name does not belong to candidate SHA')
  }

  const artifactRoot = resolve(root, '.artifacts', 'acceptance')
  const runDirectory = resolve(state.runDirectory)
  if (dirname(runDirectory) !== artifactRoot) throw new Error('Acceptance run directory is outside artifact root')
  if (resolve(state.envFile) !== join(runDirectory, 'acceptance.env')) {
    throw new Error('Acceptance environment path is not run-owned')
  }
  const runtimeContext = resolve(state.runtimeContext)
  if (runtimeContext !== join(runDirectory, 'runtime-context')) {
    throw new Error('Acceptance runtime context path is not run-owned')
  }
  const expectedComposeFile = join(runtimeContext, 'docker-compose.yml')
  if (typeof state.composeFile !== 'string' || resolve(state.composeFile) !== expectedComposeFile
      || Object.hasOwn(state, 'composeFiles')) {
    throw new Error('Acceptance Compose path is not runtime-owned')
  }
  return state
}

export async function writeAcceptanceEnvironment({
  repositoryRoot,
  runDirectory,
  candidateSha,
  ports: providedPorts,
  recoveryApplicationConfiguration: inheritedApplicationConfiguration,
}) {
  const root = await realpath(repositoryRoot)
  const objectFormat = await gitObjectFormat(root)
  const sha = (candidateSha ?? await currentCandidateSha(root)).toLowerCase()
  assertGitObjectId(sha, objectFormat, 'A full lowercase candidate SHA is required')
  const ports = providedPorts ?? await allocatePorts(PORT_NAMES)
  assertExactAcceptancePorts(ports)
  const artifactRoot = resolve(root, '.artifacts', 'acceptance')
  const ownedRunDirectory = resolve(runDirectory)
  if (dirname(ownedRunDirectory) !== artifactRoot) {
    throw new Error('Acceptance run directory must stay under .artifacts/acceptance')
  }
  await assertNoSymlinkPath(resolve(root, '.artifacts'), root, { allowMissingLeaf: true })
  await mkdir(artifactRoot, { recursive: true, mode: 0o700 })
  await assertNoSymlinkPath(artifactRoot, root)
  try {
    const existing = await lstat(ownedRunDirectory)
    if (existing.isSymbolicLink()) throw new Error('Acceptance run directory symlink is forbidden')
    throw new Error('Acceptance run directory already exists')
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error
  }
  await mkdir(ownedRunDirectory, { mode: 0o700 })
  await assertNoSymlinkPath(ownedRunDirectory, artifactRoot)
  await chmod(ownedRunDirectory, 0o700)

  const runSuffix = randomHex(6)
  const projectName = `ym-acceptance-${sha.slice(0, 12)}-${runSuffix}`
  const adminEmail = 'acceptance-admin@example.invalid'
  const secrets = {
    postgresPassword: randomSecret(32),
    minioAccessKey: `ymacc${randomHex(16)}`,
    minioSecretKey: randomSecret(40),
    jwtSecret: randomSecret(48),
    invitePepper: randomSecret(40),
    contactKey: randomBytes(32).toString('base64'),
    adminPassword: randomSecret(36),
  }
  if (inheritedApplicationConfiguration !== undefined) {
    assertExactRecoveryApplicationConfiguration(inheritedApplicationConfiguration)
  }
  const applicationConfiguration = inheritedApplicationConfiguration ?? {
    JWT_SECRET: secrets.jwtSecret,
    INVITE_CODE_PEPPER: secrets.invitePepper,
    CONTACT_ENCRYPTION_CURRENT_KEY_ID: 'V1',
    CONTACT_ENCRYPTION_KEYS_V1: secrets.contactKey,
    ADMIN_BOOTSTRAP_EMAIL: adminEmail,
    ADMIN_BOOTSTRAP_PASSWORD: secrets.adminPassword,
    MEDIA_CARD_BACKGROUND_BUCKET: 'youth-memory-card-background',
    MEDIA_CARD_BACKGROUND_MAX_BYTES: '10485760',
    MEDIA_CARD_BACKGROUND_MAX_PIXELS: '20000000',
  }
  const values = {
    COMPOSE_PROJECT_NAME: projectName,
    ACCEPTANCE_POSTGRES_PORT: ports.postgres,
    ACCEPTANCE_MINIO_PORT: ports.minio,
    ACCEPTANCE_MINIO_CONSOLE_PORT: ports.minioConsole,
    ACCEPTANCE_MAILPIT_SMTP_PORT: ports.mailpitSmtp,
    ACCEPTANCE_MAILPIT_HTTP_PORT: ports.mailpitHttp,
    ACCEPTANCE_BACKEND_PORT: ports.backend,
    ACCEPTANCE_FRONTEND_PORT: ports.frontend,
    POSTGRES_DB: `youth_memory_acc_${sha.slice(0, 8)}_${runSuffix}`,
    POSTGRES_USER: 'ym_acceptance',
    POSTGRES_PASSWORD: secrets.postgresPassword,
    MINIO_ACCESS_KEY: secrets.minioAccessKey,
    MINIO_SECRET_KEY: secrets.minioSecretKey,
    ...applicationConfiguration,
    E2E_BASE_URL: `http://127.0.0.1:${ports.frontend}`,
    E2E_API_BASE_URL: `http://127.0.0.1:${ports.frontend}/api/v1`,
    E2E_MAILPIT_URL: `http://127.0.0.1:${ports.mailpitHttp}`,
    E2E_ADMIN_EMAIL: applicationConfiguration.ADMIN_BOOTSTRAP_EMAIL,
    E2E_ADMIN_PASSWORD: applicationConfiguration.ADMIN_BOOTSTRAP_PASSWORD,
    VITE_API_BASE_URL: '/api/v1',
    AMAP_ENABLED: 'false',
    APP_REVISION: sha,
    APP_SOURCE_STATE: 'clean',
    ACCEPTANCE_RUNTIME_CONTEXT: join(ownedRunDirectory, 'runtime-context'),
    ACCEPTANCE_RESTART_POLICY: 'no',
    SPRING_PROFILES_ACTIVE: 'prod',
    MINIO_PUBLIC_ENDPOINT: `http://127.0.0.1:${ports.minio}`,
    MINIO_REGION: 'us-east-1',
    JWT_EXPIRE_SECONDS: '7200',
    ADMIN_BOOTSTRAP_ENABLED: 'true',
    SPRING_MAIL_HOST: 'mailpit',
    SPRING_MAIL_PORT: '1025',
    SPRING_MAIL_USERNAME: '',
    SPRING_MAIL_PASSWORD: '',
    SPRING_MAIL_PROPERTIES_MAIL_SMTP_AUTH: 'false',
    SPRING_MAIL_PROPERTIES_MAIL_SMTP_STARTTLS_ENABLE: 'false',
    APP_ADMISSION_EMAIL_FROM: 'acceptance@example.invalid',
  }
  const envFile = join(ownedRunDirectory, 'acceptance.env')
  const stateFile = join(ownedRunDirectory, 'state.json')
  assertExactAcceptanceEnvironment(values)
  await writePrivateFile(envFile, `${Object.entries(values).map(([key, value]) => `${key}=${value}`).join('\n')}\n`)
  const state = createAcceptanceState({
    repositoryRoot: root,
    runDirectory: ownedRunDirectory,
    projectName,
    candidateSha: sha,
    objectFormat,
    envFile,
    runtimeContext: values.ACCEPTANCE_RUNTIME_CONTEXT,
    ports,
  })
  await writePrivateFile(stateFile, `${JSON.stringify(state, null, 2)}\n`)
  return {
    projectName,
    candidateSha: sha,
    runDirectory: ownedRunDirectory,
    envFile,
    stateFile,
    runtimeContext: state.runtimeContext,
    composeFile: state.composeFile,
    ports,
  }
}

/**
 * Selects the only application-level settings a recovery target is allowed to
 * inherit. Database and object-store credentials are deliberately excluded so
 * the target remains an independently owned acceptance run.
 */
export function recoveryApplicationConfiguration(sourceEnvironment) {
  const configuration = Object.fromEntries(
    RECOVERY_APPLICATION_KEYS.map((key) => [key, sourceEnvironment?.[key]]),
  )
  assertExactRecoveryApplicationConfiguration(configuration)
  return Object.freeze(configuration)
}

export async function readOwnedState(stateFile, repositoryRoot, options = {}) {
  const root = await realpath(repositoryRoot)
  const artifactRoot = resolve(root, '.artifacts', 'acceptance')
  const ownedStateFile = resolve(stateFile)
  const lexicalRunDirectory = dirname(ownedStateFile)
  if (dirname(lexicalRunDirectory) !== artifactRoot || ownedStateFile !== join(lexicalRunDirectory, 'state.json')) {
    throw new Error('Acceptance state file is outside artifact root')
  }
  await assertNoSymlinkPath(ownedStateFile, artifactRoot)
  const state = JSON.parse(await readFile(ownedStateFile, 'utf8'))
  await validateOwnedState(state, root, options)
  if (ownedStateFile !== join(state.runDirectory, 'state.json')) {
    throw new Error('Acceptance state file does not match owned run directory')
  }
  await assertNoSymlinkPath(state.runDirectory, artifactRoot)
  await assertNoSymlinkPath(state.envFile, state.runDirectory)
  const environment = await readEnvironmentFile(state.envFile)
  validateAcceptancePortBindings(state.ports, environment)
  if (environment.COMPOSE_PROJECT_NAME !== state.projectName) {
    throw new Error('Acceptance environment project binding is invalid')
  }
  if (environment.ACCEPTANCE_RUNTIME_CONTEXT !== state.runtimeContext) {
    throw new Error('Acceptance runtime context environment binding is invalid')
  }
  if (environment.APP_REVISION !== state.candidateSha) {
    throw new Error('Acceptance image revision does not match candidate SHA')
  }
  if (options.requireRuntimeContext !== false) {
    await assertCandidateRuntimeContext(state)
  }
  Object.defineProperty(state, 'validatedEnvironment', {
    value: Object.freeze({ ...environment }),
    enumerable: false,
    configurable: false,
    writable: false,
  })
  return state
}

export async function createImmutableRuntimeContext({
  repositoryRoot,
  runDirectory,
  runtimeDirectory,
  candidateSha,
}) {
  const { root, ownedRunDirectory, ownedRuntimeDirectory } = await validateRuntimeContextPaths(
    repositoryRoot,
    runDirectory,
    runtimeDirectory,
  )
  const objectFormat = await gitObjectFormat(root)
  assertGitObjectId(candidateSha, objectFormat, 'A full candidate SHA is required for runtime export')
  await rejectExistingPath(ownedRuntimeDirectory, 'Acceptance runtime context already exists')
  const archiveFile = join(ownedRunDirectory, 'candidate-source.tar')
  await rejectExistingPath(archiveFile, 'Acceptance candidate archive already exists')
  await mkdir(ownedRuntimeDirectory, { mode: 0o700 })
  try {
    await execFileAsync('git', [
      'archive', '--format=tar', `--output=${archiveFile}`, candidateSha,
    ], { cwd: root, encoding: 'utf8' })
    await execFileAsync('tar', [
      '-xf', archiveFile,
      '-C', ownedRuntimeDirectory,
      '--no-same-owner',
      '--no-same-permissions',
    ], { cwd: root, encoding: 'utf8' })
    await assertTreeHasNoSymlinks(ownedRuntimeDirectory)
    await assertRequiredRuntimeFiles(ownedRuntimeDirectory)
    await assertRuntimeContextIntegrity({
      repositoryRoot: root,
      runtimeContext: ownedRuntimeDirectory,
      candidateSha,
      objectFormat,
    })
    await unlink(archiveFile)
    return ownedRuntimeDirectory
  } catch (error) {
    const cleanupErrors = []
    try { await unlinkIfExists(archiveFile) } catch (cleanupError) { cleanupErrors.push(cleanupError) }
    try {
      await removeImmutableRuntimeContext({
        repositoryRoot: root,
        runDirectory: ownedRunDirectory,
        runtimeDirectory: ownedRuntimeDirectory,
      })
    } catch (cleanupError) {
      cleanupErrors.push(cleanupError)
    }
    if (cleanupErrors.length > 0) {
      throw new AggregateError([error, ...cleanupErrors], 'Acceptance build export and cleanup both failed')
    }
    throw error
  }
}

export async function removeImmutableRuntimeContext({ repositoryRoot, runDirectory, runtimeDirectory }) {
  const { ownedRuntimeDirectory } = await validateRuntimeContextPaths(repositoryRoot, runDirectory, runtimeDirectory)
  try {
    const stat = await lstat(ownedRuntimeDirectory)
    if (stat.isSymbolicLink()) throw new Error('Acceptance runtime context symlink is forbidden')
  } catch (error) {
    if (error?.code === 'ENOENT') return
    throw error
  }
  await rm(ownedRuntimeDirectory, { recursive: true })
}

export async function withFailureCleanup(operation, cleanup) {
  try {
    return await operation()
  } catch (operationError) {
    try {
      await cleanup()
    } catch (cleanupError) {
      throw new AggregateError([
        ...flattenErrors(operationError),
        ...flattenErrors(cleanupError),
      ], 'Acceptance operation and cleanup both failed')
    }
    throw operationError
  }
}

export async function cleanupFailedAcceptanceStartup({
  runtimeReady,
  state,
  environment,
  runtime,
  downRunner,
  resourceAbsenceChecker,
  runtimeRemover,
  environmentRemover,
}) {
  const cleanupErrors = []
  let composeDownSucceeded = false
  let resourcesProvenAbsent = false
  let runtimeRemoved = false
  const retryStateAvailable = Boolean(state && environment)

  if (!retryStateAvailable) {
    cleanupErrors.push(new Error('Acceptance startup cleanup is missing retry state'))
  } else {
    if (runtimeReady) {
      try {
        await downRunner(state, environment)
        composeDownSucceeded = true
      } catch (error) {
        cleanupErrors.push(...flattenErrors(error))
      }
    }
    try {
      await resourceAbsenceChecker(state.projectName)
      resourcesProvenAbsent = true
    } catch (error) {
      cleanupErrors.push(...flattenErrors(error))
    }
  }

  const runtimeCanBeRemoved = retryStateAvailable
    && resourcesProvenAbsent
    && (!runtimeReady || composeDownSucceeded)
  if (runtimeCanBeRemoved) {
    try {
      await runtimeRemover({
        repositoryRoot: runtime.repositoryRoot,
        runDirectory: runtime.runDirectory,
        runtimeDirectory: runtime.runtimeContext,
      })
      runtimeRemoved = true
    } catch (error) {
      cleanupErrors.push(...flattenErrors(error))
    }
  }

  if (runtimeCanBeRemoved && runtimeRemoved) {
    try {
      await environmentRemover(state, runtime.repositoryRoot)
    } catch (error) {
      cleanupErrors.push(...flattenErrors(error))
    }
  }

  if (cleanupErrors.length > 0) {
    throw new AggregateError(cleanupErrors, 'Acceptance startup cleanup failed')
  }
}

export async function assertRuntimeContextIntegrity(state) {
  const repositoryRoot = await realpath(state.repositoryRoot)
  const runtimeContext = resolve(state.runtimeContext)
  const artifactRoot = resolve(repositoryRoot, '.artifacts', 'acceptance')
  await assertNoSymlinkPath(runtimeContext, artifactRoot)
  const objectFormat = await gitObjectFormat(repositoryRoot)
  if (state.objectFormat !== objectFormat) throw new Error('Runtime Git object format does not match repository')
  assertGitObjectId(state.candidateSha, objectFormat, 'Invalid runtime candidate SHA')

  const { stdout: treeOutput } = await execFileAsync('git', [
    'ls-tree', '-rz', '-r', '-t', '--full-tree', state.candidateSha,
  ], { cwd: repositoryRoot, encoding: 'utf8', maxBuffer: 20 * 1024 * 1024 })
  const expected = new Map()
  for (const record of treeOutput.split('\0').filter(Boolean)) {
    const separator = record.indexOf('\t')
    const [mode, type, objectId] = record.slice(0, separator).split(' ')
    const path = record.slice(separator + 1)
    const supportedEntry = (type === 'tree' && mode === '040000')
      || (type === 'blob' && /^(100644|100755)$/.test(mode))
    if (separator < 0 || !supportedEntry
        || path.startsWith('/') || path.split('/').includes('..')) {
      throw new Error('Candidate Git tree contains an unsupported runtime entry')
    }
    expected.set(path, { type, mode, objectId })
  }

  const actual = new Map()
  await collectRuntimeEntries(runtimeContext, runtimeContext, objectFormat, actual)
  const expectedPaths = [...expected.keys()].sort()
  const actualPaths = [...actual.keys()].sort()
  if (JSON.stringify(actualPaths) !== JSON.stringify(expectedPaths)) {
    throw new Error('Runtime context integrity failed: extra or missing files')
  }
  for (const path of expectedPaths) {
    const expectedEntry = expected.get(path)
    const actualEntry = actual.get(path)
    if (expectedEntry.type !== actualEntry.type || expectedEntry.mode !== actualEntry.mode) {
      throw new Error(`Runtime context mode integrity failed: ${path}`)
    }
    if (expectedEntry.type === 'blob') {
      assertGitObjectId(expectedEntry.objectId, objectFormat, `Invalid candidate object id: ${path}`)
    }
    if (expectedEntry.type === 'blob' && expectedEntry.objectId !== actualEntry.objectId) {
      throw new Error(`Runtime context content integrity failed: ${path}`)
    }
  }
}

export async function removeOwnedEnvironment(state, repositoryRoot) {
  const root = await realpath(repositoryRoot)
  await validateOwnedState(state, root)
  const artifactRoot = resolve(root, '.artifacts', 'acceptance')
  await assertNoSymlinkPath(state.runDirectory, artifactRoot)
  await assertNoSymlinkPath(state.envFile, state.runDirectory)
  await unlink(state.envFile)
}

export async function assertProjectResourcesAbsent(projectName, { commandRunner = execFileAsync } = {}) {
  if (!ACCEPTANCE_PROJECT_PATTERN.test(projectName)) throw new Error('Unsafe acceptance project name')
  for (const [resource, command, args] of [
    ['container', 'docker', ['ps', '-a', '--filter', `label=com.docker.compose.project=${projectName}`, '--format', '{{.ID}}']],
    ['volume', 'docker', ['volume', 'ls', '--filter', `label=com.docker.compose.project=${projectName}`, '--format', '{{.Name}}']],
    ['network', 'docker', ['network', 'ls', '--filter', `label=com.docker.compose.project=${projectName}`, '--format', '{{.Name}}']],
  ]) {
    const { stdout } = await commandRunner(command, args, { encoding: 'utf8' })
    if (stdout.trim()) throw new Error(`Acceptance ${resource} resources already exist for this project`)
  }
}

export function composeArguments(state, args) {
  return [
    'compose',
    '--project-name', state.projectName,
    '-f', state.composeFile,
    '--profile', 'acceptance',
    ...args,
  ]
}

export async function readEnvironmentFile(envFile) {
  const lines = (await readFile(envFile, 'utf8')).split(/\r?\n/)
  if (lines.at(-1) === '') lines.pop()
  if (lines.length === 0 || lines.some((line) => line.length === 0)) {
    throw new Error('Acceptance environment schema contains an empty entry')
  }
  const environment = {}
  for (const line of lines) {
    const separator = line.indexOf('=')
    if (separator <= 0) throw new Error('Invalid acceptance environment entry')
    const key = line.slice(0, separator)
    if (!/^[A-Z][A-Z0-9_]*$/.test(key)) throw new Error('Invalid acceptance environment key')
    if (Object.hasOwn(environment, key)) throw new Error('Duplicate acceptance environment entry')
    environment[key] = line.slice(separator + 1)
  }
  assertExactAcceptanceEnvironment(environment)
  return environment
}

export function mergeAcceptanceEnvironment(processEnvironment, acceptanceEnvironment) {
  assertExactAcceptanceEnvironment(acceptanceEnvironment)
  return { ...processEnvironment, ...acceptanceEnvironment }
}

async function allocatePorts(names) {
  const ports = {}
  const used = new Set()
  for (const name of names) {
    let port
    do port = await availablePort()
    while (used.has(port))
    used.add(port)
    ports[name] = port
  }
  return ports
}

function availablePort() {
  return new Promise((resolvePort, reject) => {
    const server = net.createServer()
    server.unref()
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      server.close((error) => error ? reject(error) : resolvePort(address.port))
    })
  })
}

async function writePrivateFile(path, content) {
  await writeFile(path, content, { encoding: 'utf8', mode: 0o600, flag: 'wx' })
  await chmod(path, 0o600)
}

function randomHex(length) {
  return randomBytes(Math.ceil(length / 2)).toString('hex').slice(0, length)
}

function randomSecret(length) {
  return randomBytes(length).toString('base64url').slice(0, length)
}

function inferredObjectFormat(objectId) {
  if (typeof objectId === 'string') {
    for (const [objectFormat, length] of Object.entries(GIT_OBJECT_FORMATS)) {
      if (objectId.length === length) return objectFormat
    }
  }
  return undefined
}

function assertGitObjectId(objectId, objectFormat, message) {
  const length = GIT_OBJECT_FORMATS[objectFormat]
  if (!length || typeof objectId !== 'string'
      || objectId !== objectId.toLowerCase()
      || !new RegExp(`^[0-9a-f]{${length}}$`).test(objectId)) {
    throw new Error(message)
  }
}

function flattenErrors(error) {
  if (error instanceof AggregateError) return error.errors.flatMap(flattenErrors)
  return [error]
}

function assertExactAcceptancePorts(ports) {
  const keys = Object.keys(ports ?? {}).sort()
  if (JSON.stringify(keys) !== JSON.stringify([...PORT_NAMES].sort())) {
    throw new Error('Acceptance state port keys do not match the required schema')
  }
  assertDistinctPorts(ports)
}

function assertExactAcceptanceEnvironment(environment) {
  const actualKeys = Object.keys(environment ?? {}).sort()
  const expectedKeys = [...ACCEPTANCE_ENVIRONMENT_KEYS].sort()
  if (JSON.stringify(actualKeys) !== JSON.stringify(expectedKeys)) {
    throw new Error('Acceptance environment keys do not match the exact schema')
  }
  const fixedControls = {
    ACCEPTANCE_RESTART_POLICY: 'no',
    SPRING_PROFILES_ACTIVE: 'prod',
    MINIO_REGION: 'us-east-1',
    JWT_EXPIRE_SECONDS: '7200',
    ADMIN_BOOTSTRAP_ENABLED: 'true',
    APP_SOURCE_STATE: 'clean',
    SPRING_MAIL_HOST: 'mailpit',
    SPRING_MAIL_PORT: '1025',
    SPRING_MAIL_USERNAME: '',
    SPRING_MAIL_PASSWORD: '',
    SPRING_MAIL_PROPERTIES_MAIL_SMTP_AUTH: 'false',
    SPRING_MAIL_PROPERTIES_MAIL_SMTP_STARTTLS_ENABLE: 'false',
    APP_ADMISSION_EMAIL_FROM: 'acceptance@example.invalid',
  }
  const expectedMinioPublicEndpoint = `http://127.0.0.1:${environment.ACCEPTANCE_MINIO_PORT}`
  if (Object.entries(fixedControls).some(([key, value]) => environment[key] !== value)
      || environment.MINIO_PUBLIC_ENDPOINT !== expectedMinioPublicEndpoint
      || !validCardBackgroundBucket(environment.MEDIA_CARD_BACKGROUND_BUCKET)
      || !validPositiveIntegerText(environment.MEDIA_CARD_BACKGROUND_MAX_BYTES)
      || !validPositiveIntegerText(environment.MEDIA_CARD_BACKGROUND_MAX_PIXELS)
      || !/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(environment.APP_REVISION)) {
    throw new Error('Acceptance environment control values do not match the exact schema')
  }
}

function validCardBackgroundBucket(value) {
  return typeof value === 'string' && /^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(value)
    && !['youth-memory-avatar', 'youth-memory-memories', 'youth-memory-site', 'youth-memory-temp'].includes(value)
}

function validPositiveIntegerText(value) {
  return typeof value === 'string' && /^[1-9][0-9]*$/.test(value)
    && Number.isSafeInteger(Number(value))
}

function assertExactRecoveryApplicationConfiguration(configuration) {
  const actualKeys = Object.keys(configuration ?? {}).sort()
  const expectedKeys = [...RECOVERY_APPLICATION_KEYS].sort()
  if (JSON.stringify(actualKeys) !== JSON.stringify(expectedKeys)
      || RECOVERY_APPLICATION_KEYS.some((key) => typeof configuration[key] !== 'string'
        || configuration[key].length === 0 || /[\r\n]/.test(configuration[key]))
      || !validCardBackgroundBucket(configuration.MEDIA_CARD_BACKGROUND_BUCKET)
      || !validPositiveIntegerText(configuration.MEDIA_CARD_BACKGROUND_MAX_BYTES)
      || !validPositiveIntegerText(configuration.MEDIA_CARD_BACKGROUND_MAX_PIXELS)) {
    throw new Error('Recovery application configuration does not match the required schema')
  }
}

async function assertNoSymlinkPath(targetPath, ownedRoot, { allowMissingLeaf = false } = {}) {
  const root = resolve(ownedRoot)
  const target = resolve(targetPath)
  const pathFromRoot = relative(root, target)
  if (pathFromRoot === '..' || pathFromRoot.startsWith(`..${sep}`) || resolve(root, pathFromRoot) !== target) {
    throw new Error('Acceptance path escapes its owned realpath')
  }
  let current = root
  for (const component of pathFromRoot.split(sep).filter(Boolean)) {
    current = join(current, component)
    try {
      const stat = await lstat(current)
      if (stat.isSymbolicLink()) throw new Error('Acceptance path contains a forbidden symlink')
    } catch (error) {
      if (error?.code === 'ENOENT' && allowMissingLeaf) return
      throw error
    }
  }
  if (await realpath(target) !== target) throw new Error('Acceptance path realpath escapes ownership')
}

async function validateRuntimeContextPaths(repositoryRoot, runDirectory, runtimeDirectory) {
  const root = await realpath(repositoryRoot)
  const artifactRoot = resolve(root, '.artifacts', 'acceptance')
  const ownedRunDirectory = resolve(runDirectory)
  const ownedRuntimeDirectory = resolve(runtimeDirectory)
  if (dirname(ownedRunDirectory) !== artifactRoot
      || ownedRuntimeDirectory !== join(ownedRunDirectory, 'runtime-context')) {
    throw new Error('Acceptance runtime context is outside its owned run directory')
  }
  await assertNoSymlinkPath(ownedRunDirectory, artifactRoot)
  await assertNoSymlinkPath(ownedRuntimeDirectory, ownedRunDirectory, { allowMissingLeaf: true })
  return { root, ownedRunDirectory, ownedRuntimeDirectory }
}

async function rejectExistingPath(path, message) {
  try {
    await lstat(path)
    throw new Error(message)
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error
  }
}

async function assertTreeHasNoSymlinks(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (entry.isSymbolicLink()) throw new Error('Acceptance candidate archive contains a forbidden symlink')
    if (entry.isDirectory()) await assertTreeHasNoSymlinks(join(directory, entry.name))
  }
}

async function assertRequiredRuntimeFiles(runtimeDirectory) {
  for (const relativePath of [
    'docker-compose.yml',
    join('deploy', 'minio', 'init-acceptance-buckets.sh'),
  ]) {
    const path = join(runtimeDirectory, relativePath)
    const stat = await lstat(path)
    if (!stat.isFile() || stat.isSymbolicLink()) {
      throw new Error(`Acceptance runtime file is invalid: ${relativePath}`)
    }
  }
}

async function assertCandidateRuntimeContext(state) {
  const artifactRoot = resolve(state.repositoryRoot, '.artifacts', 'acceptance')
  await assertNoSymlinkPath(state.runtimeContext, artifactRoot)
  await assertTreeHasNoSymlinks(state.runtimeContext)
  await assertRequiredRuntimeFiles(state.runtimeContext)
  await assertNoSymlinkPath(state.composeFile, state.runtimeContext)
  await assertRuntimeContextIntegrity(state)
}

async function collectRuntimeEntries(root, directory, objectFormat, entries) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name)
    if (entry.isSymbolicLink()) throw new Error('Runtime context integrity failed: symlink found')
    if (entry.isDirectory()) {
      entries.set(relative(root, path).split(sep).join('/'), { type: 'tree', mode: '040000' })
      await collectRuntimeEntries(root, path, objectFormat, entries)
      continue
    }
    if (!entry.isFile()) throw new Error('Runtime context integrity failed: unsupported file type')
    const bytes = await readFile(path)
    const stat = await lstat(path)
    const mode = (stat.mode & 0o111) === 0 ? '100644' : '100755'
    const hash = createHash(objectFormat)
      .update(Buffer.from(`blob ${bytes.byteLength}\0`))
      .update(bytes)
      .digest('hex')
    entries.set(relative(root, path).split(sep).join('/'), { type: 'blob', mode, objectId: hash })
  }
}

async function unlinkIfExists(path) {
  try {
    await unlink(path)
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error
  }
}

function versionOrder(left, right) {
  return left.localeCompare(right, 'en', { numeric: true })
}
