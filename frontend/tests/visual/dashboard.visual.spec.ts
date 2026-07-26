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
  await expect(page.getByText('早上好，同学')).toBeVisible()
  await expect(page.getByText('2026年7月16日 · 周四')).toBeVisible()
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
      await expect(page.getByText('已验证成员空间')).toBeVisible()
      await expect(page.getByText('公开由你决定')).toBeVisible()
      await expect(page.locator('.nav-link')).toHaveCount(3)
      await expect(page.locator('.avatar-wrap > .avatar')).toBeVisible()
      await expectNoHorizontalPageOverflow(page)

      const dashboardColumns = await page.locator('.dash-grid').evaluate(
        element => getComputedStyle(element).gridTemplateColumns.split(' ').length,
      )
      expect(dashboardColumns).toBe(viewport.dashboardColumns)

      await expect(page).toHaveScreenshot(`dashboard-${viewport.name}.png`, {
        fullPage: true,
      })

      await page.locator('.avatar-wrap > .avatar').click()
      await expect(page.getByText('退出登录')).toBeVisible()
    })
  }
})
