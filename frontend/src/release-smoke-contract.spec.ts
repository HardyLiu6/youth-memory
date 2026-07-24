// @vitest-environment node

import { existsSync, readFileSync } from 'node:fs'
import { mkdtemp, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { Page, Response } from '@playwright/test'
import {
  RELEASE_SMOKE_PROJECTS,
  expectedRuntimeDeviceContract,
  releaseSmokeWebServerAddress,
} from '../tests/release/release-smoke-matrix'
import {
  hasRuntimeTouchCapability,
  releaseSmokeEnvironment,
  unauthenticatedColdStartProbe,
  waitForApi,
} from '../tests/release/support/release-smoke'

describe('release smoke browser matrix contract', () => {
  it('recognizes WebKit touch events even when maxTouchPoints is zero', () => {
    expect(hasRuntimeTouchCapability(0, true)).toBe(true)
  })

  it('keeps desktop runtimes without touch points or touch events non-touch', () => {
    expect(hasRuntimeTouchCapability(0, false)).toBe(false)
  })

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
      viewportWidth: 1440,
    })
    expect(expectedRuntimeDeviceContract('android-chrome-emulated')).toMatchObject({
      browserName: 'chromium',
      isMobile: true,
      hasTouch: true,
      viewportWidth: 375,
    })
    expect(expectedRuntimeDeviceContract('ios-webkit-emulated')).toMatchObject({
      browserName: 'webkit',
      isMobile: true,
      hasTouch: true,
      viewportWidth: 375,
    })
    expect(() => expectedRuntimeDeviceContract('android-real-device')).toThrow('未知发布冒烟项目')
  })

  it('configures the release core flow at exactly 1440 desktop and 375 mobile pixels', () => {
    expect(RELEASE_SMOKE_PROJECTS.map(project => ({
      name: project.name,
      width: project.use.viewport?.width,
    }))).toEqual([
      { name: 'chromium-desktop', width: 1440 },
      { name: 'android-chrome-emulated', width: 375 },
      { name: 'ios-webkit-emulated', width: 375 },
    ])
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

  it('covers the standalone food-map profile draft at both release viewports without PUT', () => {
    const source = readFileSync(
      join(import.meta.dirname, '..', 'tests', 'release', 'release-smoke.spec.ts'),
      'utf8',
    )
    expect(source).toContain("page.goto('/#/pages/food-map/profile')")
    expect(source).toContain("locator('#food-map-city-trigger')")
    expect(source).toContain("getByRole('radio', { name: '区级' })")
    expect(source).toContain("getByRole('radio', { name: '精确标记点' })")
    expect(source).toContain("filter({ hasText: '确认使用本次位置' })")
    expect(source).toContain("getByRole('radio', { name: '城市级' })")
    expect(source).toContain("locator('.fmp-marker-input input')")
    expect(source).toContain("expect(mutations).toEqual([])")
  })

  it('applies an explicit 200% text-only resize to every visible text element instead of CSS zoom or a narrower viewport', () => {
    const source = readFileSync(
      join(import.meta.dirname, '..', 'tests', 'release', 'release-accessibility.spec.ts'),
      'utf8',
    )
    expect(source).toContain('visibleTextElements')
    expect(source).toContain('fontSize * 2')
    expect(source).toContain("element.style.setProperty('font-size'")
    expect(source).toContain('representativeAfter')
    expect(source).not.toContain("document.body.style.zoom = '2'")
    expect(source).not.toContain('document.documentElement.style.fontSize')
    expect(source).not.toContain('page.setViewportSize')
    expect(source).toMatch(/scrollWidth/u)
  })

  it('records a missing WebKit binary as structured NOT_RUN evidence', async () => {
    const modulePath = join(import.meta.dirname, '..', 'scripts', 'release-smoke-state.mjs')
    expect(existsSync(modulePath)).toBe(true)
    const runnerSource = readFileSync(
      join(import.meta.dirname, '..', 'scripts', 'run-release-smoke.mjs'),
      'utf8',
    )
    expect(runnerSource).toContain('inspectBrowserBinary(webkit.executablePath())')
    expect(runnerSource).toContain("project: 'ios-webkit-emulated'")
    expect(runnerSource).toContain('process.exitCode = 2')
    // @ts-expect-error Node 直接执行的 .mjs helper 由下方运行时契约约束。
    const stateModule = await import('../scripts/release-smoke-state.mjs') as {
      inspectBrowserBinary: (executablePath: string) => Promise<{ status: string; reason: string }>
      writeBrowserSmokeState: (file: string, state: Record<string, unknown>) => Promise<void>
      browserSmokeEvidencePath: (root: string, sha: string, project: string) => string
    }
    const state = await stateModule.inspectBrowserBinary('/definitely/missing/playwright-webkit')
    expect(state).toMatchObject({ status: 'NOT_RUN', reason: 'BROWSER_BINARY_MISSING' })

    const root = mkdtemp(join(tmpdir(), 'ym-release-browser-state-'))
    const candidateSha = 'e'.repeat(40)
    const output = stateModule.browserSmokeEvidencePath(await root, candidateSha, 'ios-webkit-emulated')
    await stateModule.writeBrowserSmokeState(output, {
      ...state,
      candidateSha,
      project: 'ios-webkit-emulated',
    })
    expect(JSON.parse(await readFile(output, 'utf8'))).toMatchObject({
      status: 'NOT_RUN',
      reason: 'BROWSER_BINARY_MISSING',
      candidateSha,
      project: 'ios-webkit-emulated',
    })
  })
})
