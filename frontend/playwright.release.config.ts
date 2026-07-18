import { defineConfig } from '@playwright/test'
import {
  RELEASE_SMOKE_PROJECTS,
  releaseSmokeWebServerAddress,
} from './tests/release/release-smoke-matrix'

declare const process: { env: Record<string, string | undefined> }

const server = releaseSmokeWebServerAddress(
  process.env.RELEASE_SMOKE_BASE_URL || 'http://127.0.0.1:5175',
)
const baseURL = server.baseURL

export const RELEASE_SMOKE_WEB_SERVER_COMMAND = [
  'CI=1 env',
  '-u E2E_ADMIN_EMAIL',
  '-u E2E_ADMIN_PASSWORD',
  '-u RELEASE_SMOKE_BASE_URL',
  `pnpm exec uni --host ${server.hostname} --port ${server.port} --strictPort`,
].join(' ')

// Playwright 失败时不得复制可能包含登录表单值的页面快照。
process.env.PLAYWRIGHT_NO_COPY_PROMPT = '1'

export default defineConfig({
  testDir: './tests/release',
  outputDir: './.playwright/release-results',
  fullyParallel: false,
  workers: 1,
  forbidOnly: true,
  retries: 0,
  reporter: [['list']],
  timeout: 90_000,
  expect: { timeout: 12_000 },
  use: {
    baseURL,
    locale: 'zh-CN',
    timezoneId: 'Asia/Shanghai',
    trace: 'off',
    screenshot: 'off',
    video: 'off',
  },
  webServer: {
    command: RELEASE_SMOKE_WEB_SERVER_COMMAND,
    url: baseURL,
    reuseExistingServer: false,
    timeout: 120_000,
  },
  projects: [...RELEASE_SMOKE_PROJECTS],
})
