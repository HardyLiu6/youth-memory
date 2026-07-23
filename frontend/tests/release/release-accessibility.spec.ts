import { expect, test } from '@playwright/test'
import {
  assertPageFixtureDeviceContract,
  contrastRatio,
  loginForReleaseSmoke,
  waitForApi,
} from './support/release-smoke'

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
  await expect(dialog.locator('#governance-reason textarea')).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(dialog.locator('#governance-cancel')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(trigger).toBeFocused()

  const profileResponse = waitForApi(page, '/api/v1/users/me')
  await page.goto('/#/pages/profile/index?tab=info')
  expect((await profileResponse).status()).toBe(200)
  await expect(page.locator('[data-pane="info"]')).toBeVisible()
  const reflow = await page.evaluate(async () => {
    const isVisible = (element: HTMLElement) => {
      const style = getComputedStyle(element)
      const rect = element.getBoundingClientRect()
      return style.display !== 'none' && style.visibility !== 'hidden'
        && Number(style.opacity) !== 0 && rect.width > 0 && rect.height > 0
    }
    const hasDirectText = (element: HTMLElement) => Array.from(element.childNodes)
      .some(node => node.nodeType === Node.TEXT_NODE && Boolean(node.textContent?.trim()))
    const visibleTextElements = Array.from(document.body.querySelectorAll<HTMLElement>('*'))
      .filter(element => isVisible(element) && (
        hasDirectText(element) || element.matches('input, textarea, select, button')
      ))
      .map(element => ({
        element,
        fontSize: Number.parseFloat(getComputedStyle(element).fontSize),
      }))
      .filter(item => Number.isFinite(item.fontSize) && item.fontSize > 0)
    const findTextCarrier = (selector: string, text?: string) => visibleTextElements.find(({ element }) => (
      (element.matches(selector) || element.closest(selector) !== null)
      && (!text || element.textContent?.trim() === text)
    )) ?? null
    const representatives = [
      findTextCarrier('[data-nav="foodmap"]', '蹭饭资料'),
      findTextCarrier('.mh-tt'),
      findTextCarrier('.fg-label'),
      findTextCarrier('.tb-btn.primary'),
    ].filter((item): item is { element: HTMLElement; fontSize: number } => item !== null)
    const representativeBefore = representatives.map(({ element, fontSize }) => ({
      marker: element.textContent?.trim() || element.getAttribute('aria-label') || element.className,
      fontSize,
    }))

    for (const { element, fontSize } of visibleTextElements) {
      element.style.setProperty('font-size', `${fontSize * 2}px`, 'important')
    }
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))

    return {
      clientWidth: document.documentElement.clientWidth,
      scrollWidth: document.documentElement.scrollWidth,
      resizedCount: visibleTextElements.length,
      representativeBefore,
      representativeAfter: representatives.map(({ element }) => ({
        marker: element.textContent?.trim() || element.getAttribute('aria-label') || element.className,
        fontSize: Number.parseFloat(getComputedStyle(element).fontSize),
      })),
    }
  })
  expect(reflow.resizedCount).toBeGreaterThan(20)
  expect(reflow.representativeBefore.length).toBe(4)
  expect(reflow.representativeAfter).toHaveLength(reflow.representativeBefore.length)
  for (const [index, before] of reflow.representativeBefore.entries()) {
    expect(reflow.representativeAfter[index]?.marker).toBe(before.marker)
    expect(reflow.representativeAfter[index]?.fontSize).toBeCloseTo(before.fontSize * 2, 5)
  }
  expect(reflow.scrollWidth).toBeLessThanOrEqual(reflow.clientWidth + 1)

  const foodMapTab = page.locator('[data-nav="foodmap"]:visible').first()
  await expect(foodMapTab).toBeVisible()
  await expect(foodMapTab).toContainText('蹭饭资料')
  await foodMapTab.click()
  await expect(page.locator('[data-pane="foodmap"]')).toBeVisible()
  await expect(page.locator('.tb-btn.primary')).toBeVisible()
  await expect(page.locator('.tb-btn.primary')).toBeEnabled()
})
