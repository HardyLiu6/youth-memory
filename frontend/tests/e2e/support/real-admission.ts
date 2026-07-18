import { expect, type Browser, type BrowserContext, type Page, type Response } from '@playwright/test'

declare const process: { env: Record<string, string | undefined> }

export interface ApiObservation {
  method: string
  path: string
  status: number
}

export interface ActiveMemberSession {
  adminContext: BrowserContext
  adminPage: Page
  adminApi: ApiObservation[]
  memberContext: BrowserContext
  memberPage: Page
  memberApi: ApiObservation[]
  memberName: string
  memberNickname: string
  memberId: string
  adminId: string
  uniqueSuffix: string
  ensureMemberAuthenticated: (page: Page) => Promise<void>
  installRuntimePrivacySecrets: (page: Page) => Promise<void>
  loginEmailAbsentFrom: (page: Page) => Promise<boolean>
  loginEmailAbsentFromValue: (value: unknown) => boolean
}

export const PENDING_MEMBER_REQUESTS = [
  { path: '/api/v1/users?page=1&pageSize=1', method: 'GET' },
  { path: '/api/v1/food-map/cities', method: 'GET' },
] as const

type UnknownRecord = Record<string, unknown>

const AUTH_PATH = '/#/pages/auth/index?view=login'
const ADMIN_PATH = '/#/pages/admin/index'

export function requiredEnvironment(name: 'E2E_ADMIN_EMAIL' | 'E2E_ADMIN_PASSWORD' | 'E2E_MAILPIT_URL'): string {
  const value = process.env[name]
  if (!value) throw new Error(`缺少真实 E2E 环境变量：${name}`)
  return value
}

export function observeApi(page: Page): ApiObservation[] {
  const observations: ApiObservation[] = []
  page.on('response', (response) => {
    const { pathname } = new URL(response.url())
    if (pathname.startsWith('/api/v1/')) {
      observations.push({
        method: response.request().method(),
        path: pathname,
        status: response.status(),
      })
    }
  })
  return observations
}

export function observed(
  observations: ApiObservation[],
  path: string | RegExp,
  status?: number,
  method?: string,
): boolean {
  return observations.some(item => (
    (typeof path === 'string' ? item.path === path : path.test(item.path))
    && (status === undefined || item.status === status)
    && (method === undefined || item.method === method)
  ))
}

export function apiResponse(page: Page, path: string | RegExp, method?: string): Promise<Response> {
  return page.waitForResponse((response) => {
    const request = response.request()
    const pathname = new URL(response.url()).pathname
    return (typeof path === 'string' ? pathname === path : path.test(pathname))
      && (!method || request.method() === method)
  }, { timeout: 15_000 })
}

export async function login(page: Page, email: string, password: string): Promise<string> {
  await page.goto(AUTH_PATH)
  const textboxes = page.getByRole('textbox')
  await expect(textboxes).toHaveCount(2)
  await textboxes.nth(0).fill(email)
  await textboxes.nth(1).fill(password)
  const loginResponse = apiResponse(page, '/api/v1/auth/login', 'POST')
  const meResponse = apiResponse(page, '/api/v1/auth/me', 'GET')
  await page.locator('.auth-card:visible .ym-btn.primary').click()
  expect((await loginResponse).status()).toBe(200)
  const me = await meResponse
  expect(me.status()).toBe(200)
  const envelope = record(await me.json())
  const data = record(envelope?.data)
  const userId = typeof data?.userId === 'string' ? data.userId : ''
  expect(/^[0-9a-f-]{36}$/i.test(userId)).toBe(true)
  await expect(page.getByText('快捷入口', { exact: true })).toBeVisible()
  await expect(page).toHaveURL(/#\/pages\/dashboard\/index$/)
  return userId
}

function record(value: unknown): UnknownRecord | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as UnknownRecord
    : null
}

function addressOf(value: unknown): string | null {
  if (typeof value === 'string') return value.trim().toLowerCase()
  const item = record(value)
  if (!item) return null
  for (const key of ['Address', 'address', 'Email', 'email']) {
    const candidate = item[key]
    if (typeof candidate === 'string') return candidate.trim().toLowerCase()
  }
  return null
}

function recipientAddresses(message: UnknownRecord): string[] {
  const addresses: string[] = []
  for (const key of ['To', 'to', 'Cc', 'cc', 'Bcc', 'bcc']) {
    const recipients = message[key]
    if (Array.isArray(recipients)) {
      recipients.forEach((recipient) => {
        const address = addressOf(recipient)
        if (address) addresses.push(address)
      })
    } else {
      const address = addressOf(recipients)
      if (address) addresses.push(address)
    }
  }
  return addresses
}

function messageId(message: UnknownRecord): string | null {
  for (const key of ['ID', 'Id', 'id']) {
    const candidate = message[key]
    if (typeof candidate === 'string' && candidate) return candidate
  }
  return null
}

function messageText(message: UnknownRecord): string {
  return ['Text', 'text', 'HTML', 'html']
    .map(key => typeof message[key] === 'string' ? message[key] : '')
    .filter(Boolean)
    .join('\n')
}

async function mailpitJson(url: string): Promise<UnknownRecord> {
  const response = await fetch(url, { signal: AbortSignal.timeout(5_000) })
  if (!response.ok) throw new Error('Mailpit 控制面暂时不可用')
  const body = record(await response.json())
  if (!body) throw new Error('Mailpit 返回了无法识别的响应')
  return body
}

export async function waitForVerificationCode(mailpitUrl: string, recipient: string): Promise<string> {
  const normalizedRecipient = recipient.toLowerCase()
  const deadline = Date.now() + 30_000
  while (Date.now() < deadline) {
    const mailbox = await mailpitJson(`${mailpitUrl.replace(/\/$/, '')}/api/v1/messages`)
    const messages = Array.isArray(mailbox.messages) ? mailbox.messages : []
    for (const candidate of messages) {
      const summary = record(candidate)
      if (!summary || !recipientAddresses(summary).includes(normalizedRecipient)) continue
      const id = messageId(summary)
      if (!id) continue
      const detail = await mailpitJson(
        `${mailpitUrl.replace(/\/$/, '')}/api/v1/message/${encodeURIComponent(id)}`,
      )
      if (!recipientAddresses(detail).includes(normalizedRecipient)) continue
      const match = messageText(detail).match(/验证码(?:是|为)?\s*(\d{6})/)
      if (match) return match[1]
    }
    await new Promise(resolve => setTimeout(resolve, 500))
  }
  throw new Error('等待本次注册验证码超时')
}

export async function pendingMemberAccess(
  page: Page,
  runtimeIdentityHints: readonly string[],
): Promise<{
  tokenLocated: boolean
  requests: Array<{
    path: string
    method: string
    status: number
    code: number | null
    dataIsNull: boolean
    safeEnvelope: boolean
  }>
}> {
  return page.evaluate(async ({ requests, identityHints }) => {
    const storage = (window as typeof window & {
      uni?: { getStorageSync: (key: string) => unknown }
    }).uni
    const stored = storage?.getStorageSync('ym_access_token')
    if (typeof stored !== 'string' || !stored.startsWith('enc:')) {
      return { tokenLocated: false, requests: [] }
    }

    let token = ''
    try {
      token = decodeURIComponent(escape(atob(stored.slice(4))))
    } catch {
      return { tokenLocated: false, requests: [] }
    }
    const runtimeIdentities = [...identityHints]
    try {
      const payload = token.split('.')[1]
      if (payload) {
        const normalized = payload.replace(/-/g, '+').replace(/_/g, '/')
        const decoded = JSON.parse(atob(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '='))) as {
          sub?: unknown
        }
        if (typeof decoded.sub === 'string') runtimeIdentities.push(decoded.sub)
      }
    } catch {
      // 无法识别的 JWT 必须仍由后续权限请求判定，不向 Node 返回原文。
    }
    const headers = { Authorization: `Bearer ${token}` }
    const responses = await Promise.all(requests.map(async (request) => {
      const response = await fetch(request.path, {
        method: request.method,
        headers,
        signal: AbortSignal.timeout(10_000),
      })
      let body: Record<string, unknown> | null = null
      try {
        const candidate = await response.json() as unknown
        if (candidate !== null && typeof candidate === 'object' && !Array.isArray(candidate)) {
          body = candidate as Record<string, unknown>
        }
      } catch {
        // 只返回状态、业务码与安全布尔值，不让响应正文离开浏览器上下文。
      }
      const keys = body ? Object.keys(body).sort() : []
      const exactEnvelope = keys.length === 4
        && keys.every((key, index) => key === ['code', 'data', 'message', 'timestamp'][index])
      const serialized = JSON.stringify(body)
      const noGenericSecret = !/bearer\s|access[_-]?token|password|verification[_-]?code|invite[_-]?(?:code|plaintext)|encrypted[_-]?value|encryption[_-]?key|object[_-]?key|bucket[_-]?name|secret[_-]?key|x-amz|https?:\/\//i.test(serialized)
      const noRuntimeToken = !serialized.includes(token) && !serialized.includes(stored)
      const noRuntimeIdentity = runtimeIdentities.every(identity => !identity || !serialized.includes(identity))
      return {
        path: request.path,
        method: request.method,
        status: response.status,
        code: typeof body?.code === 'number' ? body.code : null,
        dataIsNull: body?.data === null,
        safeEnvelope: exactEnvelope
          && body?.message === '账号不可用'
          && noGenericSecret
          && noRuntimeToken
          && noRuntimeIdentity,
      }
    }))
    token = ''
    headers.Authorization = ''
    return { tokenLocated: true, requests: responses }
  }, { requests: PENDING_MEMBER_REQUESTS, identityHints: runtimeIdentityHints })
}

export async function fillVisibleAuthInputs(page: Page, values: readonly string[]): Promise<void> {
  const inputs = page.locator('.auth-card:visible input')
  await expect(inputs).toHaveCount(values.length)
  for (const [index, value] of values.entries()) await inputs.nth(index).fill(value)
}

/**
 * 仅通过真实 UI 创建并审核一个独立成员。一次性邀请码、验证码和密码都不离开该函数。
 */
export async function createActiveMember(browser: Browser): Promise<ActiveMemberSession> {
  const adminEmail = requiredEnvironment('E2E_ADMIN_EMAIL')
  const adminPassword = requiredEnvironment('E2E_ADMIN_PASSWORD')
  const mailpitUrl = requiredEnvironment('E2E_MAILPIT_URL')
  const unique = `${Date.now()}-${globalThis.crypto.randomUUID().slice(0, 8)}`
  const uniqueSuffix = unique.slice(-8)
  const memberEmail = `admission-${unique}@example.test`
  const memberPassword = `Ym!${globalThis.crypto.randomUUID()}Aa9`
  const memberName = `准入测试${uniqueSuffix}`
  const memberNickname = `同学${uniqueSuffix}`
  let adminContext: BrowserContext | null = null
  let memberContext: BrowserContext | null = null

  try {
    adminContext = await browser.newContext()
    memberContext = await browser.newContext()
    const adminPage = await adminContext.newPage()
    const adminApi = observeApi(adminPage)
    const adminId = await login(adminPage, adminEmail, adminPassword)

    await adminPage.goto(ADMIN_PATH)
    await expect(adminPage.getByRole('heading', { name: '档案治理台账' })).toBeVisible()
    await adminPage.locator('#admin-tab-invite-codes').click()
    await expect(adminPage.getByRole('heading', { name: '创建邀请码' })).toBeVisible()
    await adminPage.locator('#invite-max-uses input').fill('1')
    const inviteCreateResponse = apiResponse(adminPage, '/api/v1/admin/invite-codes', 'POST')
    await adminPage.locator('#invite-create').click()
    expect((await inviteCreateResponse).status()).toBe(200)
    const inviteDialog = adminPage.locator('#invite-dialog')
    await expect(inviteDialog).toBeVisible()
    const inviteCode = await inviteDialog.locator('[aria-label="新创建的邀请码"]').textContent()
    if (!inviteCode) throw new Error('邀请码创建成功但未返回一次性明文')
    await inviteDialog.locator('#invite-close').click()
    await expect(inviteDialog).toBeHidden()

    const memberPage = await memberContext.newPage()
    const memberApi = observeApi(memberPage)
    await memberPage.goto(AUTH_PATH)
    await memberPage.getByText('凭邀请码注册', { exact: true }).click()
    await expect(memberPage.locator('.auth-card:visible .card-title')).toHaveText('创建账号')
    await fillVisibleAuthInputs(memberPage, [inviteCode, memberEmail, '', memberPassword, memberPassword])

    const sendCodeResponse = apiResponse(memberPage, '/api/v1/auth/send-verify-code', 'POST')
    await memberPage.locator('.auth-card:visible .send-code-btn').click()
    expect((await sendCodeResponse).status()).toBe(200)
    const verificationCode = await waitForVerificationCode(mailpitUrl, memberEmail)
    await memberPage.locator('.auth-card:visible input').nth(2).fill(verificationCode)
    await memberPage.locator('.auth-card:visible .ym-btn.primary').click()

    await expect(memberPage.locator('.auth-card:visible .card-title')).toHaveText('完善资料')
    await fillVisibleAuthInputs(memberPage, [memberName, memberNickname, '2026', '测试班', '计算机'])
    const registerResponse = apiResponse(memberPage, '/api/v1/auth/register', 'POST')
    const pendingLoginResponse = apiResponse(memberPage, '/api/v1/auth/login', 'POST')
    const pendingMeResponse = apiResponse(memberPage, '/api/v1/auth/me', 'GET')
    await memberPage.locator('.auth-card:visible .btn-row .ym-btn.primary').click()
    expect((await registerResponse).status()).toBe(200)
    expect((await pendingLoginResponse).status()).toBe(200)
    expect((await pendingMeResponse).status()).toBe(200)
    await expect(memberPage.locator('.auth-card:visible .card-title')).toHaveText('审核中')

    const pendingAccess = await pendingMemberAccess(
      memberPage,
      [memberEmail, memberName, memberNickname],
    )
    expect(pendingAccess).toEqual({
      tokenLocated: true,
      requests: PENDING_MEMBER_REQUESTS.map(request => ({
        ...request,
        status: 403,
        code: 40301,
        dataIsNull: true,
        safeEnvelope: true,
      })),
    })

    await adminPage.locator('#admin-tab-users').click()
    await adminPage.locator('#user-status').selectOption('PENDING')
    const pendingUsersResponse = apiResponse(adminPage, '/api/v1/admin/users', 'GET')
    await adminPage.locator('#admin-panel-users .filter-rail .primary-button').click()
    expect((await pendingUsersResponse).status()).toBe(200)
    const memberCard = adminPage.locator('article.record-card').filter({ hasText: memberNickname })
    await expect(memberCard).toHaveCount(1)
    const approveResponse = apiResponse(adminPage, /^\/api\/v1\/admin\/users\/[^/]+$/, 'PATCH')
    await memberCard.locator('.action-button.positive').click()
    const governanceDialog = adminPage.locator('#governance-dialog')
    await expect(governanceDialog).toBeVisible()
    await governanceDialog.locator('#governance-confirm').click()
    const approval = await approveResponse
    expect(approval.status()).toBe(200)
    const memberId = new URL(approval.url()).pathname.split('/').at(-1) ?? ''
    expect(memberId).toMatch(/^[0-9a-f-]{36}$/i)
    await expect(governanceDialog).toBeHidden()
    await expect(memberCard).toHaveCount(0)

    const finalMeResponse = apiResponse(memberPage, '/api/v1/auth/me', 'GET')
    await memberPage.locator('.auth-card:visible .ym-btn.ghost').click()
    expect((await finalMeResponse).status()).toBe(200)
    await expect(memberPage.getByText('快捷入口', { exact: true })).toBeVisible()
    await expect(memberPage).toHaveURL(/#\/pages\/dashboard\/index$/)

    return {
      adminContext,
      adminPage,
      adminApi,
      memberContext,
      memberPage,
      memberApi,
      memberName,
      memberNickname,
      memberId,
      adminId,
      uniqueSuffix,
      ensureMemberAuthenticated: async (page: Page) => {
        const hasToken = await page.evaluate(() => {
          const uniApi = (window as typeof window & {
            uni?: { getStorageSync: (key: string) => unknown }
          }).uni
          const stored = uniApi?.getStorageSync('ym_access_token')
          return typeof stored === 'string' && stored.startsWith('enc:')
        })
        if (hasToken) return
        const authenticatedId = await login(page, memberEmail, memberPassword)
        expect(authenticatedId === memberId).toBe(true)
      },
      installRuntimePrivacySecrets: async (page: Page) => {
        await page.evaluate(({ email, realName, suffix }) => {
          sessionStorage.setItem('__ym_e2e_runtime_privacy_v1', JSON.stringify({
            email,
            realName,
            hiddenContact: `wx-map-private-${suffix}`,
          }))
        }, { email: memberEmail, realName: memberName, suffix: uniqueSuffix })
      },
      loginEmailAbsentFrom: async (page: Page) => !(await page.locator('body').innerText()).includes(memberEmail),
      loginEmailAbsentFromValue: (value: unknown) => !JSON.stringify(value).includes(memberEmail),
    }
  } catch (error) {
    try {
      await closeContexts(
        [adminContext, memberContext]
          .filter((context): context is BrowserContext => context !== null),
      )
    } catch (closeError) {
      throw new AggregateError([error, closeError], '成员创建失败且浏览器上下文关闭失败')
    }
    throw error
  }
}

export async function closeContexts(contexts: BrowserContext[]): Promise<void> {
  const settled = await Promise.allSettled(contexts.map(context => context.close()))
  const errors = settled
    .filter((result): result is PromiseRejectedResult => result.status === 'rejected')
    .map(result => result.reason)
  if (errors.length) throw new AggregateError(errors, '关闭浏览器上下文失败')
}
