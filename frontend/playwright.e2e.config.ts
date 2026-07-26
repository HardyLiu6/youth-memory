import { defineConfig, devices } from '@playwright/test'

declare const process: { env: Record<string, string | undefined> }

type E2EWebServer = {
  baseURL: string
  command: string
}

export function resolveE2EWebServer(value?: string): E2EWebServer {
  const candidate = value ?? 'http://127.0.0.1:5174'
  const match = /^http:\/\/127\.0\.0\.1:([1-9][0-9]{0,4})$/.exec(candidate)
  const port = Number(match?.[1])
  if (!match || !Number.isInteger(port) || port > 65_535) {
    throw new Error('E2E base URL must be a path-free HTTP loopback origin with an explicit valid port')
  }
  const baseURL = `http://127.0.0.1:${port}`
  return {
    baseURL,
    command: [
      'CI=1 env',
      '-u E2E_ADMIN_EMAIL',
      '-u E2E_ADMIN_PASSWORD',
      '-u E2E_MAILPIT_URL',
      '-u E2E_BASE_URL',
      `pnpm exec uni --host 127.0.0.1 --port ${port} --strictPort`,
    ].join(' '),
  }
}

const e2eWebServer = resolveE2EWebServer(process.env.E2E_BASE_URL)
const baseURL = e2eWebServer.baseURL
export const E2E_WEB_SERVER_COMMAND = e2eWebServer.command

// Playwright 1.61 会在失败时额外生成页面可访问性快照；真实表单可能含测试秘密，必须关闭。
process.env.PLAYWRIGHT_NO_COPY_PROMPT = '1'

export default defineConfig({
  testDir: './tests/e2e',
  outputDir: './.playwright/e2e-results',
  fullyParallel: false,
  forbidOnly: true,
  retries: 0,
  reporter: [['list']],
  timeout: 120_000,
  expect: { timeout: 10_000 },
  use: {
    baseURL,
    locale: 'zh-CN',
    timezoneId: 'Asia/Shanghai',
    trace: 'off',
    screenshot: 'off',
    video: 'off',
  },
  webServer: {
    command: E2E_WEB_SERVER_COMMAND,
    url: baseURL,
    reuseExistingServer: false,
    timeout: 120_000,
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
})
