import { expect, test, type Page } from '@playwright/test'
import { VISUAL_MEMBER_ID, installVisualApiRoutes } from './fixtures/api-routes'

const profileCenterPath = '/#/pages/profile/index'
const publicProfilePath = `/#/pages/profile/public?userId=${VISUAL_MEMBER_ID}&preview=1`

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
      .tweaks,
      .tg-fab {
        display: none !important;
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

  test('个人中心蹭饭资料使用定制地址级联选择器', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await openStablePage(page, profileCenterPath, '.profile-center-shell')

    await page.locator('[data-nav="foodmap"]').first().click()
    await expect(page.locator('.ym-address-cascade')).toBeVisible()
    await expect(page.locator('[data-pane="foodmap"]')).toHaveScreenshot('profile-center-foodmap-address.png')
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
})
