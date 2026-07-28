#!/usr/bin/env node
import { spawn } from 'node:child_process'
import { realpath } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'

import {
  assertCleanWorktree,
  assertDockerComposeVersion,
  assertDockerfileBaseImagesMultiArch,
  assertProjectResourcesAbsent,
  assertRuntimeContextIntegrity,
  cleanupFailedAcceptanceStartup,
  composeArguments,
  createImmutableRuntimeContext,
  currentCandidateSha,
  mergeAcceptanceEnvironment,
  readOwnedState,
  removeImmutableRuntimeContext,
  removeOwnedEnvironment,
  withFailureCleanup,
  writeAcceptanceEnvironment,
} from './acceptance-lib.mjs'

const repositoryRoot = await realpath(resolve(dirname(fileURLToPath(import.meta.url)), '../..'))

if (process.argv.includes('--help')) {
  console.log('Usage: node deploy/scripts/acceptance-up.mjs [--run-id <safe-id>]')
  process.exit(0)
}

await assertDockerComposeVersion()
const runId = argumentValue('--run-id') ?? new Date().toISOString().replace(/[-:.TZ]/g, '').slice(0, 14)
if (!/^[a-z0-9][a-z0-9-]{0,39}$/.test(runId)) throw new Error('run-id must use lowercase letters, digits or hyphens')
await assertCleanWorktree(repositoryRoot)
const candidateSha = await currentCandidateSha(repositoryRoot)
const runDirectory = resolve(repositoryRoot, '.artifacts', 'acceptance', `${candidateSha.slice(0, 12)}-${runId}`)
const runtime = await writeAcceptanceEnvironment({ repositoryRoot, runDirectory, candidateSha })

let state = await readOwnedState(runtime.stateFile, repositoryRoot, {
  requireCurrentHead: true,
  requireRuntimeContext: false,
})
let environment = mergeAcceptanceEnvironment(process.env, state.validatedEnvironment)
let runtimeReady = false
await withFailureCleanup(async () => {
  await assertProjectResourcesAbsent(runtime.projectName)
  await assertCleanWorktree(repositoryRoot)
  if (await currentCandidateSha(repositoryRoot) !== candidateSha) {
    throw new Error('Candidate HEAD changed before acceptance build')
  }
  await createImmutableRuntimeContext({
    repositoryRoot,
    runDirectory: state.runDirectory,
    runtimeDirectory: state.runtimeContext,
    candidateSha,
  })
  runtimeReady = true
  state = await readOwnedState(runtime.stateFile, repositoryRoot, { requireCurrentHead: true })
  environment = mergeAcceptanceEnvironment(process.env, state.validatedEnvironment)
  await run('docker', composeArguments(state, ['config', '--quiet']), environment)
  await assertRuntimeContextIntegrity(state)
  await assertDockerfileBaseImagesMultiArch({ runtimeContext: state.runtimeContext })
  await run('docker', composeArguments(state, ['build', 'backend', 'frontend']), environment)
  await assertRuntimeContextIntegrity(state)
  await assertCleanWorktree(repositoryRoot)
  if (await currentCandidateSha(repositoryRoot) !== candidateSha) {
    throw new Error('Candidate HEAD changed before acceptance startup')
  }
  await assertRuntimeContextIntegrity(state)
  await run('docker', composeArguments(state, [
    'up', '-d', '--no-build', '--wait', '--wait-timeout', '180',
    'postgres', 'minio', 'mailpit',
  ]), environment)
  await run('docker', composeArguments(state, [
    'up', '-d', '--no-build', '--no-deps', 'minio-init',
  ]), environment)
  await run('docker', composeArguments(state, ['wait', 'minio-init']), environment)
  await run('docker', composeArguments(state, [
    'up', '-d', '--no-build', '--wait', '--wait-timeout', '360',
    'backend', 'frontend',
  ]), environment)
  console.log(`Acceptance stack started. State: ${runtime.stateFile}`)
  console.log(`Next: node deploy/scripts/acceptance-verify.mjs --state ${runtime.stateFile}`)
}, async () => {
  await cleanupFailedAcceptanceStartup({
    runtimeReady,
    state,
    environment,
    runtime: { ...runtime, repositoryRoot },
    downRunner: async (ownedState, ownedEnvironment) => run(
      'docker',
      composeArguments(ownedState, ['down', '--volumes', '--remove-orphans']),
      ownedEnvironment,
    ),
    resourceAbsenceChecker: assertProjectResourcesAbsent,
    runtimeRemover: removeImmutableRuntimeContext,
    environmentRemover: removeOwnedEnvironment,
  })
})

function argumentValue(name) {
  const index = process.argv.indexOf(name)
  if (index < 0) return undefined
  const value = process.argv[index + 1]
  if (!value || value.startsWith('--')) throw new Error(`${name} requires a value`)
  return value
}

function run(command, args, environment) {
  return new Promise((resolveRun, reject) => {
    const child = spawn(command, args, { cwd: repositoryRoot, env: environment, stdio: 'inherit' })
    child.once('error', reject)
    child.once('exit', (code, signal) => {
      if (code === 0) resolveRun()
      else reject(new Error(`${command} exited unsuccessfully (${signal ?? code})`))
    })
  })
}
