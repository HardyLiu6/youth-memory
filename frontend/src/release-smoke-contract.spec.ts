// @vitest-environment node

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { Page, Response } from '@playwright/test'
import {
  RELEASE_SMOKE_PROJECTS,
  expectedRuntimeDeviceContract,
  releaseSmokeWebServerAddress,
} from '../tests/release/release-smoke-matrix'
import {
  releaseSmokeEnvironment,
  unauthenticatedColdStartProbe,
  waitForApi,
} from '../tests/release/support/release-smoke'

describe('release smoke browser matrix contract', () => {
  it('names desktop and emulated mobile projects without claiming physical devices', () => {
    expect(RELEASE_SMOKE_PROJECTS.map(project => project.name)).toEqual([
      'chromium-desktop',
      'android-chrome-emulated',
      'ios-webkit-emulated',
    ])
    expect(RELEASE_SMOKE_PROJECTS.map(project => project.name).join(' ')).not.toMatch(/real|physical|真机/u)
  })

  it('binds the Android emulation to Chromium and iOS emulation to WebKit', () => {
    expect(RELEASE_SMOKE_PROJECTS.map(project => ({
      name: project.name,
      browserName: project.use.browserName,
      isMobile: project.use.isMobile,
      hasTouch: project.use.hasTouch,
    }))).toEqual([
      { name: 'chromium-desktop', browserName: 'chromium', isMobile: false, hasTouch: false },
      { name: 'android-chrome-emulated', browserName: 'chromium', isMobile: true, hasTouch: true },
      { name: 'ios-webkit-emulated', browserName: 'webkit', isMobile: true, hasTouch: true },
    ])
  })

  it('derives runtime assertions from the active Playwright page fixture project', () => {
    expect(expectedRuntimeDeviceContract('chromium-desktop')).toEqual({
      browserName: 'chromium',
      isMobile: false,
      hasTouch: false,
      minimumWidth: 1200,
    })
    expect(expectedRuntimeDeviceContract('android-chrome-emulated')).toMatchObject({
      browserName: 'chromium',
      isMobile: true,
      hasTouch: true,
    })
    expect(expectedRuntimeDeviceContract('ios-webkit-emulated')).toMatchObject({
      browserName: 'webkit',
      isMobile: true,
      hasTouch: true,
    })
    expect(() => expectedRuntimeDeviceContract('android-real-device')).toThrow('未知发布冒烟项目')
  })

  it('arms an API response waiter synchronously before navigation or click', () => {
    const responsePromise = Promise.resolve({} as Response)
    const page = {
      waitForResponse: () => responsePromise,
    } as unknown as Page

    expect(waitForApi(page, '/api/v1/users/me')).toBe(responsePromise)
  })

  it('rebuilds the app from a cold page after clearing browser storage before probing 401', async () => {
    const sequence: string[] = []
    let evaluation = 0
    const page = {
      evaluate: async () => {
        evaluation++
        sequence.push(evaluation === 1 ? 'clear-storage' : 'probe-api')
        return evaluation === 1 ? undefined : { status: 401, code: 40100 }
      },
      reload: async () => {
        sequence.push('reload-page')
      },
    } as unknown as Page

    await expect(unauthenticatedColdStartProbe(page)).resolves.toEqual({
      status: 401,
      code: 40100,
    })
    expect(sequence).toEqual(['clear-storage', 'reload-page', 'probe-api'])
  })

  it('checks secret presence without rewriting the runtime credential', () => {
    const original = process.env.E2E_ADMIN_PASSWORD
    process.env.E2E_ADMIN_PASSWORD = ' dummy password with spaces '
    try {
      expect(releaseSmokeEnvironment('E2E_ADMIN_PASSWORD')).toBe(' dummy password with spaces ')
    } finally {
      if (original === undefined) delete process.env.E2E_ADMIN_PASSWORD
      else process.env.E2E_ADMIN_PASSWORD = original
    }
  })

  it('allows CLI-selected loopback ports without accepting shell-shaped hosts', () => {
    expect(releaseSmokeWebServerAddress('http://127.0.0.1:5188')).toEqual({
      baseURL: 'http://127.0.0.1:5188',
      hostname: '127.0.0.1',
      port: 5188,
    })
    expect(releaseSmokeWebServerAddress('http://localhost:5199/')).toMatchObject({
      hostname: 'localhost',
      port: 5199,
    })
    expect(() => releaseSmokeWebServerAddress('https://staging.example.test'))
      .toThrow('仅允许本机 HTTP 地址')
    expect(() => releaseSmokeWebServerAddress('http://127.0.0.1:5175/path'))
      .toThrow('不得包含路径')
  })

  it('arms every response waiter before the browser action that triggers it', () => {
    for (const file of ['release-smoke.spec.ts', 'release-accessibility.spec.ts']) {
      const source = readFileSync(join(import.meta.dirname, '..', 'tests', 'release', file), 'utf8')
      expect(source).not.toMatch(/=\s*await\s+waitForApi\(/u)
    }
  })
})
