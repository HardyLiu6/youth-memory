import { devices, type PlaywrightTestConfig } from '@playwright/test'

export interface RuntimeDeviceContract {
  browserName: 'chromium' | 'webkit'
  isMobile: boolean
  hasTouch: boolean
  viewportWidth: 375 | 1440
}

type ReleaseProject = NonNullable<PlaywrightTestConfig['projects']>[number] & {
  name: keyof typeof RUNTIME_DEVICE_CONTRACTS
  use: {
    browserName: RuntimeDeviceContract['browserName']
    isMobile: boolean
    hasTouch: boolean
  }
}

const RUNTIME_DEVICE_CONTRACTS = {
  'chromium-desktop': {
    browserName: 'chromium',
    isMobile: false,
    hasTouch: false,
    viewportWidth: 1440,
  },
  'android-chrome-emulated': {
    browserName: 'chromium',
    isMobile: true,
    hasTouch: true,
    viewportWidth: 375,
  },
  'ios-webkit-emulated': {
    browserName: 'webkit',
    isMobile: true,
    hasTouch: true,
    viewportWidth: 375,
  },
} as const satisfies Record<string, RuntimeDeviceContract>

export const RELEASE_SMOKE_PROJECTS: readonly ReleaseProject[] = [
  {
    name: 'chromium-desktop',
    use: {
      ...devices['Desktop Chrome'],
      browserName: 'chromium',
      isMobile: false,
      hasTouch: false,
      deviceScaleFactor: 1,
      viewport: { width: 1440, height: 900 },
    },
  },
  {
    name: 'android-chrome-emulated',
    use: {
      ...devices['Pixel 7'],
      browserName: 'chromium',
      isMobile: true,
      hasTouch: true,
      viewport: { width: 375, height: 844 },
    },
  },
  {
    name: 'ios-webkit-emulated',
    use: {
      ...devices['iPhone 15'],
      browserName: 'webkit',
      isMobile: true,
      hasTouch: true,
      viewport: { width: 375, height: 844 },
    },
  },
]

export function expectedRuntimeDeviceContract(projectName: string): RuntimeDeviceContract {
  const contract = RUNTIME_DEVICE_CONTRACTS[projectName as keyof typeof RUNTIME_DEVICE_CONTRACTS]
  if (!contract) throw new Error(`未知发布冒烟项目：${projectName}`)
  return contract
}

export function releaseSmokeWebServerAddress(value: string): {
  baseURL: string
  hostname: '127.0.0.1' | 'localhost'
  port: number
} {
  const url = new URL(value)
  if (
    url.protocol !== 'http:'
    || !['127.0.0.1', 'localhost'].includes(url.hostname)
    || url.username
    || url.password
  ) {
    throw new Error('发布冒烟仅允许本机 HTTP 地址')
  }
  if (url.pathname !== '/' || url.search || url.hash) {
    throw new Error('发布冒烟地址不得包含路径、查询或片段')
  }
  const port = Number(url.port)
  if (!Number.isInteger(port) || port < 1024 || port > 65535) {
    throw new Error('发布冒烟地址必须包含 1024-65535 的显式端口')
  }
  return {
    baseURL: url.origin,
    hostname: url.hostname as '127.0.0.1' | 'localhost',
    port,
  }
}
