import { expect, test } from '@playwright/test'
import {
  assertPageFixtureDeviceContract,
  contrastRatio,
  loginForReleaseSmoke,
  waitForApi,
} from './support/release-smoke'
import { expectedRuntimeDeviceContract } from './release-smoke-matrix'

test('关键页面运行时无障碍抽查', async ({ page }, testInfo) => {
  await assertPageFixtureDeviceContract(page, testInfo)
  await page.goto('/#/pages/auth/index?view=login')

  const email = page.locator('.auth-card:visible uni-input[aria-label="登录邮箱"] input[aria-label="登录邮箱"]')
  const password = page.locator('.auth-card:visible uni-input[aria-label="密码"] input[aria-label="密码"]')
  await expect(email).toBeVisible()
  await expect(password).toBeVisible()
  await page.locator('.auth-card:visible .ym-btn.primary').click()
  await expect(page.locator('#login-email-error[role="alert"][aria-live="polite"]'))
    .toHaveText('请输入邮箱')
  await expect(page.locator('#login-password-error[role="alert"][aria-live="polite"]'))
    .toHaveText('请输入密码')
  await expect(email).toHaveAttribute('aria-invalid', 'true')
  await expect(password).toHaveAttribute('aria-invalid', 'true')
  await email.focus()
  await expect(email).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(password).toBeFocused()

  const contrast = await page.locator('.auth-card:visible .ym-btn.primary').evaluate((element) => {
    const style = getComputedStyle(element)
    return { color: style.color, background: style.backgroundColor }
  })
  expect(contrastRatio(contrast.color, contrast.background)).toBeGreaterThanOrEqual(4.5)

  await loginForReleaseSmoke(page)
  const adminResponse = waitForApi(page, '/api/v1/admin/users')
  await page.goto('/#/pages/admin/index')
  expect((await adminResponse).status()).toBe(200)

  await page.locator('#user-status').selectOption('ACTIVE')
  const activeUsersResponse = waitForApi(page, '/api/v1/admin/users')
  await page.locator('#admin-panel-users .filter-rail .primary-button').click()
  expect((await activeUsersResponse).status()).toBe(200)
  const trigger = page.locator('article.record-card .action-button.danger').first()
  await expect(trigger).toBeVisible()
  await trigger.click()
  const dialog = page.getByRole('dialog', { name: /确认停用/u })
  await expect(dialog).toBeVisible()
  await expect(dialog.locator('#governance-confirm')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(trigger).toBeFocused()

  const device = expectedRuntimeDeviceContract(testInfo.project.name)
  await page.setViewportSize({ width: device.isMobile ? 375 : 720, height: 900 })
  const profileResponse = waitForApi(page, '/api/v1/users/me')
  await page.goto('/#/pages/profile/index?tab=info')
  expect((await profileResponse).status()).toBe(200)
  await expect(page.locator('[data-pane="info"]')).toBeVisible()
  const reflow = await page.evaluate(() => ({
    clientWidth: document.documentElement.clientWidth,
    scrollWidth: document.documentElement.scrollWidth,
    sidebarDisplay: getComputedStyle(document.querySelector('.sidebar') as Element).display,
    mobileNavDisplay: getComputedStyle(document.querySelector('.mobile-nav') as Element).display,
  }))
  expect(reflow.scrollWidth).toBeLessThanOrEqual(reflow.clientWidth + 1)
  expect(reflow.sidebarDisplay).toBe('none')
  expect(reflow.mobileNavDisplay).not.toBe('none')
})
