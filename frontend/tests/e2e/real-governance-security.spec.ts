import { expect, test, type BrowserContext, type Locator, type Page, type Response } from '@playwright/test'
import {
  apiResponse,
  createActiveMember,
  fillVisibleAuthInputs,
  observeApi,
  requiredEnvironment,
  waitForVerificationCode,
} from './support/real-admission'
import {
  auditByAction,
  containsNoSensitiveValues,
  forbiddenAdminMatrix,
  governanceMutation,
  inspectAuditEnvelope,
  isEquivalentInviteRejection,
  matchesExactApiRequest,
  type InviteRejectionObservation,
} from './support/real-governance'

const ADMIN_PATH = '/#/pages/admin/index'
const AUTH_PATH = '/#/pages/auth/index?view=login'
const MAP_PROFILE_PATH = '/#/pages/food-map/profile'

async function activateMap(page: Page): Promise<void> {
  await page.goto(MAP_PROFILE_PATH)
  await expect(page.locator('#food-map-city-trigger')).toBeVisible()
  await page.locator('#food-map-city-trigger').click()
  await page.locator('.fmp-city-popup-item').last().click()
  await page.getByRole('radio', { name: '欢迎约饭' }).click()
  await page.getByRole('radio', { name: '城市级' }).click()
  const visibility = page.locator('.fmp-visible-card[role="switch"]')
  if (await visibility.getAttribute('aria-checked') !== 'true') {
    await page.locator('.fmp-visible-card .wd-switch').click()
  }
  const consent = page.locator('.fmp-consent[role="checkbox"]')
  if (await consent.getAttribute('aria-checked') !== 'true') await consent.click()
  const response = apiResponse(page, '/api/v1/food-map/me', 'PUT')
  await page.locator('.fmp-submit-btn').click()
  expect((await response).status()).toBe(200)
}

async function closeMap(page: Page): Promise<void> {
  await page.goto(MAP_PROFILE_PATH)
  await expect(page.locator('.fmp-exit-btn')).toBeVisible()
  const response = page.waitForResponse((candidate) => {
    const path = new URL(candidate.url()).pathname
    return candidate.request().method() === 'PATCH' && path === '/api/v1/food-map/me/visibility'
  })
  await page.locator('.fmp-exit-btn').click()
  const exitDialog = page.getByRole('dialog', { name: '退出蹭饭地图' })
  await expect(exitDialog).toBeVisible()
  await exitDialog.getByRole('button', { name: '确认退出', exact: true }).click()
  expect((await response).status()).toBe(200)
  await expectOwnMapClosed(page)
}

async function expectOwnMapClosed(page: Page): Promise<void> {
  const profileResponse = page.waitForResponse(candidate => (
    candidate.request().method() === 'GET'
    && new URL(candidate.url()).pathname === '/api/v1/food-map/me'
  ))
  const closed = await page.evaluate(async () => {
    const signal = AbortSignal.timeout(10_000)
    const modulePath = '/src/api/food-map.ts'
    const { foodMapApi } = await import(/* @vite-ignore */ modulePath) as {
      foodMapApi: { getMyProfile: () => Promise<{ visible: boolean }> }
    }
    return Promise.race([
      foodMapApi.getMyProfile().then(profile => profile.visible === false, () => false),
      new Promise<boolean>(resolve => signal.addEventListener('abort', () => resolve(false), { once: true })),
    ])
  })
  expect((await profileResponse).status()).toBe(200)
  expect(closed).toBe(true)
}

async function openAdminTab(page: Page, tab: string): Promise<void> {
  if (!page.url().includes('/pages/admin/index')) await page.goto(ADMIN_PATH)
  await page.locator(`#admin-tab-${tab}`).click()
  await expect(page.locator(`#admin-panel-${tab}`).getByRole('button', {
    name: '应用筛选', exact: true,
  })).toBeEnabled()
}

async function findRecord(card: Locator): Promise<Locator> {
  await expect(card).toHaveCount(1)
  return card
}

function exactResponse(
  page: Page,
  path: string,
  query: Readonly<Record<string, string>>,
): Promise<Response> {
  return page.waitForResponse(response => matchesExactApiRequest(
    response.url(), response.request().method(), path, query,
  ))
}

async function filterAdminList(
  page: Page,
  panel: 'users' | 'food-map',
  path: string,
  query: Readonly<Record<string, string>>,
): Promise<Response> {
  const button = page.locator(`#admin-panel-${panel}`).getByRole('button', {
    name: '应用筛选', exact: true,
  })
  await expect(button).toBeEnabled()
  const responsePromise = exactResponse(page, path, query)
  await button.click()
  const response = await responsePromise
  expect(response.status()).toBe(200)
  return response
}

async function loadUserCard(
  page: Page,
  status: 'ACTIVE' | 'DISABLED',
  memberId: string,
  nickname: string,
): Promise<Locator> {
  await openAdminTab(page, 'users')
  await page.locator('#user-status').selectOption(status)
  const response = await filterAdminList(page, 'users', '/api/v1/admin/users', {
    status, page: '1', pageSize: '20',
  })
  const body = await response.json() as { data?: { items?: Array<Record<string, unknown>> } }
  const exactState = body.data?.items?.filter(item => (
    item.userId === memberId && item.accountStatus === status
  )).length === 1
  expect(exactState).toBe(true)
  return findRecord(page.locator('article.record-card').filter({ hasText: nickname }))
}

async function loadMapCard(
  page: Page,
  status: 'NORMAL' | 'HIDDEN',
  nickname: string,
  profileId?: string,
): Promise<{ card: Locator; profileId: string }> {
  await openAdminTab(page, 'food-map')
  await page.locator('#map-status').selectOption(status)
  const response = await filterAdminList(page, 'food-map', '/api/v1/admin/food-map-profiles', {
    moderationStatus: status, page: '1', pageSize: '20',
  })
  const body = await response.json() as { data?: { items?: Array<Record<string, unknown>> } }
  const matches = body.data?.items?.filter(item => (
    item.nickname === nickname
    && item.moderationStatus === status
    && (profileId === undefined || item.profileId === profileId)
  )) ?? []
  expect(matches.length === 1).toBe(true)
  const resolvedId = String(matches[0]?.profileId ?? '')
  expect(resolvedId.length > 0).toBe(true)
  return {
    card: await findRecord(page.locator('article.record-card').filter({ hasText: nickname })),
    profileId: resolvedId,
  }
}

async function verifyFinalServerState(
  session: Awaited<ReturnType<typeof createActiveMember>>,
  profileId: string,
): Promise<void> {
  await loadUserCard(session.adminPage, 'ACTIVE', session.memberId, session.memberNickname)
  await loadMapCard(session.adminPage, 'NORMAL', session.memberNickname, profileId)
  await session.ensureMemberAuthenticated(session.memberPage)
  await expectOwnMapClosed(session.memberPage)
}

async function createAndDisableInvite(
  page: Page,
  note: string,
): Promise<{ plaintext: string; inviteId: string }> {
  await openAdminTab(page, 'invite-codes')
  await page.locator('#invite-max-uses input').fill('1')
  await page.locator('#invite-note input').fill(note)
  const createResponse = apiResponse(page, '/api/v1/admin/invite-codes', 'POST')
  await page.locator('#invite-create').click()
  expect((await createResponse).status()).toBe(200)
  const dialog = page.locator('#invite-dialog')
  await expect(dialog).toBeVisible()
  const plaintext = (await dialog.locator('[aria-label="新创建的邀请码"]').textContent())?.trim() ?? ''
  expect(plaintext.length).toBeGreaterThan(0)
  await dialog.locator('#invite-close').click()
  const card = await findRecord(page.locator('article.record-card').filter({ hasText: note }))
  const response = await governanceMutation(
    page, card, '停用邀请码', /^\/api\/v1\/admin\/invite-codes\/[^/]+$/, 'DISABLE',
  )
  return { plaintext, inviteId: new URL(response.url()).pathname.split('/').at(-1) ?? '' }
}

async function rejectedInviteRegistration(
  page: Page,
  inviteCode: string,
  unique: string,
): Promise<InviteRejectionObservation> {
  const mailpitUrl = requiredEnvironment('E2E_MAILPIT_URL')
  const email = `disabled-invite-${unique}@example.test`
  const password = `Ym!${crypto.randomUUID()}Aa9`
  const observations = observeApi(page)
  await page.goto(AUTH_PATH)
  await page.getByText('凭邀请码注册', { exact: true }).click()
  await fillVisibleAuthInputs(page, [inviteCode, email, '', password, password])
  const sendResponse = apiResponse(page, '/api/v1/auth/send-verify-code', 'POST')
  await page.locator('.auth-card:visible .send-code-btn').click()
  expect((await sendResponse).status()).toBe(200)
  const verificationCode = await waitForVerificationCode(mailpitUrl, email)
  await page.locator('.auth-card:visible input').nth(2).fill(verificationCode)
  await page.locator('.auth-card:visible .ym-btn.primary').click()
  await expect(page.locator('.auth-card:visible .card-title')).toHaveText('完善资料')
  await fillVisibleAuthInputs(page, [`拒绝注册${unique}`, `拒绝${unique}`, '2026', '测试班', '计算机'])
  const registerResponse = apiResponse(page, '/api/v1/auth/register', 'POST')
  await page.locator('.auth-card:visible .btn-row .ym-btn.primary').click()
  const response = await registerResponse
  const responseText = await response.text()
  expect(containsNoSensitiveValues(responseText, [inviteCode, email, password, verificationCode])).toBe(true)
  const envelope = JSON.parse(responseText) as { code?: unknown; message?: unknown; data?: unknown }
  const error = page.locator('.auth-card:visible .auth-error')
  await expect(error).toHaveText('注册信息无法使用，请检查后重试')
  await expect(page.locator('.auth-card:visible .card-title')).toHaveText('完善资料')
  expect(observations.some(item => item.path === '/api/v1/auth/login')).toBe(false)
  const visible = await page.locator('body').innerText()
  expect(containsNoSensitiveValues(visible, [inviteCode, email, password, verificationCode])).toBe(true)
  return {
    status: response.status(),
    code: typeof envelope.code === 'number' ? envelope.code : null,
    dataIsNull: envelope.data === null,
    apiMessage: typeof envelope.message === 'string' ? envelope.message : '',
    uiMessage: (await error.textContent())?.trim() ?? '',
  }
}

test('真实治理完成脱敏审计、普通成员403、邀请码禁用与既有JWT即时失效', async ({ browser }) => {
  test.setTimeout(240_000)
  const contexts: BrowserContext[] = []
  let session: Awaited<ReturnType<typeof createActiveMember>> | null = null
  let inviteContext: BrowserContext | null = null
  let mapVisible = false
  let mapHidden = false
  let mapProfileId = ''
  let memberDisabled = false
  const serverFacts = {
    memberStatus: 'UNKNOWN' as 'UNKNOWN' | 'ACTIVE' | 'DISABLED',
    mapModeration: 'UNKNOWN' as 'UNKNOWN' | 'NORMAL' | 'HIDDEN',
    mapVisible: false,
  }
  let primaryError: unknown = null
  const cleanupErrors: unknown[] = []

  try {
    console.info('[governance-e2e] admission')
    session = await createActiveMember(browser)
    contexts.push(session.adminContext, session.memberContext)
    for (const page of [session.adminPage, session.memberPage]) {
      page.setDefaultTimeout(10_000)
      page.setDefaultNavigationTimeout(15_000)
    }
    await activateMap(session.memberPage)
    mapVisible = true
    serverFacts.mapVisible = true

    const normalMap = await loadMapCard(
      session.adminPage, 'NORMAL', session.memberNickname,
    )
    mapProfileId = normalMap.profileId
    serverFacts.mapModeration = 'NORMAL'
    await governanceMutation(
      session.adminPage, normalMap.card, '治理隐藏',
      /^\/api\/v1\/admin\/food-map-profiles\/[^/]+$/, 'HIDE',
      () => {
        serverFacts.mapModeration = 'HIDDEN'
        mapHidden = true
      },
    )
    const hiddenMap = await loadMapCard(
      session.adminPage, 'HIDDEN', session.memberNickname, mapProfileId,
    )
    await governanceMutation(
      session.adminPage, hiddenMap.card, '恢复治理状态',
      /^\/api\/v1\/admin\/food-map-profiles\/[^/]+$/, 'RESTORE',
      () => { serverFacts.mapModeration = 'NORMAL' },
    )
    await loadMapCard(session.adminPage, 'NORMAL', session.memberNickname, mapProfileId)
    expect(serverFacts.mapModeration === 'NORMAL').toBe(true)
    mapHidden = false

    console.info('[governance-e2e] disabled-invite')
    const inviteNote = `治理验收-${session.uniqueSuffix}`
    const disabledInvite = await createAndDisableInvite(session.adminPage, inviteNote)
    inviteContext = await browser.newContext()
    contexts.push(inviteContext)
    const invitePage = await inviteContext.newPage()
    invitePage.setDefaultTimeout(10_000)
    invitePage.setDefaultNavigationTimeout(15_000)
    const disabledRejection = await rejectedInviteRegistration(
      invitePage, disabledInvite.plaintext, `${session.uniqueSuffix}-disabled`,
    )
    const nonexistentInvite = crypto.randomUUID().replaceAll('-', '').slice(0, 22)
    const missingInvitePage = await inviteContext.newPage()
    missingInvitePage.setDefaultTimeout(10_000)
    missingInvitePage.setDefaultNavigationTimeout(15_000)
    const missingRejection = await rejectedInviteRegistration(
      missingInvitePage, nonexistentInvite, `${session.uniqueSuffix}-missing`,
    )
    expect(isEquivalentInviteRejection(disabledRejection, missingRejection)).toBe(true)

    await session.memberPage.goto(ADMIN_PATH)
    await expect(session.memberPage.getByText('无权访问管理后台', { exact: true })).toBeVisible()
    expect(await forbiddenAdminMatrix(session.memberPage)).toBe(true)

    console.info('[governance-e2e] audit-pre-disable')
    await session.adminPage.goto(ADMIN_PATH)
    const auditTargets = [
      ['APPROVE', 'USER', session.memberId],
      ['HIDE', 'FOOD_MAP_PROFILE', mapProfileId],
      ['INVITE_DISABLE', 'INVITE_CODE', disabledInvite.inviteId],
    ] as const
    for (const [action, targetType, targetId] of auditTargets) {
      const envelope = await auditByAction(session.adminPage, action, targetType, targetId)
      expect(inspectAuditEnvelope(
        envelope, action, targetType, targetId, session.adminId, [disabledInvite.plaintext],
      )).toEqual({
        safe: true,
        matchingCount: 1,
      })
      const visibleAudit = await session.adminPage.locator('#admin-panel-audit-logs').innerText()
      expect(session.loginEmailAbsentFromValue(visibleAudit)).toBe(true)
      expect(containsNoSensitiveValues(visibleAudit, [disabledInvite.plaintext])).toBe(true)
    }

    await closeMap(session.memberPage)
    mapVisible = false
    serverFacts.mapVisible = false
    expect(serverFacts.mapVisible).toBe(false)
    console.info('[governance-e2e] disable-user')
    const userCard = await loadUserCard(
      session.adminPage, 'ACTIVE', session.memberId, session.memberNickname,
    )
    serverFacts.memberStatus = 'ACTIVE'
    await governanceMutation(
      session.adminPage, userCard, '停用', /^\/api\/v1\/admin\/users\/[^/]+$/, 'DISABLE',
      () => {
        serverFacts.memberStatus = 'DISABLED'
        memberDisabled = true
      },
    )
    await loadUserCard(session.adminPage, 'DISABLED', session.memberId, session.memberNickname)

    console.info('[governance-e2e] disabled-jwt')
    const disabledAudit = await auditByAction(session.adminPage, 'DISABLE', 'USER', session.memberId)
    expect(inspectAuditEnvelope(
      disabledAudit, 'DISABLE', 'USER', session.memberId, session.adminId, [disabledInvite.plaintext],
    )).toEqual({
      safe: true,
      matchingCount: 1,
    })

    const oldMeResponse = apiResponse(session.memberPage, '/api/v1/auth/me', 'GET')
    await session.memberPage.goto('/#/pages/profile/index')
    const oldMe = await oldMeResponse
    expect(oldMe.status()).toBe(403)
    const oldMeBody = await oldMe.json() as { code?: unknown; data?: unknown }
    expect({ code: oldMeBody.code, data: oldMeBody.data }).toEqual({ code: 40301, data: null })
    await expect(session.memberPage).toHaveURL(/#\/pages\/auth\/index\?view=disabled$/)
    await expect(session.memberPage.getByText('账号暂不可用', { exact: true })).toBeVisible()
    expect(await session.memberPage.evaluate(() => {
      const uniApi = (window as typeof window & {
        uni?: { getStorageSync: (key: string) => unknown }
      }).uni
      const app = (document.querySelector('#app') as HTMLElement & {
        __vue_app__?: { _context?: { provides?: Record<string, unknown> } }
      } | null)?.__vue_app__
      const provides = app?._context?.provides ?? {}
      const pinia = Reflect.ownKeys(provides).map(key => Reflect.get(provides, key)).find(value => (
        value !== null && typeof value === 'object' && '_s' in value
      )) as { _s?: Map<string, { account?: unknown; token?: unknown }> } | undefined
      const storageLocated = Boolean(uniApi && typeof uniApi.getStorageSync === 'function')
      const piniaLocated = Boolean(pinia && pinia._s instanceof Map)
      const authStore = pinia?._s?.get('auth')
      const authStoreLocated = Boolean(authStore)
      return {
        storageLocated,
        piniaLocated,
        authStoreLocated,
        tokenCleared: storageLocated && !uniApi!.getStorageSync('ym_access_token'),
        expiryCleared: storageLocated && !uniApi!.getStorageSync('ym_token_expires_at'),
        accountCleared: authStoreLocated && !authStore?.account,
        authTokenCleared: authStoreLocated && !authStore?.token,
      }
    })).toEqual({
      storageLocated: true,
      piniaLocated: true,
      authStoreLocated: true,
      tokenCleared: true,
      expiryCleared: true,
      accountCleared: true,
      authTokenCleared: true,
    })

    const noTokenRequest = session.memberPage.waitForRequest(request => matchesExactApiRequest(
      request.url(), request.method(), '/api/v1/users', { page: '1', pageSize: '1' },
    ))
    const noTokenResponse = exactResponse(
      session.memberPage, '/api/v1/users', { page: '1', pageSize: '1' },
    )
    const clientSettled = await session.memberPage.evaluate(async () => {
      const signal = AbortSignal.timeout(10_000)
      const modulePath = '/src/api/user.ts'
      const { userApi } = await import(/* @vite-ignore */ modulePath) as {
        userApi: { listDirectory: (params: { page: number; pageSize: number }) => Promise<unknown> }
      }
      return Promise.race([
        userApi.listDirectory({ page: 1, pageSize: 1 }).then(() => true, () => true),
        new Promise<boolean>(resolve => signal.addEventListener('abort', () => resolve(false), { once: true })),
      ])
    })
    expect(clientSettled).toBe(true)
    const [request, response] = await Promise.all([noTokenRequest, noTokenResponse])
    expect(request.headers().authorization === undefined).toBe(true)
    const noTokenBody = await response.json() as { code?: unknown; data?: unknown }
    expect(response.status() === 401 && noTokenBody.code === 40100 && noTokenBody.data === null).toBe(true)

    console.info('[governance-e2e] restore-user')
    const disabledUserCard = await loadUserCard(
      session.adminPage, 'DISABLED', session.memberId, session.memberNickname,
    )
    await governanceMutation(
      session.adminPage, disabledUserCard, '启用', /^\/api\/v1\/admin\/users\/[^/]+$/, 'ENABLE',
      () => { serverFacts.memberStatus = 'ACTIVE' },
    )
    await loadUserCard(session.adminPage, 'ACTIVE', session.memberId, session.memberNickname)
    expect(serverFacts.memberStatus === 'ACTIVE').toBe(true)
    memberDisabled = false
    await verifyFinalServerState(session, mapProfileId)
  } catch (error) {
    primaryError = error
  } finally {
    if (session && memberDisabled) {
      if (session.adminPage.isClosed()) {
        cleanupErrors.push(new Error('管理员页面已关闭，无法恢复验收账号'))
      } else {
        try {
          const card = await loadUserCard(
            session.adminPage, 'DISABLED', session.memberId, session.memberNickname,
          )
          await governanceMutation(
            session.adminPage, card, '启用', /^\/api\/v1\/admin\/users\/[^/]+$/, 'ENABLE',
            () => { serverFacts.memberStatus = 'ACTIVE' },
          )
          await loadUserCard(session.adminPage, 'ACTIVE', session.memberId, session.memberNickname)
          expect(serverFacts.memberStatus === 'ACTIVE').toBe(true)
          memberDisabled = false
        } catch (error) {
          cleanupErrors.push(error)
        }
      }
    }
    if (session && mapVisible) {
      if (session.memberPage.isClosed()) {
        cleanupErrors.push(new Error('成员页面已关闭，无法清除地图展示'))
      } else {
        try {
          await closeMap(session.memberPage)
          mapVisible = false
          serverFacts.mapVisible = false
          expect(serverFacts.mapVisible).toBe(false)
        } catch (error) {
          cleanupErrors.push(error)
        }
      }
    }
    if (session && mapHidden) {
      if (session.adminPage.isClosed()) {
        cleanupErrors.push(new Error('管理员页面已关闭，无法恢复地图治理状态'))
      } else {
        try {
          const hiddenMap = await loadMapCard(
            session.adminPage, 'HIDDEN', session.memberNickname, mapProfileId,
          )
          await governanceMutation(
            session.adminPage, hiddenMap.card, '恢复治理状态',
            /^\/api\/v1\/admin\/food-map-profiles\/[^/]+$/, 'RESTORE',
            () => { serverFacts.mapModeration = 'NORMAL' },
          )
          await loadMapCard(session.adminPage, 'NORMAL', session.memberNickname, mapProfileId)
          expect(serverFacts.mapModeration === 'NORMAL').toBe(true)
          mapHidden = false
        } catch (error) {
          cleanupErrors.push(error)
        }
      }
    }
    if (session) {
      if (session.adminPage.isClosed() || session.memberPage.isClosed()) {
        cleanupErrors.push(new Error('验收页面已关闭，无法执行统一服务端终态回查'))
      } else {
        try {
          await verifyFinalServerState(session, mapProfileId)
        } catch (error) {
          cleanupErrors.push(error)
        }
      }
    }
    const closeResults = await Promise.allSettled(contexts.map(context => context.close()))
    closeResults.forEach(result => { if (result.status === 'rejected') cleanupErrors.push(result.reason) })
  }

  if (primaryError && cleanupErrors.length) {
    throw new AggregateError([primaryError, ...cleanupErrors], '治理 E2E 主流程失败且清理或终态回查未通过')
  }
  if (primaryError) throw primaryError
  if (cleanupErrors.length) throw new AggregateError(cleanupErrors, '治理 E2E 清理失败')
})
