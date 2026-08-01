import { expect, test, type Page } from '@playwright/test'
import { VISUAL_MEMBER_ID, installVisualApiRoutes } from './fixtures/api-routes'

const profileCenterPath = '/#/pages/profile/index'
const publicProfilePath = `/#/pages/profile/public?userId=${VISUAL_MEMBER_ID}&preview=1`
const foodMapProfilePath = '/#/pages/food-map/profile'

async function openStablePage(page: Page, path: string, selector: string) {
  await page.goto(path)
  await page.waitForLoadState('domcontentloaded')
  await expect(page.locator(selector)).toBeVisible()
  await page.addStyleTag({
    content: `
      *, *::before, *::after {
        animation-duration: 0s !important;
        animation-delay: 0s !important;
        transition-duration: 0s !important;
        transition-delay: 0s !important;
        caret-color: transparent !important;
      }
    `,
  })
  await page.evaluate(() => document.fonts?.ready)
  await page.waitForTimeout(200)
}

async function expectNoHorizontalPageOverflow(page: Page) {
  const dimensions = await page.evaluate(() => ({
    clientWidth: document.documentElement.clientWidth,
    scrollWidth: document.documentElement.scrollWidth,
  }))
  expect(dimensions.scrollWidth).toBeLessThanOrEqual(dimensions.clientWidth)
}

async function installRejectedAmap(page: Page) {
  await page.addInitScript(() => {
    class RejectedGeolocation {
      getCurrentPosition(
        callback: (status: string, result: { message: string }) => void,
      ) {
        callback('error', { message: 'permission denied' })
      }
    }

    class UnusedGeocoder {}

    const fakeAmap = {
      Geolocation: RejectedGeolocation,
      Geocoder: UnusedGeocoder,
      plugin: (_plugins: string[], ready: () => void) => ready(),
    }
    const testWindow = window as Window & {
      AMap?: typeof fakeAmap
      __YM_RUNTIME_CONFIG__?: {
        amapEnabled: boolean
        amapWebKey: string
        amapServiceHost: '/_AMapService'
      }
    }
    testWindow.__YM_RUNTIME_CONFIG__ = {
      amapEnabled: true,
      amapWebKey: 'visual-test-key',
      amapServiceHost: '/_AMapService',
    }
    testWindow.AMap = fakeAmap
  })
}

async function installEmptyFoodMapProfileRoute(page: Page) {
  await page.route('**/api/v1/food-map/me', async (route) => {
    if (route.request().method() !== 'GET') {
      await route.fallback()
      return
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        code: 0,
        message: 'success',
        data: {
          cityCode: null,
          locationLat: null,
          locationLng: null,
          locationText: null,
          locationPrecision: 'CITY',
          availabilityStatus: 'OPEN_TO_MEET',
          foodTags: [],
          message: null,
          visible: false,
          moderationStatus: 'NORMAL',
          privacyPolicyVersion: '2026-07',
          privacyConfirmedAt: null,
          updatedAt: null,
        },
        timestamp: '2026-07-26T00:00:00+08:00',
      }),
    })
  })
}

test.describe('个人资料页面视觉回归', () => {
  test.beforeEach(async ({ page }) => {
    await installVisualApiRoutes(page)
  })

  test('个人中心桌面编辑态还原设计稿', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await openStablePage(page, profileCenterPath, '.profile-center-shell')
    await expect(page.locator('.business-card')).toBeVisible()
    await expectNoHorizontalPageOverflow(page)

    await expect(page).toHaveScreenshot('profile-center-desktop.png', {
      fullPage: true,
    })
  })

  test('个人中心公开预览弹层使用个人主页设计稿', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await openStablePage(page, profileCenterPath, '.profile-center-shell')

    await page.locator('.topbar .tb-btn.ghost').click()
    await expect(page.locator('.preview-overlay')).toBeVisible()
    await expect(page.locator('.preview-frame .public-hero')).toBeVisible()

    await expect(page.locator('.preview-frame')).toHaveScreenshot('profile-center-public-preview.png')
  })

  test('个人中心蹭饭资料在 H5 使用三段原生地址级联选择器', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await openStablePage(page, profileCenterPath, '.profile-center-shell')

    await page.locator('[data-nav="foodmap"]').first().click()
    await expect(page.locator('.ym-address-selects')).toBeVisible()
    await expect(page.locator('.ym-address-select')).toHaveCount(3)
  })

  test('个人主页桌面访客态还原设计稿', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await openStablePage(page, publicProfilePath, '.public-hero')
    await expect(page.locator('.public-tabs')).toBeVisible()
    await expectNoHorizontalPageOverflow(page)

    await expect(page).toHaveScreenshot('public-profile-desktop.png', {
      fullPage: true,
    })
  })

  test('个人主页移动端访客态保持响应式还原', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 844 })
    await openStablePage(page, publicProfilePath, '.public-hero')
    await expect(page.locator('.public-tabs')).toBeVisible()
    await expectNoHorizontalPageOverflow(page)

    await expect(page).toHaveScreenshot('public-profile-mobile.png', {
      fullPage: true,
    })
  })

  test('桌面模块导航可由 Enter 激活', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await openStablePage(page, profileCenterPath, '.profile-center-shell')

    const foodMapNav = page.locator('.sidebar [data-nav="foodmap"]')
    await foodMapNav.focus()
    await expect(foodMapNav).toBeFocused()
    await page.keyboard.press('Enter')

    await expect(page.locator('[data-pane="foodmap"]')).toBeVisible()
    await expect(foodMapNav).toHaveAttribute('aria-pressed', 'true')
  })

  test('退出蹭饭地图对话框在 uni-app H5 下聚焦确认按钮且没有运行时错误', async ({ page }) => {
    const pageErrors: Error[] = []
    page.on('pageerror', error => pageErrors.push(error))
    await page.setViewportSize({ width: 1440, height: 900 })
    await openStablePage(page, foodMapProfilePath, '.fmp-exit-btn')

    await page.locator('.fmp-exit-btn').click()
    const dialog = page.getByRole('dialog', { name: '退出蹭饭地图' })
    await expect(dialog).toBeVisible()
    const confirm = dialog.getByRole('button', { name: '确认退出', exact: true })
    await expect(confirm).toBeFocused()
    expect(pageErrors).toEqual([])
  })

  test('空地址可用键盘逐级完成三段原生 select，且仅完整地址写回页面', async ({ page }) => {
    await installEmptyFoodMapProfileRoute(page)
    await page.setViewportSize({ width: 1440, height: 900 })
    await openStablePage(page, profileCenterPath, '.profile-center-shell')
    await page.locator('.sidebar [data-nav="foodmap"]').click()

    const selects = page.locator('.ym-address-select')
    await expect(selects).toHaveCount(3)
    const province = selects.nth(0)
    const city = selects.nth(1)
    const district = selects.nth(2)
    const summary = page.locator('.mp-result')
    const emptySummary = await summary.innerText()

    for (const select of [province, city, district]) {
      await expect(select.locator('option').first()).toBeDisabled()
      await expect(select.locator('option').first()).toHaveAttribute('value', '')
      await expect(select).toHaveValue('')
    }
    await expect(province).toBeEnabled()
    await expect(city).toBeDisabled()
    await expect(district).toBeDisabled()

    await province.focus()
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Tab')
    await expect(province).not.toHaveValue('')
    await expect(city).toBeEnabled()
    expect(await summary.innerText()).toBe(emptySummary)

    await city.focus()
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Tab')
    await expect(city).not.toHaveValue('')
    await expect(district).toBeEnabled()
    expect(await summary.innerText()).toBe(emptySummary)

    await district.focus()
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Tab')
    await expect(district).not.toHaveValue('')
    await expect(summary).not.toHaveText(emptySummary)
    await expect(summary).toContainText('北京')
  })

  test('蹭饭地图展示开关的 Space 和 Enter 每次都只翻转一次', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await openStablePage(page, profileCenterPath, '.profile-center-shell')
    await page.locator('.sidebar [data-nav="foodmap"]').click()

    const visibility = page.locator('.food-map-visibility-switch')
    const initialChecked = await visibility.getAttribute('aria-checked')
    expect(['true', 'false']).toContain(initialChecked)
    const toggledChecked = initialChecked === 'true' ? 'false' : 'true'

    await visibility.focus()
    await expect(visibility).toBeFocused()
    await page.keyboard.press('Space')
    await expect(visibility).toHaveAttribute('aria-checked', toggledChecked)

    await page.keyboard.press('Enter')
    await expect(visibility).toHaveAttribute('aria-checked', initialChecked!)
  })

  test('CITY 状态下禁用的地图选点按钮会拦截 Enter 和 Space', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await openStablePage(page, profileCenterPath, '.profile-center-shell')
    await page.locator('.sidebar [data-nav="foodmap"]').click()

    const cityPrecision = page.locator('[data-pane="foodmap"] .seg-btn').filter({ hasText: '城市级' })
    await cityPrecision.click()
    await expect(cityPrecision).toHaveAttribute('aria-pressed', 'true')

    const trigger = page.locator('#profile-map-picker-trigger')
    const dialog = page.locator('#profile-map-picker-dialog')
    const summary = page.locator('.mp-result')
    const citySummary = await summary.innerText()
    await expect(trigger).toHaveAttribute('aria-disabled', 'true')
    await expect(dialog).toBeHidden()

    for (const key of ['Enter', 'Space'] as const) {
      await trigger.focus()
      const focusable = await trigger.evaluate(element => document.activeElement === element)
      if (focusable) {
        await page.keyboard.press(key)
      }
      else {
        // Disabled native buttons cannot receive focus; dispatch is limited to this disabled guard.
        await trigger.dispatchEvent('keydown', {
          key: key === 'Space' ? ' ' : 'Enter',
          code: key,
          bubbles: true,
          cancelable: true,
        })
      }

      await expect(dialog).toBeHidden()
      await expect(cityPrecision).toHaveAttribute('aria-pressed', 'true')
      expect(await summary.innerText()).toBe(citySummary)
    }
  })

  test('地图选点弹层用 Enter 打开并完整约束 Tab、Shift+Tab、Escape 与焦点恢复', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await openStablePage(page, profileCenterPath, '.profile-center-shell')
    await page.locator('.sidebar [data-nav="foodmap"]').click()

    const precise = page.locator('[data-pane="foodmap"] .seg-btn').filter({ hasText: '精确标记点' })
    await precise.focus()
    await page.keyboard.press('Enter')

    const trigger = page.locator('#profile-map-picker-trigger')
    await trigger.focus()
    await page.keyboard.press('Enter')

    const dialog = page.locator('#profile-map-picker-dialog')
    const close = page.locator('#profile-map-picker-close')
    const lastAction = dialog.locator('.mm-action.primary')
    await expect(dialog).toBeVisible()
    await expect(close).toBeFocused()

    await page.keyboard.press('Shift+Tab')
    await expect(lastAction).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(close).toBeFocused()

    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
    await expect(trigger).toBeFocused()
  })

  test('公开预览可由 Enter 和 Space 打开，Escape 关闭后把焦点还给实际触发按钮', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await openStablePage(page, profileCenterPath, '.profile-center-shell')

    const trigger = page.locator('#profile-preview-trigger')
    await trigger.focus()
    await page.keyboard.press('Enter')

    const dialog = page.locator('#profile-preview-dialog')
    await expect(dialog).toBeVisible()
    await expect(page.locator('#profile-preview-close')).toBeFocused()
    await page.keyboard.press('Escape')

    await expect(dialog).toBeHidden()
    await expect(trigger).toBeFocused()

    await page.keyboard.press('Space')
    await expect(dialog).toBeVisible()
    await expect(page.locator('#profile-preview-close')).toBeFocused()
    await page.keyboard.press('Escape')

    await expect(dialog).toBeHidden()
    await expect(trigger).toBeFocused()
  })

  test('候选点确认后，定位拒绝和插件不支持都不丢失摘要、确认态或选中标记', async ({ page }) => {
    await installRejectedAmap(page)
    await page.setViewportSize({ width: 1440, height: 900 })
    await openStablePage(page, profileCenterPath, '.profile-center-shell')
    expect(await page.evaluate(() => {
      const testWindow = window as Window & {
        AMap?: { Geolocation?: unknown }
        __YM_RUNTIME_CONFIG__?: { amapEnabled?: unknown }
      }
      return {
        geolocationMockInstalled: typeof testWindow.AMap?.Geolocation === 'function',
        amapEnabled: testWindow.__YM_RUNTIME_CONFIG__?.amapEnabled,
      }
    })).toEqual({
      geolocationMockInstalled: true,
      amapEnabled: true,
    })
    await page.locator('.sidebar [data-nav="foodmap"]').click()

    const precise = page.locator('[data-pane="foodmap"] .seg-btn').filter({ hasText: '精确标记点' })
    await precise.focus()
    await page.keyboard.press('Enter')

    const mapTrigger = page.locator('#profile-map-picker-trigger')
    await mapTrigger.focus()
    await page.keyboard.press('Enter')
    const dialog = page.locator('#profile-map-picker-dialog')
    await expect(dialog).toBeVisible()
    await dialog.locator('.precise-marker-label input').fill('键盘候选点')

    const marker = dialog.locator('.controlled-marker-option').first()
    await marker.focus()
    await page.keyboard.press('Enter')
    await expect(marker).toHaveAttribute('aria-checked', 'true')

    const confirm = dialog.locator('.mm-action.primary')
    await confirm.focus()
    await page.keyboard.press('Enter')
    await expect(dialog).toBeHidden()

    const summary = page.locator('.mp-result')
    const confirmedSummary = await summary.innerText()
    expect(confirmedSummary).toContain('本次候选')
    expect(confirmedSummary).toContain('已确认')

    const locate = page.locator('.locate-btn')
    await locate.focus()
    await page.keyboard.press('Enter')
    await expect(page.locator('.location-assist-note.error')).toContainText('未授权定位')
    expect(await summary.innerText()).toBe(confirmedSummary)

    await mapTrigger.focus()
    await page.keyboard.press('Enter')
    await expect(dialog).toBeVisible()
    await expect(dialog.locator('.controlled-marker-option').first()).toHaveAttribute('aria-checked', 'true')
    await page.keyboard.press('Escape')

    await page.evaluate(() => {
      const amap = (window as Window & { AMap?: { Geolocation?: unknown } }).AMap
      if (amap) amap.Geolocation = undefined
    })
    await locate.focus()
    await page.keyboard.press('Enter')
    await expect(page.locator('.location-assist-note.error')).toContainText('定位失败')
    expect(await summary.innerText()).toBe(confirmedSummary)

    await mapTrigger.focus()
    await page.keyboard.press('Enter')
    await expect(dialog.locator('.controlled-marker-option').first()).toHaveAttribute('aria-checked', 'true')
  })
})

test.describe('关键界面计算样式对比度防线', () => {
  test.beforeEach(async ({ page }) => {
    await installVisualApiRoutes(page)
  })

  /**
   * 在真实浏览器里取元素计算样式的前景色与逐层合成背景色并返回 WCAG 对比度。
   * 渐变或全透明层落空时以纸面色 #fffdf8 兜底——这是本站最浅背景，最深渐变
   * 合成的下界已由 src 侧基于源码解析的对比度单测覆盖。
   */
  async function computedContrast(page: Page, selector: string): Promise<number> {
    return page.locator(selector).first().evaluate((element) => {
      interface ParsedColor { red: number; green: number; blue: number; alpha: number }
      const parseColor = (value: string): ParsedColor | null => {
        const match = value.match(/rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\)/u)
        if (!match) return null
        return {
          red: Number(match[1]),
          green: Number(match[2]),
          blue: Number(match[3]),
          alpha: match[4] === undefined ? 1 : Number(match[4]),
        }
      }
      const layers: ParsedColor[] = []
      let node: Element | null = element
      while (node) {
        const parsed = parseColor(getComputedStyle(node).backgroundColor)
        if (parsed && parsed.alpha > 0) {
          layers.push(parsed)
          if (parsed.alpha >= 1) break
        }
        node = node.parentElement
      }
      let composite = { red: 255, green: 253, blue: 248 }
      for (let index = layers.length - 1; index >= 0; index -= 1) {
        const layer = layers[index]
        composite = {
          red: layer.alpha * layer.red + (1 - layer.alpha) * composite.red,
          green: layer.alpha * layer.green + (1 - layer.alpha) * composite.green,
          blue: layer.alpha * layer.blue + (1 - layer.alpha) * composite.blue,
        }
      }
      const foreground = parseColor(getComputedStyle(element).color)
      if (!foreground) return 0
      const luminance = (color: { red: number; green: number; blue: number }) => {
        const linear = (channel: number) => {
          const scaled = channel / 255
          return scaled <= 0.04045 ? scaled / 12.92 : ((scaled + 0.055) / 1.055) ** 2.4
        }
        return 0.2126 * linear(color.red) + 0.7152 * linear(color.green) + 0.0722 * linear(color.blue)
      }
      const lighter = Math.max(luminance(foreground), luminance(composite))
      const darker = Math.min(luminance(foreground), luminance(composite))
      return (lighter + 0.05) / (darker + 0.05)
    })
  }

  test('个人中心蹭饭链路与公开预览的文本计算对比度不低于 4.5:1', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await openStablePage(page, profileCenterPath, '.profile-center-shell')
    await page.locator('.sidebar [data-nav="foodmap"]').click()
    await expect(page.locator('[data-pane="foodmap"]')).toBeVisible()

    const requiredSelectors = ['.tag-opt.on', '[data-pane="foodmap"] .vis-hint.on', '.topbar .tb-btn.ghost']
    for (const selector of requiredSelectors) {
      await expect(page.locator(selector).first()).toBeVisible()
      expect(await computedContrast(page, selector), selector).toBeGreaterThanOrEqual(4.5)
    }
    const optionalSelectors = ['.locate-btn', '.ft-val', '.ci-vis.on']
    for (const selector of optionalSelectors) {
      if (await page.locator(selector).count()) {
        expect(await computedContrast(page, selector), selector).toBeGreaterThanOrEqual(4.5)
      }
    }

    await page.locator('.topbar .tb-btn.ghost').click()
    await expect(page.locator('.preview-frame .public-hero')).toBeVisible()
    for (const selector of ['.preview-frame .stamp-open', '.preview-frame .tag']) {
      await expect(page.locator(selector).first()).toBeVisible()
      expect(await computedContrast(page, selector), selector).toBeGreaterThanOrEqual(4.5)
    }
  })

  test('统一焦点环在头像上传按钮的真实背景上不低于 3:1', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await openStablePage(page, profileCenterPath, '.profile-center-shell')

    const button = page.locator('.avatar-upload-button')
    await expect(button).toBeVisible()
    const ratio = await button.evaluate((element) => {
      const parseColor = (value: string) => {
        const match = value.match(/rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\)/u)
        if (!match) return null
        return {
          red: Number(match[1]),
          green: Number(match[2]),
          blue: Number(match[3]),
          alpha: match[4] === undefined ? 1 : Number(match[4]),
        }
      }
      const ringValue = getComputedStyle(element).getPropertyValue('--ym-focus-ring').trim()
      const hexMatch = ringValue.match(/^#([0-9a-f]{6})$/iu)
      const ring = hexMatch
        ? {
            red: Number.parseInt(hexMatch[1].slice(0, 2), 16),
            green: Number.parseInt(hexMatch[1].slice(2, 4), 16),
            blue: Number.parseInt(hexMatch[1].slice(4, 6), 16),
            alpha: 1,
          }
        : parseColor(ringValue)
      if (!ring || ring.alpha < 1) return 0
      const layers: Array<{ red: number; green: number; blue: number; alpha: number }> = []
      let node: Element | null = element
      while (node) {
        const parsed = parseColor(getComputedStyle(node).backgroundColor)
        if (parsed && parsed.alpha > 0) {
          layers.push(parsed)
          if (parsed.alpha >= 1) break
        }
        node = node.parentElement
      }
      let composite = { red: 255, green: 253, blue: 248 }
      for (let index = layers.length - 1; index >= 0; index -= 1) {
        const layer = layers[index]
        composite = {
          red: layer.alpha * layer.red + (1 - layer.alpha) * composite.red,
          green: layer.alpha * layer.green + (1 - layer.alpha) * composite.green,
          blue: layer.alpha * layer.blue + (1 - layer.alpha) * composite.blue,
        }
      }
      const luminance = (color: { red: number; green: number; blue: number }) => {
        const linear = (channel: number) => {
          const scaled = channel / 255
          return scaled <= 0.04045 ? scaled / 12.92 : ((scaled + 0.055) / 1.055) ** 2.4
        }
        return 0.2126 * linear(color.red) + 0.7152 * linear(color.green) + 0.0722 * linear(color.blue)
      }
      const lighter = Math.max(luminance(ring), luminance(composite))
      const darker = Math.min(luminance(ring), luminance(composite))
      return (lighter + 0.05) / (darker + 0.05)
    })
    expect(ratio).toBeGreaterThanOrEqual(3)

    const outline = await button.evaluate((element) => {
      element.focus()
      const style = getComputedStyle(element)
      return { style: style.outlineStyle, color: style.outlineColor }
    })
    expect(outline.color).not.toBe('rgba(139, 94, 60, 0.3)')
    if (outline.style !== 'none') {
      expect(outline.style).toBe('solid')
    }
  })
})
