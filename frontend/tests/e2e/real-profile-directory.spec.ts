import { expect, test, type BrowserContext, type Page, type Response } from '@playwright/test'
import {
  apiResponse,
  closeContexts,
  createActiveMember,
  observed,
  type ActiveMemberSession,
} from './support/real-admission'
import {
  inspectDirectoryDetailRejection,
  inspectDirectoryPrivacyEnvelope,
} from './support/real-acceptance-evidence'
import { matchesExactApiRequest } from './support/real-governance'
import { pngAvatar } from './support/media-samples'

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
  envelope: unknown,
  nickname: string,
  loginEmailAbsentFromValue: (value: unknown) => boolean,
) {
  const responseEnvelope = record(envelope)
  const data = record(responseEnvelope?.data)
  const rawItems = data?.items
  const items = Array.isArray(rawItems) ? rawItems : []
  return {
    targetCount: items.filter((item) => record(item)?.nickname === nickname).length,
    totalIsNonNegative: typeof data?.total === 'number' && data.total >= 0,
    loginEmailAbsent: loginEmailAbsentFromValue(responseEnvelope),
  }
}

async function searchDirectory(
  page: Page,
  nickname: string,
  loginEmailAbsentFromValue: (value: unknown) => boolean,
) {
  const input = page.locator('.cl-search .cl-input input')
  await input.fill(nickname)
  const responsePromise = page.waitForResponse(response => matchesExactApiRequest(
    response.url(), response.request().method(), '/api/v1/users',
    { page: '1', pageSize: '20', keyword: nickname },
  ), { timeout: 15_000 })
  await page.locator('.cl-search .search-action').click({ timeout: 10_000 })
  const response = await responsePromise
  expect(response.status()).toBe(200)
  const envelope = await response.json()
  return {
    ...await directoryResult(envelope, nickname, loginEmailAbsentFromValue),
    envelope,
  }
}

async function requestDirectoryDetail(page: Page, userId: string): Promise<Response> {
  const path = `/api/v1/users/${userId}`
  const responsePromise = apiResponse(page, path, 'GET')
  const settled = await page.evaluate(async (targetId) => {
    const signal = AbortSignal.timeout(10_000)
    const modulePath = '/src/api/user.ts'
    const { userApi } = await import(/* @vite-ignore */ modulePath) as {
      userApi: { getDetail: (id: string) => Promise<unknown> }
    }
    return Promise.race([
      userApi.getDetail(targetId).then(() => true, () => true),
      new Promise<boolean>(resolve => signal.addEventListener('abort', () => resolve(false), { once: true })),
    ])
  }, userId)
  expect(settled).toBe(true)
  const response = await responsePromise
  expect({
    path: new URL(response.url()).pathname,
    method: response.request().method(),
  }).toEqual({ path, method: 'GET' })
  return response
}

async function queryDirectoryApi(page: Page, keyword: string): Promise<Response> {
  const responsePromise = page.waitForResponse(response => matchesExactApiRequest(
    response.url(), response.request().method(), '/api/v1/users',
    { page: '1', pageSize: '20', keyword },
  ), { timeout: 15_000 })
  const [response, settled] = await Promise.all([
    responsePromise,
    page.evaluate(async (searchKeyword) => {
      const signal = AbortSignal.timeout(10_000)
      const modulePath = '/src/api/user.ts'
      const { userApi } = await import(/* @vite-ignore */ modulePath) as {
        userApi: {
          listDirectory: (params: { page: number; pageSize: number; keyword: string }) => Promise<unknown>
        }
      }
      return Promise.race([
        userApi.listDirectory({ page: 1, pageSize: 20, keyword: searchKeyword })
          .then(() => true, () => true),
        new Promise<boolean>(resolve => signal.addEventListener('abort', () => resolve(false), { once: true })),
      ])
    }, keyword),
  ])
  expect(settled).toBe(true)
  const url = new URL(response.url())
  expect({
    status: response.status(),
    path: url.pathname,
    method: response.request().method(),
    query: {
      page: url.searchParams.get('page'),
      pageSize: url.searchParams.get('pageSize'),
      keyword: url.searchParams.get('keyword'),
    },
  }).toEqual({
    status: 200,
    path: '/api/v1/users',
    method: 'GET',
    query: { page: '1', pageSize: '20', keyword },
  })
  return response
}

async function uploadHiddenAvatar(page: Page): Promise<string> {
  await page.locator('[data-nav="card"]').first().click({ timeout: 10_000 })
  const uploadButton = page.getByRole('button', { name: '上传或替换头像' })
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    uploadButton.click(),
  ])
  const uploadResponse = apiResponse(page, '/api/v1/users/me/avatar', 'POST')
  const [, response] = await Promise.all([chooser.setFiles(await pngAvatar()), uploadResponse])
  expect(response.status()).toBe(200)
  const data = record(await envelopeData(response))
  const assetId = typeof data?.id === 'string' ? data.id : ''
  expect(/^[0-9a-f-]{36}$/i.test(assetId)).toBe(true)
  return assetId
}

async function envelopeData(response: Response): Promise<unknown> {
  return record(await response.json())?.data
}

async function dismissTweaks(page: Page): Promise<void> {
  const panel = page.locator('.tweaks')
  if (await panel.count() && !(await panel.evaluate(element => element.classList.contains('hidden')))) {
    await panel.locator('.tweaks-h .x').click({ timeout: 10_000 })
  }
  if (await panel.count()) await expect(panel).toHaveClass(/\bhidden\b/)
}

async function setDirectoryVisibility(
  page: Page,
  enabled: boolean,
) {
  const initialProfileResponse = apiResponse(page, '/api/v1/users/me', 'GET')
  if (page.url().includes(SETTINGS_VISIBILITY_PATH.slice(1))) {
    await page.reload()
  } else {
    await page.goto(SETTINGS_VISIBILITY_PATH)
  }
  expect((await initialProfileResponse).status()).toBe(200)
  const directorySwitch = page.getByRole('switch', { name: '出现在同学录' })
  if (await directorySwitch.getAttribute('aria-checked') !== String(enabled)) {
    const updateResponse = apiResponse(page, '/api/v1/users/me', 'PUT')
    await directorySwitch.click({ timeout: 10_000 })
    expect((await updateResponse).status()).toBe(200)
  }
  await expect(directorySwitch).toHaveAttribute('aria-checked', String(enabled))
  const reloadResponse = apiResponse(page, '/api/v1/users/me', 'GET')
  await page.reload()
  expect((await reloadResponse).status()).toBe(200)
  await expect(page.getByRole('switch', { name: '出现在同学录' })).toHaveAttribute(
    'aria-checked',
    String(enabled),
  )
}

async function closeProfilePrivacy(
  page: Page,
  contactValuesByLabel: Readonly<Record<string, string>> = {},
): Promise<void> {
  await page.goto('about:blank')
  const loadResponse = apiResponse(page, '/api/v1/users/me', 'GET')
  await page.goto(PROFILE_PATH)
  expect((await loadResponse).status()).toBe(200)
  await dismissTweaks(page)
  let changed = false
  await page.locator('[data-nav="info"]').first().click({ timeout: 10_000 })
  const realNameSwitch = page.locator('[data-pane="info"] .fg-with-switch .switch')
  if (await realNameSwitch.evaluate(element => element.classList.contains('on'))) {
    await realNameSwitch.click({ timeout: 10_000 })
    changed = true
  }
  const avatarSwitch = page.getByRole('switch', { name: '对同学展示头像' })
  if (await avatarSwitch.getAttribute('aria-checked') === 'true') {
    await avatarSwitch.click({ timeout: 10_000 })
    changed = true
  }
  await page.locator('[data-nav="contact"]').first().click({ timeout: 10_000 })
  const contacts = page.locator('[data-pane="contact"] .contact-item')
  for (let index = 0; index < await contacts.count(); index += 1) {
    const item = contacts.nth(index)
    if ((await item.locator('.ci-vis').innerText()).trim() === '已公开') {
      const label = (await item.locator('.ci-type-name').innerText()).trim()
      const plaintext = contactValuesByLabel[label]
      if (!plaintext) throw new Error('缺少已公开联系方式的清理值')
      await item.locator('.fg-input input').fill(plaintext)
      await item.locator('.switch').click({ timeout: 10_000 })
      changed = true
    }
  }
  if (changed) {
    const responses = Promise.all([
      apiResponse(page, '/api/v1/users/me', 'PUT'),
      apiResponse(page, '/api/v1/users/me/contacts', 'PUT'),
      apiResponse(page, '/api/v1/food-map/me', 'PUT'),
    ])
    await page.locator('.tb-btn.primary').click({ timeout: 10_000 })
    const [profileResponse, contactsResponse, foodMapResponse] = await responses
    expect(profileResponse.status()).toBe(200)
    expect(contactsResponse.status()).toBe(200)
    expect(foodMapResponse.status()).toBe(200)
  }
  await setDirectoryVisibility(page, false)
}

async function expectOwnPrivacyClosed(page: Page): Promise<void> {
  const responsePromise = apiResponse(page, '/api/v1/users/me', 'GET')
  await page.reload()
  const response = await responsePromise
  expect(response.status()).toBe(200)
  const data = record(await envelopeData(response))
  const rawContacts = data?.contacts
  const contacts = Array.isArray(rawContacts) ? rawContacts : []
  expect({
    directoryVisible: data?.directoryVisible,
    showRealName: data?.showRealName,
    showAvatar: data?.showAvatar,
    contactCount: contacts.length,
    everyContactHidden: contacts.every(contact => record(contact)?.visibleToActiveUsers === false),
  }).toEqual({
    directoryVisible: false,
    showRealName: false,
    showAvatar: false,
    contactCount: 8,
    everyContactHidden: true,
  })
}

test('真实后端完成默认隐藏、资料联系方式、同学录查看与关闭展示闭环', async ({ browser }) => {
  test.setTimeout(220_000)
  const contexts: BrowserContext[] = []
  let session: ActiveMemberSession | null = null
  let primaryError: unknown = null
  const cleanupErrors: unknown[] = []
  let runtimeProfileSecrets: string[] = []
  let runtimeContactsByLabel: Record<string, string> = {}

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
    await dismissTweaks(memberPage)
    const hiddenAvatarAssetId = await uploadHiddenAvatar(memberPage)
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
    await expect(realNameSwitch).not.toHaveClass(/\bon\b/)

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
    runtimeContactsByLabel = Object.fromEntries(
      contactPublicLabels.map((label, index) => [label, contactValues[index]]),
    )
    for (const [index, label] of contactEditLabels.entries()) {
      await contactPane.locator('.add-contact').click({ timeout: 10_000 })
      await contactPane.locator('.contact-type-option').filter({ hasText: label }).click({ timeout: 10_000 })
      const item = contactPane.locator('.contact-item').filter({ hasText: label })
      await expect(item).toHaveCount(1)
      await item.locator('.fg-input input').fill(contactValues[index])
      await expect(item.locator('.ci-vis')).toHaveText('未公开')
    }

    const initialSaveResponses = Promise.all([
      apiResponse(memberPage, '/api/v1/users/me', 'PUT'),
      apiResponse(memberPage, '/api/v1/users/me/contacts', 'PUT'),
      apiResponse(memberPage, '/api/v1/food-map/me', 'PUT'),
    ])
    await memberPage.locator('.tb-btn.primary').click({ timeout: 10_000 })
    const [profileUpdateResponse, contactsUpdateResponse, foodMapUpdateResponse] = await initialSaveResponses
    expect(profileUpdateResponse.status()).toBe(200)
    expect(contactsUpdateResponse.status()).toBe(200)
    expect(foodMapUpdateResponse.status()).toBe(200)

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
    await expect(memberPage.locator('[data-pane="info"] .fg-with-switch .switch')).not.toHaveClass(/\bon\b/)

    const hiddenProfileSecrets = [
      `姓名${uniqueSuffix}`,
      `班级${uniqueSuffix}`,
      `专业${uniqueSuffix}`,
      `近况${uniqueSuffix}`,
      hiddenAvatarAssetId,
      ...contactValues,
    ]
    runtimeProfileSecrets = hiddenProfileSecrets
    await viewerPage.goto(DIRECTORY_PATH)
    const populatedButHidden = await searchDirectory(
      viewerPage,
      `档案${uniqueSuffix}`,
      session.loginEmailAbsentFromValue,
    )
    expect(inspectDirectoryPrivacyEnvelope(
      populatedButHidden.envelope, 'page', session.memberId, hiddenProfileSecrets,
    )).toEqual({ safe: true, targetCount: 0 })
    const hiddenDetailResponse = await requestDirectoryDetail(viewerPage, session.memberId)
    expect(hiddenDetailResponse.status()).toBe(404)
    expect(inspectDirectoryDetailRejection(
      await hiddenDetailResponse.json(), hiddenProfileSecrets,
    )).toBe(true)

    await setDirectoryVisibility(memberPage, true)

    await viewerPage.goto(DIRECTORY_PATH)
    const fieldsStillHidden = await searchDirectory(
      viewerPage,
      `档案${uniqueSuffix}`,
      session.loginEmailAbsentFromValue,
    )
    expect(inspectDirectoryPrivacyEnvelope(
      fieldsStillHidden.envelope,
      'page',
      session.memberId,
      [`姓名${uniqueSuffix}`, hiddenAvatarAssetId, ...contactValues],
    )).toEqual({ safe: true, targetCount: 1 })
    const hiddenFieldsDetailResponse = await requestDirectoryDetail(viewerPage, session.memberId)
    expect(hiddenFieldsDetailResponse.status()).toBe(200)
    expect(inspectDirectoryPrivacyEnvelope(
      await hiddenFieldsDetailResponse.json(),
      'detail',
      session.memberId,
      [`姓名${uniqueSuffix}`, hiddenAvatarAssetId, ...contactValues],
    )).toEqual({ safe: true, targetCount: 1 })

    const hiddenRealNameResponse = await queryDirectoryApi(viewerPage, `姓名${uniqueSuffix}`)
    const hiddenRealNameEnvelope = await hiddenRealNameResponse.json()
    expect(inspectDirectoryPrivacyEnvelope(
      hiddenRealNameEnvelope,
      'page',
      session.memberId,
      [`姓名${uniqueSuffix}`, hiddenAvatarAssetId, ...contactValues],
    )).toEqual({ safe: true, targetCount: 0 })
    expect(session.loginEmailAbsentFromValue(hiddenRealNameEnvelope)).toBe(true)

    const republishProfileResponse = apiResponse(memberPage, '/api/v1/users/me', 'GET')
    await memberPage.goto(PROFILE_PATH)
    expect((await republishProfileResponse).status()).toBe(200)
    await dismissTweaks(memberPage)
    await memberPage.locator('[data-nav="info"]').first().click({ timeout: 10_000 })
    const publishRealNameSwitch = memberPage.locator('[data-pane="info"] .fg-with-switch .switch')
    await expect(publishRealNameSwitch).not.toHaveClass(/\bon\b/)
    await publishRealNameSwitch.click({ timeout: 10_000 })
    await expect(publishRealNameSwitch).toHaveClass(/\bon\b/)
    await memberPage.locator('[data-nav="contact"]').first().click({ timeout: 10_000 })
    const publishContactPane = memberPage.locator('[data-pane="contact"]')
    for (const [index, label] of contactPublicLabels.entries()) {
      const item = publishContactPane.locator('.contact-item').filter({ hasText: label })
      await item.locator('.fg-input input').fill(contactValues[index])
      await item.locator('.switch').click({ timeout: 10_000 })
      await expect(item.locator('.ci-vis')).toHaveText('已公开')
    }
    const publishResponses = Promise.all([
      apiResponse(memberPage, '/api/v1/users/me', 'PUT'),
      apiResponse(memberPage, '/api/v1/users/me/contacts', 'PUT'),
      apiResponse(memberPage, '/api/v1/food-map/me', 'PUT'),
    ])
    await memberPage.locator('.tb-btn.primary').click({ timeout: 10_000 })
    const [publishProfileUpdate, publishContactsUpdate, publishFoodMapUpdate] = await publishResponses
    expect(publishProfileUpdate.status()).toBe(200)
    expect(publishContactsUpdate.status()).toBe(200)
    expect(publishFoodMapUpdate.status()).toBe(200)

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
      `/api/v1/users/${session.memberId}/contacts/reveal`,
      'POST',
    )
    const revealRequestedAt = performance.now()
    await wechatRow.locator('.reveal-btn').click({ timeout: 10_000 })
    const revealResponse = await revealResponsePromise
    expect(revealResponse.status()).toBe(200)
    const revealRequestBody = record(revealResponse.request().postDataJSON())
    expect(revealRequestBody?.contactType === 'WECHAT').toBe(true)
    await expect(wechatRow.locator('.reveal-btn')).toHaveText(/^(59|60)s$/)
    const revealedWechat = await wechatRow.locator('.contact-value').innerText()
    expect(revealedWechat.includes('*')).toBe(false)
    expect(revealedWechat === contactValues[0]).toBe(true)

    let recoveryElapsedMs = 0
    await expect.poll(
      async () => {
        const recovered = (await wechatRow.locator('.contact-value').innerText()).includes('*')
          && (await wechatRow.locator('.reveal-btn').innerText()) === '查看明文'
        if (recovered) recoveryElapsedMs = performance.now() - revealRequestedAt
        return recovered
      },
      { timeout: 65_000, intervals: [1_000] },
    ).toBe(true)
    // 从用户发起查看动作计时，覆盖请求与渲染开销，并允许 1 秒轮询边界约 2 秒误差。
    expect(recoveryElapsedMs).toBeGreaterThanOrEqual(58_000)
    expect(recoveryElapsedMs).toBeLessThanOrEqual(65_000)

    await closeProfilePrivacy(memberPage, runtimeContactsByLabel)
    await expectOwnPrivacyClosed(memberPage)
    await viewerPage.goto(DIRECTORY_PATH)
    const removedResult = await searchDirectory(
      viewerPage,
      `档案${uniqueSuffix}`,
      session.loginEmailAbsentFromValue,
    )
    expect(removedResult.targetCount).toBe(0)
    expect(removedResult.loginEmailAbsent).toBe(true)
    expect(inspectDirectoryPrivacyEnvelope(
      removedResult.envelope, 'page', session.memberId, runtimeProfileSecrets,
    )).toEqual({ safe: true, targetCount: 0 })
    await expect(viewerPage.locator('.cl-grid .cl-card').filter({ hasText: `档案${uniqueSuffix}` })).toHaveCount(0)
    const removedDetailResponse = await requestDirectoryDetail(viewerPage, session.memberId)
    expect(removedDetailResponse.status()).toBe(404)
    expect(inspectDirectoryDetailRejection(
      await removedDetailResponse.json(), runtimeProfileSecrets,
    )).toBe(true)

    expect(observed(session.memberApi, '/api/v1/users/me', 200, 'GET')).toBe(true)
    expect(observed(session.memberApi, '/api/v1/users/me', 200, 'PUT')).toBe(true)
    expect(observed(session.memberApi, '/api/v1/users/me/contacts', 200, 'PUT')).toBe(true)
    expect(observed(session.adminApi, '/api/v1/users', 200, 'GET')).toBe(true)
    expect(observed(session.adminApi, /^\/api\/v1\/users\/[^/]+$/, 200, 'GET')).toBe(true)
    expect(observed(session.adminApi, `/api/v1/users/${session.memberId}/contacts/reveal`, 200, 'POST')).toBe(true)
  } catch (error) {
    primaryError = error
  } finally {
    if (session && !session.memberPage.isClosed()) {
      try {
        await closeProfilePrivacy(session.memberPage, runtimeContactsByLabel)
        await expectOwnPrivacyClosed(session.memberPage)
        if (!session.adminPage.isClosed()) {
          const finalDetail = await requestDirectoryDetail(session.adminPage, session.memberId)
          expect(finalDetail.status()).toBe(404)
          expect(inspectDirectoryDetailRejection(
            await finalDetail.json(), runtimeProfileSecrets,
          )).toBe(true)
        }
      } catch (error) {
        cleanupErrors.push(error)
      }
    }
    await closeContexts(contexts)
  }

  if (primaryError && cleanupErrors.length) {
    throw new AggregateError([primaryError, ...cleanupErrors], '资料 E2E 主流程失败且隐私清理或终态回查未通过')
  }
  if (primaryError) throw primaryError
  if (cleanupErrors.length) throw new AggregateError(cleanupErrors, '资料 E2E 隐私清理或终态回查失败')
})
