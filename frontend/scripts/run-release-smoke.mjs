import { spawn } from 'node:child_process'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { webkit } from '@playwright/test'
import { readGitHead } from '../../deploy/scripts/release-evidence-lib.mjs'
import {
  browserSmokeEvidencePath,
  inspectBrowserBinary,
  writeBrowserSmokeState,
} from './release-smoke-state.mjs'

function takeOption(args, name) {
  const index = args.indexOf(name)
  if (index < 0) return undefined
  const value = args[index + 1]
  if (!value || value.startsWith('--')) throw new Error(`${name} 需要一个值`)
  args.splice(index, 2)
  return value
}

async function main() {
  const args = process.argv.slice(2)
  const baseURL = takeOption(args, '--base-url') || process.env.RELEASE_SMOKE_BASE_URL
  const apiTarget = takeOption(args, '--api-target') || process.env.API_PROXY_TARGET
  const project = takeOption(args, '--project')
  const repositoryRoot = fileURLToPath(new URL('../..', import.meta.url))

  if (!project || project === 'ios-webkit-emulated') {
    const binaryState = await inspectBrowserBinary(webkit.executablePath())
    if (binaryState.status === 'NOT_RUN') {
      const candidateSha = await readGitHead(repositoryRoot)
      const evidencePath = browserSmokeEvidencePath(
        repositoryRoot,
        candidateSha,
        'ios-webkit-emulated',
      )
      const state = {
        ...binaryState,
        candidateSha,
        project: 'ios-webkit-emulated',
        recordedAt: new Date().toISOString(),
      }
      await writeBrowserSmokeState(evidencePath, state)
      process.stdout.write(`${JSON.stringify({ ...state, evidencePath })}\n`)
      process.exitCode = 2
      return
    }
  }

  for (const name of ['E2E_ADMIN_EMAIL', 'E2E_ADMIN_PASSWORD']) {
    if (!process.env[name]?.trim()) throw new Error(`缺少发布冒烟环境变量：${name}`)
  }

  const playwrightCli = fileURLToPath(new URL('../node_modules/@playwright/test/cli.js', import.meta.url))
  const guard = pathToFileURL(fileURLToPath(
    new URL('./playwright-error-context-guard.mjs', import.meta.url),
  )).href
  const inheritedNodeOptions = process.env.NODE_OPTIONS?.trim()
  const nodeOptions = [inheritedNodeOptions, `--import=${guard}`].filter(Boolean).join(' ')
  const cliArgs = [
    playwrightCli,
    'test',
    '--config=playwright.release.config.ts',
    ...(project ? [`--project=${project}`] : []),
    ...args,
  ]

  const child = spawn(process.execPath, cliArgs, {
    cwd: fileURLToPath(new URL('..', import.meta.url)),
    env: {
      ...process.env,
      ...(baseURL ? { RELEASE_SMOKE_BASE_URL: baseURL } : {}),
      ...(apiTarget ? { API_PROXY_TARGET: apiTarget } : {}),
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
}

await main()
