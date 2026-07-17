import { expect, test, type BrowserContext, type Locator, type Page } from '@playwright/test'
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
  forbiddenAdminMatrix,
  governanceMutation,
  inspectAuditEnvelope,
} from './support/real-governance'

const ADMIN_PATH = '/#/pages/admin/index'
const AUTH_PATH = '/#/pages/auth/index?view=login'
const MAP_PROFILE_PATH = '/#/pages/food-map/profile'

async function activateMap(page: Page): Promise<void> {
  await page.goto(MAP_PROFILE_PATH)
  await expect(page.locator('#food-map-city-trigger')).toBeVisible()
  await page.locator('#food-map-city-trigger').click()
  await page.locator('.fmp-city-popup-item').first().click()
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
  await page.locator('.uni-modal__btn_primary').click()
  expect((await response).status()).toBe(200)
}

async function openAdminTab(page: Page, tab: string): Promise<void> {
  if (!page.url().includes('/pages/admin/index')) await page.goto(ADMIN_PATH)
  await page.locator(`#admin-tab-${tab}`).click()
}

async function findRecord(page: Page, card: Locator): Promise<Locator> {
  for (let index = 0; index < 12 && await card.count() === 0; index += 1) {
    const more = page.getByRole('button', { name: '加载更多', exact: true })
    if (await more.count() === 0) break
    const response = page.waitForResponse(candidate => (
      candidate.request().method() === 'GET'
      && new URL(candidate.url()).pathname.startsWith('/api/v1/admin/')
    ))
    await more.click()
    expect((await response).status()).toBe(200)
  }
  await expect(card).toHaveCount(1)
  return card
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
  const card = await findRecord(page, page.locator('article.record-card').filter({ hasText: note }))
  const response = await governanceMutation(
    page, card, '停用邀请码', /^\/api\/v1\/admin\/invite-codes\/[^/]+$/, 'DISABLE',
  )
  return { plaintext, inviteId: new URL(response.url()).pathname.split('/').at(-1) ?? '' }
}

async function rejectedDisabledInviteRegistration(
  page: Page,
  inviteCode: string,
  unique: string,
): Promise<void> {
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
  expect(response.status()).toBe(409)
  const responseText = await response.text()
  expect(responseText).not.toContain(inviteCode)
  expect(responseText).not.toContain(email)
  expect(responseText).not.toMatch(/邀请码(?:无效|已禁用|已停用|不存在|失效)|invite[\s_-]?(?:disabled|invalid|inactive|not[\s_-]?found)/i)
  const envelope = JSON.parse(responseText) as { code?: unknown; data?: unknown }
  expect({ code: envelope.code, data: envelope.data }).toEqual({ code: 40900, data: null })
  await expect(page.locator('.auth-card:visible .auth-error')).toHaveText(/注册信息无法使用，请检查后重试/)
  await expect(page.locator('.auth-card:visible .card-title')).toHaveText('完善资料')
  expect(observations.some(item => item.path === '/api/v1/auth/login')).toBe(false)
  const visible = await page.locator('body').innerText()
  expect(visible).not.toContain(email)
  expect(visible).not.toContain(inviteCode)
}

test('真实治理完成脱敏审计、普通成员403、邀请码禁用与既有JWT即时失效', async ({ browser }) => {
  test.setTimeout(180_000)
  const contexts: BrowserContext[] = []
  let session: Awaited<ReturnType<typeof createActiveMember>> | null = null
  let inviteContext: BrowserContext | null = null
  let mapVisible = false
  let mapHidden = false
  let mapProfileId = ''
  let memberDisabled = false
  let primaryError: unknown = null
  const cleanupErrors: unknown[] = []

  try {
    console.info('[governance-e2e] admission')
    session = await createActiveMember(browser)
    contexts.push(session.adminContext, session.memberContext)
    await activateMap(session.memberPage)
    mapVisible = true

    await session.adminPage.goto(ADMIN_PATH)
    await openAdminTab(session.adminPage, 'food-map')
    const mapCard = await findRecord(
      session.adminPage,
      session.adminPage.locator('article.record-card').filter({ hasText: session.memberNickname }),
    )
    await governanceMutation(
      session.adminPage, mapCard, '治理隐藏', /^\/api\/v1\/admin\/food-map-profiles\/[^/]+$/, 'HIDE',
      (response) => {
        mapProfileId = new URL(response.url()).pathname.split('/').at(-1) ?? ''
        mapHidden = true
      },
    )
    const restoredMapCard = await findRecord(
      session.adminPage, session.adminPage.locator(`[id="${await mapCard.getAttribute('id')}"]`),
    )
    await governanceMutation(
      session.adminPage, restoredMapCard, '恢复治理状态',
      /^\/api\/v1\/admin\/food-map-profiles\/[^/]+$/, 'RESTORE',
      () => { mapHidden = false },
    )

    console.info('[governance-e2e] disabled-invite')
    const inviteNote = `治理验收-${session.uniqueSuffix}`
    const disabledInvite = await createAndDisableInvite(session.adminPage, inviteNote)
    inviteContext = await browser.newContext()
    contexts.push(inviteContext)
    await rejectedDisabledInviteRegistration(
      await inviteContext.newPage(), disabledInvite.plaintext, session.uniqueSuffix,
    )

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
      console.info(`[governance-e2e] audit-${action.toLowerCase()}`)
      const envelope = await auditByAction(session.adminPage, action, targetType, targetId)
      expect(inspectAuditEnvelope(envelope, action, targetType, targetId)).toEqual({
        safe: true,
        matchingCount: 1,
      })
      const visibleAudit = await session.adminPage.locator('#admin-panel-audit-logs').innerText()
      expect(session.loginEmailAbsentFromValue(visibleAudit)).toBe(true)
      expect(visibleAudit).not.toMatch(/https?:\/\/|bearer\s|access[_-]?token|object[_-]?key|password|secret/i)
    }

    await closeMap(session.memberPage)
    mapVisible = false
    console.info('[governance-e2e] disable-user')
    await openAdminTab(session.adminPage, 'users')
    await session.adminPage.locator('#user-status').selectOption('ACTIVE')
    const usersResponse = apiResponse(session.adminPage, '/api/v1/admin/users', 'GET')
    await session.adminPage.locator('#admin-panel-users .primary-button').click()
    expect((await usersResponse).status()).toBe(200)
    const userCard = await findRecord(
      session.adminPage,
      session.adminPage.locator('article.record-card').filter({ hasText: session.memberNickname }),
    )
    await governanceMutation(
      session.adminPage, userCard, '停用', /^\/api\/v1\/admin\/users\/[^/]+$/, 'DISABLE',
      () => { memberDisabled = true },
    )

    console.info('[governance-e2e] disabled-jwt')
    const disabledAudit = await auditByAction(session.adminPage, 'DISABLE', 'USER', session.memberId)
    expect(inspectAuditEnvelope(disabledAudit, 'DISABLE', 'USER', session.memberId)).toEqual({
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
      const pinia = Object.values(provides).find(value => (
        value !== null && typeof value === 'object' && '_s' in value
      )) as { _s?: Map<string, { account?: unknown }> } | undefined
      return {
        tokenCleared: !uniApi?.getStorageSync('ym_access_token'),
        expiryCleared: !uniApi?.getStorageSync('ym_token_expires_at'),
        accountCleared: !pinia?._s?.get('auth')?.account,
      }
    })).toEqual({ tokenCleared: true, expiryCleared: true, accountCleared: true })

    const noToken = await session.memberPage.evaluate(async () => {
      const response = await fetch('/api/v1/users?page=1&pageSize=1')
      const body = await response.json() as { code?: unknown; data?: unknown }
      return { status: response.status, code: body.code, data: body.data }
    })
    expect(noToken).toEqual({ status: 401, code: 40100, data: null })

    console.info('[governance-e2e] restore-user')
    await openAdminTab(session.adminPage, 'users')
    await session.adminPage.locator('#user-status').selectOption('DISABLED')
    const disabledUsers = apiResponse(session.adminPage, '/api/v1/admin/users', 'GET')
    await session.adminPage.locator('#admin-panel-users .primary-button').click()
    expect((await disabledUsers).status()).toBe(200)
    const disabledUserCard = await findRecord(
      session.adminPage,
      session.adminPage.locator('article.record-card').filter({ hasText: session.memberNickname }),
    )
    await governanceMutation(
      session.adminPage, disabledUserCard, '启用', /^\/api\/v1\/admin\/users\/[^/]+$/, 'ENABLE',
      () => { memberDisabled = false },
    )
  } catch (error) {
    primaryError = error
  } finally {
    if (session && memberDisabled) {
      if (session.adminPage.isClosed()) {
        cleanupErrors.push(new Error('管理员页面已关闭，无法恢复验收账号'))
      } else {
        try {
          await openAdminTab(session.adminPage, 'users')
          await session.adminPage.locator('#user-status').selectOption('DISABLED')
          const refresh = apiResponse(session.adminPage, '/api/v1/admin/users', 'GET')
          await session.adminPage.locator('#admin-panel-users .primary-button').click()
          expect((await refresh).status()).toBe(200)
          const card = await findRecord(
            session.adminPage,
            session.adminPage.locator('article.record-card').filter({ hasText: session.memberNickname }),
          )
          await governanceMutation(
            session.adminPage, card, '启用', /^\/api\/v1\/admin\/users\/[^/]+$/, 'ENABLE',
            () => { memberDisabled = false },
          )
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
          await openAdminTab(session.adminPage, 'food-map')
          await session.adminPage.locator('#map-status').selectOption('HIDDEN')
          const refresh = apiResponse(session.adminPage, '/api/v1/admin/food-map-profiles', 'GET')
          await session.adminPage.locator('#admin-panel-food-map .primary-button').click()
          expect((await refresh).status()).toBe(200)
          const card = await findRecord(
            session.adminPage,
            session.adminPage.locator('article.record-card').filter({ hasText: session.memberNickname }),
          )
          await governanceMutation(
            session.adminPage, card, '恢复治理状态',
            /^\/api\/v1\/admin\/food-map-profiles\/[^/]+$/, 'RESTORE',
            () => { mapHidden = false },
          )
        } catch (error) {
          cleanupErrors.push(error)
        }
      }
    }
    const closeResults = await Promise.allSettled(contexts.map(context => context.close()))
    closeResults.forEach(result => { if (result.status === 'rejected') cleanupErrors.push(result.reason) })
  }

  if (primaryError) throw primaryError
  if (cleanupErrors.length) throw new AggregateError(cleanupErrors, '治理 E2E 清理失败')
})
