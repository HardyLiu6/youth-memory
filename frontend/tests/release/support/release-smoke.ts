import { expect, type Page, type TestInfo } from '@playwright/test'
import { expectedRuntimeDeviceContract } from '../release-smoke-matrix'

declare const process: { env: Record<string, string | undefined> }

const AUTH_PATH = '/#/pages/auth/index?view=login'

export function releaseSmokeEnvironment(name: 'E2E_ADMIN_EMAIL' | 'E2E_ADMIN_PASSWORD'): string {
  const value = process.env[name]
  if (!value?.trim()) throw new Error(`缺少发布冒烟环境变量：${name}`)
  return value
}

export function hasRuntimeTouchCapability(
  maxTouchPoints: number,
  touchEventAvailable: boolean,
): boolean {
  return maxTouchPoints > 0 || touchEventAvailable
}

export async function assertPageFixtureDeviceContract(page: Page, testInfo: TestInfo): Promise<void> {
  const expected = expectedRuntimeDeviceContract(testInfo.project.name)
  expect(testInfo.project.use.browserName).toBe(expected.browserName)
  const viewport = page.viewportSize()
  expect(viewport).not.toBeNull()
  expect(viewport?.width).toBe(expected.viewportWidth)

  const runtime = await page.evaluate(() => ({
    maxTouchPoints: navigator.maxTouchPoints,
    touchEventAvailable: 'ontouchstart' in window,
    mobileUserAgent: /Android|iPhone|Mobile/u.test(navigator.userAgent),
  }))
  expect(hasRuntimeTouchCapability(runtime.maxTouchPoints, runtime.touchEventAvailable))
    .toBe(expected.hasTouch)
  expect(runtime.mobileUserAgent).toBe(expected.isMobile)
}

export async function loginForReleaseSmoke(page: Page): Promise<void> {
  const email = releaseSmokeEnvironment('E2E_ADMIN_EMAIL')
  const password = releaseSmokeEnvironment('E2E_ADMIN_PASSWORD')
  await page.goto(AUTH_PATH)
  const inputs = page.locator('.auth-card:visible input')
  await expect(inputs).toHaveCount(2)
  await inputs.nth(0).fill(email)
  await inputs.nth(1).fill(password)
  const loginResponse = page.waitForResponse(response => (
    new URL(response.url()).pathname === '/api/v1/auth/login'
    && response.request().method() === 'POST'
  ))
  const meResponse = page.waitForResponse(response => (
    new URL(response.url()).pathname === '/api/v1/auth/me'
    && response.request().method() === 'GET'
  ))
  await page.locator('.auth-card:visible .ym-btn.primary').click()
  expect((await loginResponse).status()).toBe(200)
  expect((await meResponse).status()).toBe(200)
  await expect(page).toHaveURL(/#\/pages\/dashboard\/index$/u)
}

export function waitForApi(
  page: Page,
  path: string,
  method = 'GET',
): Promise<import('@playwright/test').Response> {
  return page.waitForResponse(response => (
    new URL(response.url()).pathname === path
    && response.request().method() === method
  ))
}

export async function unauthenticatedColdStartProbe(
  page: Page,
): Promise<{ status: number; code: number | null }> {
  await page.evaluate(() => {
    localStorage.clear()
    sessionStorage.clear()
  })
  await page.reload()
  return page.evaluate(async () => {
    const response = await fetch('/api/v1/users/me')
    let code: number | null = null
    try {
      const body = await response.json() as { code?: unknown }
      if (typeof body.code === 'number') code = body.code
    } catch {
      // 仅让状态码与业务码离开浏览器上下文，不复制响应正文。
    }
    return { status: response.status, code }
  })
}

export function contrastRatio(foreground: string, background: string): number {
  const parse = (value: string): [number, number, number] => {
    const channels = value.match(/[\d.]+/gu)?.slice(0, 3).map(Number)
    if (!channels || channels.length !== 3 || channels.some(channel => !Number.isFinite(channel))) {
      throw new Error(`无法解析颜色：${value}`)
    }
    return channels as [number, number, number]
  }
  const luminance = (value: string) => {
    const channels = parse(value).map(channel => {
      const normalized = channel / 255
      return normalized <= 0.04045
        ? normalized / 12.92
        : ((normalized + 0.055) / 1.055) ** 2.4
    })
    return 0.2126 * channels[0]! + 0.7152 * channels[1]! + 0.0722 * channels[2]!
  }
  const first = luminance(foreground)
  const second = luminance(background)
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05)
}
