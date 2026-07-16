import { expect, test, type BrowserContext, type Page, type Response } from '@playwright/test'
import {
  apiResponse,
  closeContexts,
  createActiveMember,
  observed,
  type ActiveMemberSession,
} from './support/real-admission'

type UnknownRecord = Record<string, unknown>

const DIRECTORY_PATH = '/#/pages/classmates/index'
const PROFILE_PATH = '/#/pages/profile/index?tab=info'
const SETTINGS_VISIBILITY_PATH = '/#/pages/settings/index?section=visibility'

const contactEditLabels = ['微信', 'QQ', '电话', '邮箱', '微博', '小红书', '抖音', '其他'] as const
const contactPublicLabels = ['微信', 'QQ', '手机', '邮箱', '微博', '小红书', '抖音', '其他'] as const

function record(value: unknown): UnknownRecord | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as UnknownRecord
    : null
}

async function directoryResult(
  response: Response,
  nickname: string,
  loginEmailAbsentFromValue: (value: unknown) => boolean,
) {
  const envelope = record(await response.json())
  const data = record(envelope?.data)
  const rawItems = data?.items
  const items = Array.isArray(rawItems) ? rawItems : []
  return {
    targetCount: items.filter((item) => record(item)?.nickname === nickname).length,
    totalIsNonNegative: typeof data?.total === 'number' && data.total >= 0,
    loginEmailAbsent: loginEmailAbsentFromValue(envelope),
  }
}

async function searchDirectory(
  page: Page,
  nickname: string,
  loginEmailAbsentFromValue: (value: unknown) => boolean,
) {
  const input = page.locator('.cl-search .cl-input input')
  await input.fill(nickname)
  const responsePromise = apiResponse(page, '/api/v1/users', 'GET')
  await page.locator('.cl-search .search-action').click({ timeout: 10_000 })
  const response = await responsePromise
  expect(response.status()).toBe(200)
  return directoryResult(response, nickname, loginEmailAbsentFromValue)
}

async function setDirectoryVisibility(
  page: Page,
  enabled: boolean,
  onServerUpdated?: () => void,
) {
  const initialProfileResponse = apiResponse(page, '/api/v1/users/me', 'GET')
  if (page.url().includes(SETTINGS_VISIBILITY_PATH.slice(1))) {
    await page.reload()
  } else {
    await page.goto(SETTINGS_VISIBILITY_PATH)
  }
  expect((await initialProfileResponse).status()).toBe(200)
  const directorySwitch = page.getByRole('switch', { name: '出现在同学录' })
  await expect(directorySwitch).toHaveAttribute('aria-checked', String(!enabled))
  const updateResponse = apiResponse(page, '/api/v1/users/me', 'PUT')
  await directorySwitch.click({ timeout: 10_000 })
  expect((await updateResponse).status()).toBe(200)
  onServerUpdated?.()
  await expect(directorySwitch).toHaveAttribute('aria-checked', String(enabled))
  const reloadResponse = apiResponse(page, '/api/v1/users/me', 'GET')
  await page.reload()
  expect((await reloadResponse).status()).toBe(200)
  await expect(page.getByRole('switch', { name: '出现在同学录' })).toHaveAttribute(
    'aria-checked',
    String(enabled),
  )
}

test('真实后端完成默认隐藏、资料联系方式、同学录查看与关闭展示闭环', async ({ browser }) => {
  test.setTimeout(160_000)
  const contexts: BrowserContext[] = []
  let session: ActiveMemberSession | null = null
  let directoryEnabled = false

  try {
    session = await createActiveMember(browser)
    contexts.push(session.adminContext, session.memberContext)
    const { adminPage: viewerPage, memberPage, memberNickname, uniqueSuffix } = session

    const initialDirectoryResponse = apiResponse(viewerPage, '/api/v1/users', 'GET')
    await viewerPage.goto(DIRECTORY_PATH)
    expect((await initialDirectoryResponse).status()).toBe(200)
    const hiddenResult = await searchDirectory(
      viewerPage,
      memberNickname,
      session.loginEmailAbsentFromValue,
    )
    expect(hiddenResult.totalIsNonNegative).toBe(true)
    expect(hiddenResult.targetCount).toBe(0)
    expect(hiddenResult.loginEmailAbsent).toBe(true)
    await expect(viewerPage.locator('.cl-grid .cl-card').filter({ hasText: memberNickname })).toHaveCount(0)

    const loadProfileResponse = apiResponse(memberPage, '/api/v1/users/me', 'GET')
    await memberPage.goto(PROFILE_PATH)
    expect((await loadProfileResponse).status()).toBe(200)
    await memberPage.locator('[data-nav="info"]').first().click({ timeout: 10_000 })
    const infoPane = memberPage.locator('[data-pane="info"]')
    const profileInputs = infoPane.locator('.fg-input input')
    await expect(profileInputs).toHaveCount(5)
    await profileInputs.nth(0).fill(`档案${uniqueSuffix}`)
    await profileInputs.nth(1).fill(`姓名${uniqueSuffix}`)
    await profileInputs.nth(2).fill('2027')
    await profileInputs.nth(3).fill(`班级${uniqueSuffix}`)
    await profileInputs.nth(4).fill(`专业${uniqueSuffix}`)
    await infoPane.locator('.fg-textarea textarea').fill(`近况${uniqueSuffix}`)
    const realNameSwitch = infoPane.locator('.fg-with-switch .switch')
    if (!(await realNameSwitch.evaluate(element => element.classList.contains('on')))) {
      await realNameSwitch.click({ timeout: 10_000 })
    }

    await memberPage.locator('[data-nav="contact"]').first().click({ timeout: 10_000 })
    const contactPane = memberPage.locator('[data-pane="contact"]')
    await expect(contactPane.locator('.contact-item')).toHaveCount(0)
    const contactValues = [
      `wx_${uniqueSuffix}`,
      `9${Date.now().toString().slice(-8)}`,
      `139${Date.now().toString().slice(-8)}`,
      `contact-${uniqueSuffix}@example.net`,
      `wb_${uniqueSuffix}`,
      `xhs_${uniqueSuffix}`,
      `dy_${uniqueSuffix}`,
      `other_${uniqueSuffix}`,
    ]
    for (const [index, label] of contactEditLabels.entries()) {
      await contactPane.locator('.add-contact').click({ timeout: 10_000 })
      await contactPane.locator('.contact-type-option').filter({ hasText: label }).click({ timeout: 10_000 })
      const item = contactPane.locator('.contact-item').filter({ hasText: label })
      await expect(item).toHaveCount(1)
      await item.locator('.fg-input input').fill(contactValues[index])
      await item.locator('.switch').click({ timeout: 10_000 })
      await expect(item.locator('.ci-vis')).toHaveText('已公开')
    }

    const profileUpdateResponse = apiResponse(memberPage, '/api/v1/users/me', 'PUT')
    const contactsUpdateResponse = apiResponse(memberPage, '/api/v1/users/me/contacts', 'PUT')
    await memberPage.locator('.tb-btn.primary').click({ timeout: 10_000 })
    expect((await profileUpdateResponse).status()).toBe(200)
    expect((await contactsUpdateResponse).status()).toBe(200)

    const persistedProfileResponse = apiResponse(memberPage, '/api/v1/users/me', 'GET')
    await memberPage.reload()
    expect((await persistedProfileResponse).status()).toBe(200)
    await memberPage.locator('[data-nav="info"]').first().click({ timeout: 10_000 })
    const persistedInputs = memberPage.locator('[data-pane="info"] .fg-input input')
    await expect(persistedInputs.nth(0)).toHaveValue(`档案${uniqueSuffix}`)
    await expect(persistedInputs.nth(1)).toHaveValue(`姓名${uniqueSuffix}`)
    await expect(persistedInputs.nth(2)).toHaveValue('2027')
    await expect(persistedInputs.nth(3)).toHaveValue(`班级${uniqueSuffix}`)
    await expect(persistedInputs.nth(4)).toHaveValue(`专业${uniqueSuffix}`)
    await expect(memberPage.locator('[data-pane="info"] .fg-textarea textarea')).toHaveValue(`近况${uniqueSuffix}`)
    await expect(memberPage.locator('[data-pane="info"] .fg-with-switch .switch')).toHaveClass(/\bon\b/)

    await setDirectoryVisibility(memberPage, true, () => {
      directoryEnabled = true
    })

    await viewerPage.goto(DIRECTORY_PATH)
    const visibleResult = await searchDirectory(
      viewerPage,
      `档案${uniqueSuffix}`,
      session.loginEmailAbsentFromValue,
    )
    expect(visibleResult.totalIsNonNegative).toBe(true)
    expect(visibleResult.targetCount).toBe(1)
    expect(visibleResult.loginEmailAbsent).toBe(true)
    const memberCard = viewerPage.locator('.cl-grid .cl-card').filter({ hasText: `档案${uniqueSuffix}` })
    await expect(memberCard).toHaveCount(1)
    expect(await session.loginEmailAbsentFrom(viewerPage)).toBe(true)
    await memberCard.click({ timeout: 10_000 })
    await expect(viewerPage).toHaveURL(/#\/pages\/profile\/public\?userId=/)
    await expect(viewerPage.getByText('联系方式', { exact: true }).first()).toBeVisible()
    expect(await session.loginEmailAbsentFrom(viewerPage)).toBe(true)

    await viewerPage.locator('.public-tab').filter({ hasText: '联系方式' }).click({ timeout: 10_000 })
    const contactRows = viewerPage.locator('.contact-list .contact-row')
    await expect(contactRows).toHaveCount(8)
    for (const label of contactPublicLabels) {
      const row = contactRows.filter({ hasText: label })
      await expect(row).toHaveCount(1)
      expect((await row.locator('.contact-value').innerText()).includes('*')).toBe(true)
    }
    expect(await session.loginEmailAbsentFrom(viewerPage)).toBe(true)

    const wechatRow = contactRows.filter({ hasText: '微信' })
    const revealResponsePromise = apiResponse(
      viewerPage,
      /^\/api\/v1\/users\/[^/]+\/contacts\/reveal$/,
      'POST',
    )
    await wechatRow.locator('.reveal-btn').click({ timeout: 10_000 })
    const revealResponse = await revealResponsePromise
    expect(revealResponse.status()).toBe(200)
    const revealRequestBody = record(revealResponse.request().postDataJSON())
    expect(revealRequestBody?.contactType === 'WECHAT').toBe(true)
    await expect(wechatRow.locator('.reveal-btn')).toHaveText(/^(59|60)s$/)
    const revealedWechat = await wechatRow.locator('.contact-value').innerText()
    expect(revealedWechat.includes('*')).toBe(false)
    expect(revealedWechat === contactValues[0]).toBe(true)
    const revealDisplayedAt = performance.now()

    let recoveryElapsedMs = 0
    await expect.poll(
      async () => {
        const recovered = (await wechatRow.locator('.contact-value').innerText()).includes('*')
          && (await wechatRow.locator('.reveal-btn').innerText()) === '查看明文'
        if (recovered) recoveryElapsedMs = performance.now() - revealDisplayedAt
        return recovered
      },
      { timeout: 65_000, intervals: [1_000] },
    ).toBe(true)
    // 从确认明文已渲染后计时，允许观察动作和 1 秒计时器边界约 2 秒误差，同时拒绝明显提前恢复。
    expect(recoveryElapsedMs).toBeGreaterThanOrEqual(58_000)
    expect(recoveryElapsedMs).toBeLessThanOrEqual(65_000)

    await setDirectoryVisibility(memberPage, false, () => {
      directoryEnabled = false
    })
    await viewerPage.goto(DIRECTORY_PATH)
    const removedResult = await searchDirectory(
      viewerPage,
      `档案${uniqueSuffix}`,
      session.loginEmailAbsentFromValue,
    )
    expect(removedResult.targetCount).toBe(0)
    expect(removedResult.loginEmailAbsent).toBe(true)
    await expect(viewerPage.locator('.cl-grid .cl-card').filter({ hasText: `档案${uniqueSuffix}` })).toHaveCount(0)

    expect(observed(session.memberApi, '/api/v1/users/me', 200, 'GET')).toBe(true)
    expect(observed(session.memberApi, '/api/v1/users/me', 200, 'PUT')).toBe(true)
    expect(observed(session.memberApi, '/api/v1/users/me/contacts', 200, 'PUT')).toBe(true)
    expect(observed(session.adminApi, '/api/v1/users', 200, 'GET')).toBe(true)
    expect(observed(session.adminApi, /^\/api\/v1\/users\/[^/]+$/, 200, 'GET')).toBe(true)
    expect(observed(session.adminApi, /^\/api\/v1\/users\/[^/]+\/contacts\/reveal$/, 200, 'POST')).toBe(true)
  } finally {
    if (directoryEnabled && session && !session.memberPage.isClosed()) {
      try {
        await setDirectoryVisibility(session.memberPage, false)
      } catch {
        // 清理失败不能覆盖原始测试结果；合成数据只运行在可重置环境。
      }
    }
    await closeContexts(contexts)
  }
})
