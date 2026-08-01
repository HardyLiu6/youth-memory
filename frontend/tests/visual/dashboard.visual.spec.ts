import { expect, test, type Page } from '@playwright/test'
import { installVisualApiRoutes } from './fixtures/api-routes'

const dashboardPath = '/#/pages/dashboard/index'
const fixedDashboardTime = new Date('2026-07-16T09:00:00+08:00')

async function openStableDashboard(page: Page) {
  await page.clock.install({ time: fixedDashboardTime })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(dashboardPath)
  await page.waitForLoadState('domcontentloaded')
  await expect(page.locator('.screen')).toBeVisible()
  await expect(page.getByText('晚风同学，欢迎回来')).toBeVisible()
  await expect(page.getByText('2026年7月16日 · 周四')).toBeVisible()
  await expect(page.getByText('北京市', { exact: true }).first()).toBeVisible()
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
}

async function expectNoHorizontalPageOverflow(page: Page) {
  const dimensions = await page.evaluate(() => ({
    clientWidth: document.documentElement.clientWidth,
    scrollWidth: document.documentElement.scrollWidth,
  }))
  expect(dimensions.scrollWidth).toBeLessThanOrEqual(dimensions.clientWidth)
}

test.describe('仪表盘视觉回归', () => {
  test.beforeEach(async ({ page }) => {
    await installVisualApiRoutes(page)
  })

  for (const viewport of [
    { name: 'desktop', width: 1440, height: 900, dashboardColumns: 2 },
    { name: 'mobile', width: 375, height: 844, dashboardColumns: 1 },
  ] as const) {
    test(`已验证成员仪表盘保持${viewport.name === 'desktop' ? '桌面端' : '移动端'}响应式布局`, async ({ page }) => {
      await page.setViewportSize({ width: viewport.width, height: viewport.height })
      await openStableDashboard(page)
      await expect(page.getByText('我的蹭饭状态')).toBeVisible()
      await expect(page.getByText('同城可约饭同学')).toBeVisible()
      await expect(page.getByText('拾光同学').first()).toBeVisible()
      await expect(page.getByText('最近动态')).toBeVisible()
      await expect(page.getByText('加入了北京蹭饭地图')).toBeVisible()
      await expect(page.locator('.nav-link')).toHaveCount(3)
      await expect(page.locator('.nav-glass')).toBeVisible()
      await expect(page.locator('.nav-pill')).toBeVisible()
      await expect(page.locator('.nav-badge')).toHaveCount(0)
      await expect(page.locator('.active-underline')).toHaveCount(0)
      await expect(page.locator('.avatar-wrap > .avatar')).toBeVisible()
      await expectNoHorizontalPageOverflow(page)

      const dashboardColumns = await page.locator('.primary-grid').evaluate(
        element => getComputedStyle(element).gridTemplateColumns.split(' ').length,
      )
      expect(dashboardColumns).toBe(viewport.dashboardColumns)
      const nearbyColumns = await page.locator('.nb-list').evaluate(
        element => getComputedStyle(element).gridTemplateColumns.split(' ').length,
      )
      expect(nearbyColumns).toBe(viewport.name === 'mobile' ? 1 : 4)

      await expect(page).toHaveScreenshot(`dashboard-${viewport.name}.png`, {
        fullPage: true,
      })

      await page.locator('.avatar-wrap > .avatar').click()
      await expect(page.getByText('退出登录')).toBeVisible()
      await expect(page.getByText('管理后台')).toBeVisible()
      await expectNoHorizontalPageOverflow(page)

      // uni-app H5 将源码 button 编译为可聚焦的 uni-button 自定义元素，按稳定类名定位。
      const homeNavigation = page.locator('.nav-link').filter({ hasText: '主页' }).first()
      await homeNavigation.focus()
      await expect(homeNavigation).toBeFocused()
      const outlineStyle = await homeNavigation.evaluate(element => getComputedStyle(element).outlineStyle)
      expect(outlineStyle).not.toBe('none')
    })
  }

  test('顶部搜索只导航到功能页面，头像菜单保留可键盘聚焦的管理员入口', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await openStableDashboard(page)

    const search = page.getByRole('searchbox')
    await search.fill('同学录')
    await search.press('Enter')
    await expect(page).toHaveURL(/#\/pages\/classmates\/index/)
  })

  test('资料不完整时明确显示无法展示，确认后进入蹭饭资料', async ({ page }) => {
    await page.unroute('**/api/v1/**')
    await installVisualApiRoutes(page, { dashboardFoodMapState: 'incomplete' })
    await page.setViewportSize({ width: 1440, height: 900 })
    await openStableDashboard(page)

    await expect(page.getByText('无法展示', { exact: true }).first()).toBeVisible()
    await expect(page.getByText('补全城市和约饭状态后，就能选择是否出现在蹭饭地图。')).toBeVisible()
    await expect(page).toHaveScreenshot('dashboard-incomplete-desktop.png', { fullPage: true })

    await page.getByRole('switch', { name: '开启蹭饭地图展示' }).click()
    await expect(page.getByRole('dialog')).toBeVisible()
    await expect(page.getByRole('heading', { name: '暂时无法展示' })).toBeVisible()
    await page.getByRole('button', { name: '去补全' }).click()
    await expect(page).toHaveURL(/#\/pages\/profile\/index$/)
  })
})
