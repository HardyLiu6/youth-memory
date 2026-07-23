#!/usr/bin/env node

import { spawn } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { constants as fsConstants } from 'node:fs'
import { chmod, lstat, mkdir, open, readFile, realpath, rename, unlink, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  buildDependencyScannerPlan,
  createDependencySecurityReport,
  createNotRunScan,
  evaluateDependencySecurity,
  missingDependencyCheckGithubAdvisories,
  normalizeContainerScan,
  normalizeDependencyCheckReport,
  normalizePnpmAuditReport,
} from './dependency-security-lib.mjs'

const MAX_SCANNER_OUTPUT_BYTES = 50 * 1024 * 1024
const MAX_SCANNER_REPORT_BYTES = 50 * 1024 * 1024
const FULL_SHA = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/u
const GITHUB_API_VERSION = '2022-11-28'
const GITHUB_ACCEPT = 'application/vnd.github+json'
const MAX_GHSA_ADVISORIES = 100
const GHSA_REQUEST_TIMEOUT_MS = 30_000
const GHSA_TOTAL_TIMEOUT_MS = 120_000
const MAX_GHSA_RESPONSE_BYTES = 5 * 1024 * 1024
const CANDIDATE_INPUTS = [
  { key: 'packageJson', relativePath: 'frontend/package.json' },
  { key: 'pnpmLock', relativePath: 'frontend/pnpm-lock.yaml' },
  { key: 'pnpmWorkspace', relativePath: 'frontend/pnpm-workspace.yaml' },
  { key: 'backendPom', relativePath: 'backend/pom.xml' },
  { key: 'riskRegister', relativePath: 'config/security/dependency-risk-register.json' },
  { key: 'dependencyCheckSuppressions', relativePath: 'config/security/dependency-check-suppressions.xml' },
]

function parseJson(value) {
  const parsed = JSON.parse(value)
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('scanner JSON root must be an object')
  }
  return parsed
}

function declaredPnpmVersion(packageJson) {
  const packageManager = packageJson?.packageManager
  const match = /^pnpm@(\d+\.\d+\.\d+)$/u.exec(packageManager ?? '')
  if (!match) throw new Error('frontend packageManager must declare an exact pnpm version')
  return match[1]
}

function sha256Text(value) {
  return createHash('sha256').update(value).digest('hex')
}

function sameFileIdentity(left, right) {
  return left.dev === right.dev && left.ino === right.ino && left.mode === right.mode
    && left.nlink === right.nlink && left.size === right.size
    && left.mtimeNs === right.mtimeNs && left.ctimeNs === right.ctimeNs
}

async function readStableCandidateFile(file, maximumBytes = MAX_SCANNER_REPORT_BYTES) {
  const pathInfo = await lstat(file, { bigint: true })
  if (!pathInfo.isFile() || pathInfo.isSymbolicLink() || pathInfo.nlink !== 1n
      || pathInfo.size > BigInt(maximumBytes)) {
    throw new Error('candidate input must be a bounded, single-link regular file')
  }
  if (await realpath(file) !== file) throw new Error('candidate input path must not contain symlinks')
  const handle = await open(file, fsConstants.O_RDONLY | (fsConstants.O_NOFOLLOW ?? 0))
  try {
    const before = await handle.stat({ bigint: true })
    if (!sameFileIdentity(pathInfo, before)) throw new Error('candidate input changed before it was read')
    const bytes = await handle.readFile()
    const after = await handle.stat({ bigint: true })
    if (!sameFileIdentity(before, after) || bytes.byteLength !== Number(after.size)) {
      throw new Error('candidate input changed while it was read')
    }
    return { bytes, identity: after }
  } finally {
    await handle.close()
  }
}

export async function readGitCandidateBlob({ repositoryRoot, candidateSha, relativePath }) {
  if (!FULL_SHA.test(candidateSha ?? '')) throw new Error('candidate SHA must be a full lowercase Git OID')
  const result = await runCommand('git', ['cat-file', 'blob', `${candidateSha}:${relativePath}`], {
    cwd: repositoryRoot,
    environmentKind: 'git',
    binary: true,
  })
  if (result.exitCode !== 0) throw new Error(`candidate Git blob is missing: ${relativePath}`)
  if (!Buffer.isBuffer(result.stdout)) throw new Error(`candidate Git blob is invalid: ${relativePath}`)
  return result.stdout
}

export async function readGitCandidateState({ repositoryRoot }) {
  const status = await git(repositoryRoot, ['status', '--porcelain=v1', '--untracked-files=all'])
  const candidateSha = (await git(repositoryRoot, ['rev-parse', 'HEAD'])).toLowerCase()
  return { candidateSha, clean: status.length === 0 }
}

async function assertCandidateState(candidateStateReader, repositoryRoot, candidateSha) {
  const state = await candidateStateReader({ repositoryRoot, candidateSha })
  if (state?.clean !== true || state?.candidateSha !== candidateSha) {
    throw new Error('candidate HEAD or clean state changed during dependency security scan')
  }
}

async function loadCandidateInputs({ repositoryRoot, candidateSha, candidateBlobReader }) {
  const inputs = new Map()
  for (const input of CANDIDATE_INPUTS) {
    if (input.key === 'dependencyCheckSuppressions'
        && !inputs.get('backendPom')?.bytes.toString('utf8').includes('dependency-check-suppressions.xml')) {
      continue
    }
    let candidateBytes
    try {
      candidateBytes = await candidateBlobReader({
        repositoryRoot, candidateSha, relativePath: input.relativePath,
      })
    } catch (error) {
      throw new Error(`candidate input blob could not be read: ${input.relativePath}`, { cause: error })
    }
    if (!Buffer.isBuffer(candidateBytes) || candidateBytes.byteLength > MAX_SCANNER_REPORT_BYTES) {
      throw new Error(`candidate input blob is invalid or too large: ${input.relativePath}`)
    }
    const file = path.join(repositoryRoot, ...input.relativePath.split('/'))
    const worktree = await readStableCandidateFile(file)
    if (!worktree.bytes.equals(candidateBytes)) {
      throw new Error(`worktree candidate input differs from Git blob: ${input.relativePath}`)
    }
    inputs.set(input.key, { ...input, bytes: Buffer.from(candidateBytes), identity: worktree.identity })
  }
  return inputs
}

async function assertCandidateInputsUnchanged(repositoryRoot, inputs) {
  for (const input of inputs.values()) {
    const file = path.join(repositoryRoot, ...input.relativePath.split('/'))
    const worktree = await readStableCandidateFile(file)
    if (!worktree.bytes.equals(input.bytes)) {
      throw new Error(`worktree candidate input differs from Git blob: ${input.relativePath}`)
    }
    if (!sameFileIdentity(worktree.identity, input.identity)) {
      throw new Error(`candidate input metadata changed during scan: ${input.relativePath}`)
    }
  }
}

function assertBoundedTimeout(value, maximum, label) {
  if (!Number.isInteger(value) || value < 1 || value > maximum) {
    throw new Error(`${label} must be an integer from 1 to ${maximum} milliseconds`)
  }
}

async function readBoundedResponseText(response, maximumBytes) {
  const declaredLength = response.headers?.get('content-length')
  if (declaredLength !== null && declaredLength !== undefined) {
    const length = Number(declaredLength)
    if (!Number.isInteger(length) || length < 0 || length > maximumBytes) {
      throw new Error('GitHub Advisory API content length is invalid or too large')
    }
  }
  const reader = response.body?.getReader?.()
  if (!reader) throw new Error('GitHub Advisory API response body is unavailable')
  const chunks = []
  let size = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      if (!(value instanceof Uint8Array)) throw new Error('GitHub Advisory API response chunk is malformed')
      size += value.byteLength
      if (size > maximumBytes) {
        await reader.cancel()
        throw new Error('GitHub Advisory API response is too large')
      }
      chunks.push(Buffer.from(value.buffer, value.byteOffset, value.byteLength))
    }
  } finally {
    reader.releaseLock()
  }
  return Buffer.concat(chunks, size).toString('utf8')
}

export async function readBoundedRegularFile(file, maximumBytes = MAX_SCANNER_REPORT_BYTES) {
  if (!Number.isInteger(maximumBytes) || maximumBytes < 1) {
    throw new Error('bounded evidence size must be a positive integer')
  }
  const pathInfo = await lstat(file)
  if (!pathInfo.isFile() || pathInfo.isSymbolicLink() || pathInfo.size > maximumBytes) {
    throw new Error('scanner evidence must be a regular non-symlink file no larger than 50 MiB')
  }
  const handle = await open(file, fsConstants.O_RDONLY | (fsConstants.O_NOFOLLOW ?? 0))
  try {
    const openedInfo = await handle.stat()
    if (!openedInfo.isFile() || openedInfo.dev !== pathInfo.dev || openedInfo.ino !== pathInfo.ino
        || openedInfo.size > maximumBytes) {
      throw new Error('scanner evidence changed or exceeded the 50 MiB size limit')
    }
    const value = await handle.readFile()
    if (value.byteLength > maximumBytes) throw new Error('scanner evidence exceeded the 50 MiB size limit')
    return value
  } finally {
    await handle.close()
  }
}

async function writePrivateJson(file, value) {
  await mkdir(path.dirname(file), { recursive: true })
  const temporary = `${file}.${process.pid}.${randomUUID()}.tmp`
  await writeFile(temporary, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600 })
  await rename(temporary, file)
}

async function writePrivateText(file, value) {
  await mkdir(path.dirname(file), { recursive: true })
  await writeFile(file, value, { mode: 0o600 })
  await chmod(file, 0o600)
}

function notRun(ecosystem, scope, scannerName, scannerVersion, reason) {
  return createNotRunScan({ ecosystem, scope, scannerName, scannerVersion, reason })
}

/**
 * Execute the three mandatory SCA channels and combine only whitelisted evidence.
 * Scanner process errors are deliberately converted to NOT_RUN, never an empty finding list.
 */
export async function runDependencySecurity({
  repositoryRoot,
  candidateSha,
  outputFile,
  pnpmCommand = 'pnpm',
  pnpmCommandArgs = [],
  containerReportFiles = [],
  maxDatabaseAgeHours = 24,
  now = () => new Date(),
  commandRunner = runCommand,
  fetchImpl = globalThis.fetch,
  githubToken = process.env.GITHUB_TOKEN ?? '',
  nvdApiKey = process.env.NVD_API_KEY ?? '',
  githubRequestTimeoutMs = GHSA_REQUEST_TIMEOUT_MS,
  githubTotalTimeoutMs = GHSA_TOTAL_TIMEOUT_MS,
  candidateBlobReader = readGitCandidateBlob,
  candidateStateReader = readGitCandidateState,
}) {
  if (!FULL_SHA.test(candidateSha ?? '')) throw new Error('candidate SHA must be a full lowercase Git OID')
  assertBoundedTimeout(githubRequestTimeoutMs, GHSA_REQUEST_TIMEOUT_MS, 'GHSA request timeout')
  assertBoundedTimeout(githubTotalTimeoutMs, GHSA_TOTAL_TIMEOUT_MS, 'GHSA total timeout')
  const root = await realpath(repositoryRoot)
  await assertCandidateState(candidateStateReader, root, candidateSha)
  const candidateInputs = await loadCandidateInputs({
    repositoryRoot: root, candidateSha, candidateBlobReader,
  })
  const packageJsonBytes = candidateInputs.get('packageJson').bytes
  const expectedPnpmVersion = declaredPnpmVersion(parseJson(packageJsonBytes.toString('utf8')))
  const rawDirectory = await createPrivateRawDirectory(outputFile)
  const plans = buildDependencyScannerPlan({
    repositoryRoot: root, rawDirectory, pnpmCommand, pnpmCommandArgs,
  })
  const scans = []
  const githubBudget = {
    startedAt: null,
    requestTimeoutMs: githubRequestTimeoutMs,
    totalTimeoutMs: githubTotalTimeoutMs,
    advisoryIds: new Set(),
  }

  let pnpmVersion = 'unknown'
  let pnpmVersionReason = 'pnpm scanner version was unavailable'
  const versionResult = await safeRun(commandRunner, pnpmCommand, [...pnpmCommandArgs, '--version'], {
    cwd: path.join(root, 'frontend'), environmentKind: 'pnpm',
  })
  const actualPnpmVersion = versionResult.stdout.trim()
  if (versionResult.exitCode === 0 && actualPnpmVersion === expectedPnpmVersion) {
    pnpmVersion = actualPnpmVersion
  } else if (/^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/u.test(actualPnpmVersion)) {
    pnpmVersion = actualPnpmVersion
    pnpmVersionReason = 'pnpm scanner version does not match the packageManager declaration'
  }

  for (const plan of plans.filter(({ id }) => id.startsWith('frontend-'))) {
    const scope = plan.id === 'frontend-production' ? 'production' : 'build'
    if (pnpmVersion !== expectedPnpmVersion) {
      scans.push(notRun('pnpm', scope, 'pnpm audit', pnpmVersion, pnpmVersionReason))
      continue
    }
    await assertCandidateInputsUnchanged(root, candidateInputs)
    const result = await safeRun(commandRunner, plan.command, plan.args, {
      cwd: plan.cwd, environmentKind: 'pnpm',
    })
    await assertCandidateInputsUnchanged(root, candidateInputs)
    try {
      if (![0, 1].includes(result.exitCode)) throw new Error('pnpm audit command exited abnormally')
      if (result.stdout.length === 0) throw new Error('empty scanner output')
      if (githubToken.length > 0 && result.stdout.includes(githubToken)) {
        throw new Error('pnpm audit output contains the in-memory GitHub token')
      }
      const parsed = parseJson(result.stdout)
      const completedAt = now().toISOString()
      const officialAdvisories = await fetchMissingPnpmGithubAdvisories(parsed, {
        fetchImpl, githubToken, now, budget: githubBudget,
      })
      const normalized = normalizePnpmAuditReport(parsed, {
        scope,
        scannerVersion: pnpmVersion,
        completedAt,
        officialAdvisories,
        rawEvidence: {
          sha256: sha256Text(result.stdout),
          generatedAt: completedAt,
          commandScope: plan.evidenceCommand,
        },
      })
      await writePrivateText(plan.output, result.stdout)
      scans.push(normalized)
    } catch {
      scans.push(notRun('pnpm', scope, 'pnpm audit', pnpmVersion,
        'pnpm audit execution or report parsing failed'))
    }
  }

  const backendPlan = plans.find(({ id }) => id === 'backend')
  const backendStartedAt = Date.now()
  await assertCandidateInputsUnchanged(root, candidateInputs)
  const backendResult = await safeRun(commandRunner, backendPlan.command, backendPlan.args, {
    cwd: backendPlan.cwd, environmentKind: 'maven',
  })
  await assertCandidateInputsUnchanged(root, candidateInputs)
  try {
    if (backendResult.exitCode !== 0) throw new Error('scanner command failed')
    const reportInfo = await lstat(backendPlan.output)
    if (!reportInfo.isFile() || reportInfo.isSymbolicLink() || reportInfo.mtimeMs < backendStartedAt - 2_000) {
      throw new Error('Dependency-Check report was not generated by this run')
    }
    const resolvedReport = await realpath(backendPlan.output)
    const relativeReport = path.relative(rawDirectory, resolvedReport)
    if (relativeReport.startsWith('..') || path.isAbsolute(relativeReport)) {
      throw new Error('Dependency-Check report escaped the raw evidence directory')
    }
    const rawReport = await readBoundedRegularFile(backendPlan.output)
    if (typeof nvdApiKey === 'string' && nvdApiKey.length > 0
        && rawReport.indexOf(Buffer.from(nvdApiKey)) !== -1) {
      await unlink(backendPlan.output)
      throw new Error('Dependency-Check raw evidence contained the NVD API key')
    }
    await chmod(backendPlan.output, 0o600)
    const completedAt = now().toISOString()
    const parsedReport = parseJson(rawReport.toString('utf8'))
    const officialAdvisories = await fetchGithubAdvisories(
      missingDependencyCheckGithubAdvisories(parsedReport),
      { fetchImpl, githubToken, now, budget: githubBudget },
    )
    scans.push(normalizeDependencyCheckReport(parsedReport, {
      officialAdvisories,
      rawEvidence: {
        sha256: createHash('sha256').update(rawReport).digest('hex'),
        generatedAt: completedAt,
        commandScope: backendPlan.evidenceCommand,
      },
    }))
  } catch {
    scans.push(notRun('maven', 'backend', 'OWASP Dependency-Check', 'unknown',
      'OWASP Dependency-Check execution or report parsing failed'))
  }

  for (const reportFile of containerReportFiles) {
    try {
      const rawContainerReport = await readBoundedRegularFile(reportFile)
      scans.push(normalizeContainerScan(parseJson(rawContainerReport.toString('utf8'))))
    } catch {
      scans.push(notRun('container', path.basename(reportFile), 'container scanner adapter', 'unknown',
        'container scanner report parsing failed'))
    }
  }

  let riskRegister
  try {
    riskRegister = parseJson(candidateInputs.get('riskRegister').bytes.toString('utf8'))
  } catch {
    riskRegister = { schemaVersion: 0, entries: [] }
  }
  const generatedAt = now().toISOString()
  const evaluation = evaluateDependencySecurity({
    scans,
    riskRegister,
    now: generatedAt,
    maxDatabaseAgeHours,
  })
  await assertCandidateInputsUnchanged(root, candidateInputs)
  await assertCandidateState(candidateStateReader, root, candidateSha)
  const report = createDependencySecurityReport({
    candidateSha,
    generatedAt,
    hashes: {
      packageJsonSha256: createHash('sha256').update(packageJsonBytes).digest('hex'),
      pnpmLockSha256: createHash('sha256').update(candidateInputs.get('pnpmLock').bytes).digest('hex'),
      pnpmWorkspaceSha256: createHash('sha256').update(candidateInputs.get('pnpmWorkspace').bytes).digest('hex'),
      backendPomSha256: createHash('sha256').update(candidateInputs.get('backendPom').bytes).digest('hex'),
      riskRegisterSha256: createHash('sha256').update(candidateInputs.get('riskRegister').bytes).digest('hex'),
      ...(candidateInputs.has('dependencyCheckSuppressions') ? {
        dependencyCheckSuppressionsSha256: createHash('sha256')
          .update(candidateInputs.get('dependencyCheckSuppressions').bytes).digest('hex'),
      } : {}),
    },
    scans,
    evaluation,
  })
  await writePrivateJson(outputFile, report)
  return report
}

async function createPrivateRawDirectory(outputFile) {
  const outputDirectory = path.dirname(outputFile)
  await mkdir(outputDirectory, { recursive: true, mode: 0o700 })
  const outputInfo = await lstat(outputDirectory)
  if (!outputInfo.isDirectory() || outputInfo.isSymbolicLink()
      || (typeof process.getuid === 'function' && outputInfo.uid !== process.getuid())) {
    throw new Error('dependency evidence output directory is not a safe owned directory')
  }
  const rawDirectory = path.join(outputDirectory, `raw-${Date.now()}-${randomUUID()}`)
  await mkdir(rawDirectory, { recursive: false, mode: 0o700 })
  await chmod(rawDirectory, 0o700)
  const rawInfo = await lstat(rawDirectory)
  if (!rawInfo.isDirectory() || rawInfo.isSymbolicLink() || (rawInfo.mode & 0o777) !== 0o700
      || (typeof process.getuid === 'function' && rawInfo.uid !== process.getuid())
      || await realpath(rawDirectory) !== rawDirectory) {
    throw new Error('raw evidence directory is not private, owned and symlink-free')
  }
  return rawDirectory
}

function canonicalGhsa(value) {
  const match = String(value ?? '').trim().match(/^GHSA-([A-Za-z0-9]{4})-([A-Za-z0-9]{4})-([A-Za-z0-9]{4})$/u)
  return match ? `GHSA-${match[1].toLowerCase()}-${match[2].toLowerCase()}-${match[3].toLowerCase()}` : null
}

function missingGithubAdvisories(report) {
  const ids = []
  for (const [fallbackId, advisory] of Object.entries(report?.advisories ?? {})) {
    const embedded = Number.isFinite(advisory?.cvss?.score)
      && typeof advisory?.cvss?.vectorString === 'string' && advisory.cvss.vectorString.trim().length > 0
    if (embedded) continue
    const id = canonicalGhsa(advisory?.github_advisory_id ?? advisory?.id ?? fallbackId)
    if (!id) throw new Error('pnpm advisory lacks a canonical GHSA id')
    ids.push(id)
  }
  return [...new Set(ids)]
}

async function fetchMissingPnpmGithubAdvisories(report, options) {
  const ids = missingGithubAdvisories(report)
  return fetchGithubAdvisories(ids, options)
}

async function fetchGithubAdvisories(ids, { fetchImpl, githubToken, now, budget }) {
  if (ids.length === 0) return undefined
  const combinedAdvisories = new Set([...budget.advisoryIds, ...ids])
  if (combinedAdvisories.size > MAX_GHSA_ADVISORIES) {
    throw new Error('too many GHSA advisories to enrich safely')
  }
  budget.advisoryIds = combinedAdvisories
  if (typeof fetchImpl !== 'function' || typeof githubToken !== 'string') {
    throw new Error('fetch and an optional string GITHUB_TOKEN are required for official GHSA evidence')
  }
  if (budget.startedAt === null) budget.startedAt = Date.now()
  const evidence = []
  for (const id of ids) {
    const remainingMilliseconds = budget.totalTimeoutMs - (Date.now() - budget.startedAt)
    if (remainingMilliseconds <= 0) throw new Error('GitHub Advisory API total timeout was exceeded')
    const apiUrl = `https://api.github.com/advisories/${id}`
    const queryDescriptor = `GET\n${apiUrl}\nAccept:${GITHUB_ACCEPT}\nX-GitHub-Api-Version:${GITHUB_API_VERSION}\n`
    const headers = {
      Accept: GITHUB_ACCEPT,
      'X-GitHub-Api-Version': GITHUB_API_VERSION,
      'User-Agent': 'youth-memory-dependency-security-gate',
    }
    if (githubToken.length > 0) headers.Authorization = `Bearer ${githubToken}`
    const response = await fetchImpl(apiUrl, {
      method: 'GET',
      redirect: 'error',
      headers,
      signal: AbortSignal.timeout(Math.max(1, Math.min(budget.requestTimeoutMs, remainingMilliseconds))),
    })
    if (response?.status !== 200 || response?.url !== apiUrl
        || !String(response.headers?.get('content-type') ?? '').toLowerCase().startsWith('application/json')) {
      throw new Error('GitHub Advisory API returned a non-official or unusable response')
    }
    const remaining = Number(response.headers.get('x-ratelimit-remaining'))
    const limit = Number(response.headers.get('x-ratelimit-limit'))
    const resetSeconds = Number(response.headers.get('x-ratelimit-reset'))
    if (!Number.isInteger(remaining) || remaining < 1 || !Number.isInteger(limit) || limit < remaining
        || !Number.isInteger(resetSeconds) || resetSeconds < 1) {
      throw new Error('GitHub Advisory API rate limit is missing or exhausted')
    }
    const raw = await readBoundedResponseText(response, MAX_GHSA_RESPONSE_BYTES)
    if (Date.now() - budget.startedAt > budget.totalTimeoutMs) {
      throw new Error('GitHub Advisory API total timeout was exceeded')
    }
    const advisory = parseJson(raw)
    if (canonicalGhsa(advisory.ghsa_id) !== id
        || advisory.html_url !== `https://github.com/advisories/${id}`) {
      throw new Error('GitHub Advisory API advisory identity is mismatched')
    }
    const cvssCandidates = [
      advisory.cvss,
      advisory.cvss_severities?.cvss_v3,
      advisory.cvss_severities?.cvss_v4,
    ].filter((candidate) => Number.isFinite(candidate?.score)
      && candidate.score >= 0 && candidate.score <= 10
      && typeof candidate.vector_string === 'string' && candidate.vector_string.trim().length > 0)
      .sort((left, right) => right.score - left.score)
    const strongestCvss = cvssCandidates[0]
    if (!strongestCvss) {
      throw new Error('GitHub Advisory API CVSS evidence is incomplete')
    }
    evidence.push({
      id,
      url: advisory.html_url,
      cvssScore: strongestCvss.score,
      cvssVector: strongestCvss.vector_string,
      apiFetchedAt: now().toISOString(),
      querySha256: sha256Text(queryDescriptor),
      responseSha256: sha256Text(raw),
      rateLimit: {
        remaining,
        limit,
        resetAt: new Date(resetSeconds * 1_000).toISOString(),
      },
    })
  }
  return evidence
}

async function safeRun(commandRunner, command, args, options) {
  try {
    const result = await commandRunner(command, args, options)
    return {
      exitCode: Number.isInteger(result?.exitCode) ? result.exitCode : null,
      stdout: typeof result?.stdout === 'string' ? result.stdout : '',
    }
  } catch {
    return { exitCode: null, stdout: '' }
  }
}

export function runCommand(command, args, options) {
  return new Promise((resolveRun) => {
    const child = spawn(command, args, {
      cwd: options.cwd,
      env: scannerEnvironment(process.env, options.environmentKind),
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    const stdout = []
    let size = 0
    let exceeded = false
    let settled = false
    const finish = (result) => {
      if (settled) return
      settled = true
      clearTimeout(timeout)
      resolveRun(result)
    }
    const timeout = setTimeout(() => {
      child.kill('SIGKILL')
      finish({ exitCode: null, stdout: options.binary ? Buffer.alloc(0) : '' })
    }, options.timeoutMs ?? (command === 'mvn' ? 15 * 60_000 : 2 * 60_000))
    child.stdout.on('data', (chunk) => {
      size += chunk.length
      if (size > MAX_SCANNER_OUTPUT_BYTES) {
        exceeded = true
        child.kill('SIGKILL')
        finish({ exitCode: null, stdout: options.binary ? Buffer.alloc(0) : '' })
      } else {
        stdout.push(chunk)
      }
    })
    child.stderr.resume()
    child.once('error', () => finish({
      exitCode: null, stdout: options.binary ? Buffer.alloc(0) : '',
    }))
    child.once('close', (code) => {
      const output = Buffer.concat(stdout)
      finish({
        exitCode: exceeded ? null : code,
        stdout: exceeded ? (options.binary ? Buffer.alloc(0) : '')
          : options.binary ? output : output.toString('utf8'),
      })
    })
  })
}

function credentialFreeHttpUrl(value) {
  if (typeof value !== 'string' || value.length === 0) return null
  try {
    const parsed = new URL(value)
    if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password) return null
    return value
  } catch {
    return null
  }
}

function scannerEnvironment(source, environmentKind = 'generic') {
  const plainNames = new Set([
    'PATH', 'HOME', 'TMPDIR', 'TMP', 'TEMP', 'LANG', 'LANGUAGE', 'LC_ALL', 'LC_CTYPE', 'TZ',
    'SYSTEMROOT', 'COMSPEC', 'PATHEXT',
    'JAVA_HOME', 'MAVEN_HOME', 'M2_HOME', 'MAVEN_USER_HOME',
    'PNPM_HOME', 'COREPACK_HOME', 'XDG_CACHE_HOME', 'XDG_CONFIG_HOME', 'XDG_DATA_HOME',
    'NO_PROXY', 'no_proxy',
    'SSL_CERT_FILE', 'SSL_CERT_DIR', 'NODE_EXTRA_CA_CERTS', 'NPM_CONFIG_CAFILE', 'npm_config_cafile',
  ])
  const urlNames = new Set([
    'HTTP_PROXY', 'HTTPS_PROXY', 'http_proxy', 'https_proxy',
    'NPM_CONFIG_REGISTRY', 'npm_config_registry', 'PNPM_CONFIG_REGISTRY',
  ])
  const environment = {}
  for (const [name, value] of Object.entries(source)) {
    if (environmentKind === 'pnpm'
        && ['NPM_CONFIG_REGISTRY', 'npm_config_registry', 'PNPM_CONFIG_REGISTRY'].includes(name)) {
      continue
    }
    if (plainNames.has(name)) environment[name] = value
    else if (urlNames.has(name)) {
      const safeValue = credentialFreeHttpUrl(value)
      if (safeValue !== null) environment[name] = safeValue
    }
  }
  if (environmentKind === 'maven' && typeof source.NVD_API_KEY === 'string'
      && source.NVD_API_KEY.length > 0) {
    environment.NVD_API_KEY = source.NVD_API_KEY
  }
  return environment
}

async function git(repositoryRoot, args) {
  const result = await runCommand('git', args, { cwd: repositoryRoot, environmentKind: 'git' })
  if (result.exitCode !== 0) throw new Error('unable to inspect Git candidate state')
  return result.stdout.trim()
}

async function assertCleanCandidate(repositoryRoot) {
  const status = await git(repositoryRoot, ['status', '--porcelain=v1', '--untracked-files=all'])
  if (status.length > 0) throw new Error('dependency security evidence requires a clean worktree')
  const candidateSha = (await git(repositoryRoot, ['rev-parse', 'HEAD'])).toLowerCase()
  if (!FULL_SHA.test(candidateSha)) throw new Error('Git candidate SHA is invalid')
  return candidateSha
}

export async function assertSafeOutput(repositoryRoot, outputFile) {
  const root = await realpath(repositoryRoot)
  const evidenceRoot = path.join(root, '.artifacts', 'dependency-security')
  const resolved = path.resolve(outputFile)
  const relative = path.relative(evidenceRoot, resolved)
  if (relative.startsWith('..') || path.isAbsolute(relative) || relative.length === 0) {
    throw new Error('output must be a file below .artifacts/dependency-security')
  }
  let cursor = root
  for (const segment of path.relative(root, path.dirname(resolved)).split(path.sep).filter(Boolean)) {
    cursor = path.join(cursor, segment)
    try {
      if ((await lstat(cursor)).isSymbolicLink()) throw new Error('output path must not contain symlinks')
    } catch (error) {
      if (error?.code === 'ENOENT') break
      throw error
    }
  }
}

export async function assertSafeCandidateInputs(repositoryRoot) {
  const root = await realpath(repositoryRoot)
  for (const relative of [
    path.join('frontend', 'package.json'),
    path.join('frontend', 'pnpm-lock.yaml'),
    path.join('frontend', 'pnpm-workspace.yaml'),
    path.join('backend', 'pom.xml'),
    path.join('config', 'security', 'dependency-risk-register.json'),
  ]) {
    const expected = path.join(root, relative)
    await readStableCandidateFile(expected)
  }
}

function argumentsOf(argv) {
  const options = { containerReportFiles: [] }
  const valueOption = new Set([
    '--output', '--container-report', '--max-db-age-hours',
    '--pnpm-command',
  ])
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index]
    if (argument === '--help') return { help: true, containerReportFiles: [] }
    if (!valueOption.has(argument)) throw new Error(`unsupported argument: ${argument}`)
    const value = argv[index + 1]
    if (!value || value.startsWith('--')) throw new Error(`${argument} requires a value`)
    index += 1
    if (argument === '--container-report') options.containerReportFiles.push(value)
    else if (argument === '--output') options.output = value
    else if (argument === '--pnpm-command') options.pnpmCommand = value
    else options.maxDatabaseAgeHours = Number(value)
  }
  return options
}

async function main() {
  const options = argumentsOf(process.argv.slice(2))
  if (options.help) {
    console.log('Usage: node deploy/scripts/run-dependency-security.mjs [--output <artifact-json>] [--pnpm-command <executable>] [--container-report <json>] [--max-db-age-hours <hours>]')
    return
  }
  const repositoryRoot = await realpath(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'))
  const candidateSha = await assertCleanCandidate(repositoryRoot)
  const outputFile = path.resolve(options.output
    ?? path.join(repositoryRoot, '.artifacts', 'dependency-security', candidateSha, 'sec-03.json'))
  await assertSafeOutput(repositoryRoot, outputFile)
  const report = await runDependencySecurity({
    repositoryRoot,
    candidateSha,
    outputFile,
    pnpmCommand: options.pnpmCommand ?? 'pnpm',
    containerReportFiles: options.containerReportFiles.map((file) => path.resolve(file)),
    maxDatabaseAgeHours: options.maxDatabaseAgeHours ?? 24,
  })
  const afterSha = await assertCleanCandidate(repositoryRoot)
  if (afterSha !== candidateSha) throw new Error('candidate HEAD changed during dependency security scan')
  console.log(`SEC-03 ${report.status}. Evidence: ${outputFile}`)
  process.exitCode = report.status === 'PASS' ? 0 : report.status === 'FAIL' ? 1 : 2
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main()
}
