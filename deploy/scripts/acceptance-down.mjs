#!/usr/bin/env node
import { spawn } from 'node:child_process'
import { realpath } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  assertDockerComposeVersion,
  assertProjectResourcesAbsent,
  assertRuntimeContextIntegrity,
  composeArguments,
  mergeAcceptanceEnvironment,
  readOwnedState,
  removeImmutableRuntimeContext,
  removeOwnedEnvironment,
} from './acceptance-lib.mjs'

const repositoryRoot = await realpath(resolve(dirname(fileURLToPath(import.meta.url)), '../..'))

if (process.argv.includes('--help')) {
  console.log('Usage: node deploy/scripts/acceptance-down.mjs --state <absolute-state-file> [--keep-credentials]')
  process.exit(0)
}

await assertDockerComposeVersion()
const state = await readOwnedState(argumentValue('--state'), repositoryRoot)
await assertRuntimeContextIntegrity(state)
const environment = mergeAcceptanceEnvironment(process.env, state.validatedEnvironment)
await run('docker', composeArguments(state, ['down', '--volumes', '--remove-orphans']), environment)
await assertProjectResourcesAbsent(state.projectName)
await removeImmutableRuntimeContext({
  repositoryRoot,
  runDirectory: state.runDirectory,
  runtimeDirectory: state.runtimeContext,
})
if (!process.argv.includes('--keep-credentials')) {
  await removeOwnedEnvironment(state, repositoryRoot)
  console.log('Acceptance stack and isolated volumes removed; runtime credentials deleted.')
} else {
  console.log('Acceptance stack and isolated volumes removed; runtime credentials retained by explicit request.')
}

function argumentValue(name) {
  const index = process.argv.indexOf(name)
  if (index < 0) throw new Error(`${name} is required`)
  const value = process.argv[index + 1]
  if (!value || value.startsWith('--')) throw new Error(`${name} requires a value`)
  return value
}

function run(command, args, processEnvironment) {
  return new Promise((resolveRun, reject) => {
    const child = spawn(command, args, {
      cwd: repositoryRoot,
      env: processEnvironment,
      stdio: 'inherit',
    })
    child.once('error', reject)
    child.once('exit', (code, signal) => {
      if (code === 0) resolveRun()
      else reject(new Error(`${command} exited unsuccessfully (${signal ?? code})`))
    })
  })
}
