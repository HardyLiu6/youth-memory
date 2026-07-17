import { spawn } from 'node:child_process'
import { fileURLToPath, pathToFileURL } from 'node:url'

const playwrightCli = fileURLToPath(new URL('../node_modules/@playwright/test/cli.js', import.meta.url))
const guard = pathToFileURL(fileURLToPath(
  new URL('./playwright-error-context-guard.mjs', import.meta.url),
)).href
const inheritedNodeOptions = process.env.NODE_OPTIONS?.trim()
const nodeOptions = [inheritedNodeOptions, `--import=${guard}`].filter(Boolean).join(' ')
const child = spawn(process.execPath, [
  playwrightCli,
  'test',
  '--config=playwright.e2e.config.ts',
  ...process.argv.slice(2),
], {
  cwd: fileURLToPath(new URL('..', import.meta.url)),
  env: {
    ...process.env,
    NODE_OPTIONS: nodeOptions,
    PLAYWRIGHT_NO_COPY_PROMPT: '1',
    YOUTH_MEMORY_E2E_ARTIFACT_GUARD: '1',
  },
  stdio: 'inherit',
})

child.once('error', () => {
  process.exitCode = 1
})
child.once('exit', (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal)
    return
  }
  process.exitCode = code ?? 1
})
