#!/usr/bin/env node
import { spawn } from 'node:child_process'
import { realpath } from 'node:fs/promises'
import { isAbsolute, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

import {
  assertCleanWorktree,
  assertRuntimeContextIntegrity,
  currentCandidateSha,
  readOwnedState,
} from './acceptance-lib.mjs'

const repositoryRoot = await realpath(resolve(fileURLToPath(new URL('../..', import.meta.url))))
const DEFAULT_BASE_URL = 'http://127.0.0.1:5174'
const INHERITED_PROCESS_ENVIRONMENT_KEYS = Object.freeze([
  'PATH',
  'HOME',
  'TMPDIR',
  'LANG',
  'LC_ALL',
  'TZ',
])
const COORDINATED_PARENT_SIGNALS = Object.freeze(['SIGINT', 'SIGTERM', 'SIGHUP'])

/**
 * Validates the local Vite origin used by Playwright.
 *
 * Only a canonical numeric IPv4 loopback origin is accepted so the value can
 * be embedded in the Vite command without shell parsing or DNS ambiguity.
 */
export function resolveLoopbackBaseUrl(value) {
  const candidate = value ?? DEFAULT_BASE_URL
  const match = /^http:\/\/127\.0\.0\.1:([1-9][0-9]{0,4})$/.exec(candidate)
  const port = Number(match?.[1])
  if (!match || !Number.isInteger(port) || port > 65_535) {
    throw new Error('E2E base URL must be a path-free HTTP loopback origin with an explicit valid port')
  }
  return `http://127.0.0.1:${port}`
}

/**
 * Builds the least-privilege environment passed to the frontend E2E runner.
 *
 * The parent environment is never copied wholesale: only the explicit base
 * allowlist and the required runner controls are returned.
 */
export function buildAcceptanceE2eEnvironment({ processEnvironment, state, baseUrl }) {
  if (!Object.isFrozen(state?.validatedEnvironment)) {
    throw new Error('Acceptance E2E requires the frozen validated environment snapshot')
  }
  assertPort(state?.ports?.backend, 'backend')
  assertPort(state?.ports?.mailpitHttp, 'Mailpit')
  const environment = {}
  for (const key of INHERITED_PROCESS_ENVIRONMENT_KEYS) {
    const value = processEnvironment?.[key]
    if (typeof value === 'string' && value.length > 0) environment[key] = value
  }
  for (const required of ['PATH', 'HOME']) {
    if (!environment[required]) throw new Error(`Acceptance E2E process environment is missing ${required}`)
  }
  const adminEmail = state.validatedEnvironment.E2E_ADMIN_EMAIL
  const adminPassword = state.validatedEnvironment.E2E_ADMIN_PASSWORD
  if (typeof adminEmail !== 'string' || adminEmail.length === 0
      || typeof adminPassword !== 'string' || adminPassword.length === 0) {
    throw new Error('Acceptance E2E administrator controls are missing')
  }
  return {
    ...environment,
    CI: '1',
    E2E_ADMIN_EMAIL: adminEmail,
    E2E_ADMIN_PASSWORD: adminPassword,
    E2E_MAILPIT_URL: `http://127.0.0.1:${state.ports.mailpitHttp}`,
    API_PROXY_TARGET: `http://127.0.0.1:${state.ports.backend}`,
    E2E_BASE_URL: resolveLoopbackBaseUrl(baseUrl),
  }
}

/**
 * Revalidates the mutable worktree and HEAD around the immutable candidate
 * runtime. The checks deliberately run in this order on both sides of E2E.
 */
export async function assertAcceptanceE2eCandidateIntegrity(state, {
  repositoryRoot: ownedRepositoryRoot = repositoryRoot,
  cleanWorktree = assertCleanWorktree,
  readCandidateSha = currentCandidateSha,
  runtimeIntegrity = assertRuntimeContextIntegrity,
} = {}) {
  await cleanWorktree(ownedRepositoryRoot)
  if (await readCandidateSha(ownedRepositoryRoot) !== state.candidateSha) {
    throw new Error('Acceptance E2E candidate HEAD changed during execution')
  }
  await runtimeIntegrity(state)
}

/**
 * Runs E2E only between two complete candidate-integrity checks.
 */
export async function runBoundAcceptanceE2e({
  state,
  environment,
  candidateChecker = assertAcceptanceE2eCandidateIntegrity,
  childRunner = runFrontendE2e,
}) {
  await candidateChecker(state)
  try {
    return await childRunner(environment)
  } finally {
    await candidateChecker(state)
  }
}

/**
 * Coordinates parent termination signals across the complete E2E lifecycle.
 */
export function createParentSignalCoordinator(signalSource = process) {
  let parentSignal
  let child
  let cleaned = false
  const handlers = new Map(COORDINATED_PARENT_SIGNALS.map((signal) => [
    signal,
    () => {
      if (parentSignal) return
      parentSignal = signal
      forwardToChild()
    },
  ]))
  for (const [signal, handler] of handlers) signalSource.on(signal, handler)

  function forwardToChild() {
    if (!child || !parentSignal) return
    try {
      if (child.kill(parentSignal) === false) child.kill('SIGKILL')
    } catch {
      try {
        child.kill('SIGKILL')
      } catch {
        // The child may have settled between the signal and forwarding attempt.
      }
    }
  }

  return {
    get parentSignal() {
      return parentSignal
    },
    attachChild(ownedChild) {
      if (cleaned) throw new Error('Acceptance E2E signal coordinator is already closed')
      if (child) throw new Error('Acceptance E2E signal coordinator already owns a child')
      child = ownedChild
      forwardToChild()
    },
    settleChild(ownedChild) {
      if (child === ownedChild) child = undefined
    },
    cleanup() {
      if (cleaned) return
      cleaned = true
      if (child) {
        try {
          child.kill('SIGKILL')
        } catch {
          // Best-effort termination is followed by listener cleanup.
        }
        child = undefined
      }
      for (const [signal, handler] of handlers) signalSource.removeListener(signal, handler)
    },
  }
}

/**
 * Runs the bound E2E lifecycle and applies its exit only after post-check.
 */
export async function runAcceptanceE2eAndPropagate({
  state,
  environment,
  candidateChecker = assertAcceptanceE2eCandidateIntegrity,
  childRunner = (childEnvironment, signalCoordinator) => runFrontendE2e(
    childEnvironment,
    { signalCoordinator },
  ),
  signalSource = process,
  processController = process,
}) {
  const signalCoordinator = createParentSignalCoordinator(signalSource)
  try {
    const result = await runBoundAcceptanceE2e({
      state,
      environment,
      candidateChecker,
      childRunner: (childEnvironment) => childRunner(childEnvironment, signalCoordinator),
    })
    signalCoordinator.cleanup()
    propagateAcceptanceE2eResult({
      ...result,
      parentSignal: signalCoordinator.parentSignal,
    }, processController)
  } catch (error) {
    signalCoordinator.cleanup()
    throw error
  }
}

export function propagateAcceptanceE2eResult(result, processController = process) {
  const signal = result.parentSignal ?? result.signal
  if (signal) {
    processController.kill(processController.pid, signal)
    return
  }
  processController.exitCode = result.code ?? 1
}

async function main() {
  if (process.argv.includes('--help')) {
    console.log('Usage: node deploy/scripts/run-acceptance-e2e.mjs --state <absolute-state-file> [--base-url http://127.0.0.1:<port>]')
    return
  }
  const args = process.argv.slice(2)
  const stateFile = argumentValue(args, '--state', true)
  const baseUrl = resolveLoopbackBaseUrl(argumentValue(args, '--base-url', false))
  if (args.length > 0) throw new Error(`Unknown arguments: ${args.join(' ')}`)
  if (!isAbsolute(stateFile)) throw new Error('--state must be an absolute path')

  const state = await readOwnedState(stateFile, repositoryRoot, { requireCurrentHead: true })
  const environment = buildAcceptanceE2eEnvironment({
    processEnvironment: process.env,
    state,
    baseUrl,
  })
  await runAcceptanceE2eAndPropagate({ state, environment })
}

function argumentValue(args, name, required) {
  const first = args.indexOf(name)
  if (first < 0) {
    if (required) throw new Error(`${name} is required`)
    return undefined
  }
  if (args.indexOf(name, first + 1) >= 0) throw new Error(`${name} may only be provided once`)
  const value = args[first + 1]
  if (!value || value.startsWith('--')) throw new Error(`${name} requires a value`)
  args.splice(first, 2)
  return value
}

function assertPort(port, service) {
  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    throw new Error(`Acceptance ${service} port is invalid`)
  }
}

export function runFrontendE2e(environment, {
  signalCoordinator,
  spawnChild = () => spawn('pnpm', ['--dir', 'frontend', 'test:e2e'], {
    cwd: repositoryRoot,
    env: environment,
    stdio: 'inherit',
  }),
} = {}) {
  const child = spawnChild(environment)
  return new Promise((resolveRun, reject) => {
    let settled = false
    const cleanup = () => {
      signalCoordinator?.settleChild(child)
      child.removeListener('error', onError)
      child.removeListener('exit', onExit)
    }
    const finish = (operation) => {
      if (settled) return
      settled = true
      cleanup()
      operation()
    }
    const onError = (error) => finish(() => {
      if (signalCoordinator?.parentSignal) {
        resolveRun({ code: null, signal: null })
      } else {
        reject(new Error(`Unable to start acceptance E2E runner (${error.code ?? 'spawn failed'})`))
      }
    })
    const onExit = (code, signal) => finish(() => resolveRun({ code, signal }))
    child.once('error', onError)
    child.once('exit', onExit)
    signalCoordinator?.attachChild(child)
  })
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : 'Acceptance E2E runner failed')
    process.exitCode = 1
  })
}
