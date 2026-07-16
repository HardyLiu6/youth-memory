import { expect, test, type BrowserContext, type Page, type Response } from '@playwright/test'

declare const process: { env: Record<string, string | undefined> }

interface ApiObservation {
  path: string
  status: number
}

type UnknownRecord = Record<string, unknown>

const AUTH_PATH = '/#/pages/auth/index?view=login'
const ADMIN_PATH = '/#/pages/admin/index'

function requiredEnvironment(name: 'E2E_ADMIN_EMAIL' | 'E2E_ADMIN_PASSWORD' | 'E2E_MAILPIT_URL'): string {
  const value = process.env[name]
  if (!value) throw new Error(`缺少真实 E2E 环境变量：${name}`)
  return value
}

function observeApi(page: Page): ApiObservation[] {
  const observations: ApiObservation[] = []
  page.on('response', (response) => {
    const { pathname } = new URL(response.url())
    if (pathname.startsWith('/api/v1/')) observations.push({ path: pathname, status: response.status() })
  })
  return observations
}

function observed(
  observations: ApiObservation[],
  path: string,
  status?: number,
): boolean {
  return observations.some(item => item.path === path && (status === undefined || item.status === status))
}

function apiResponse(page: Page, path: string, method?: string): Promise<Response> {
  return page.waitForResponse((response) => {
    const request = response.request()
    return new URL(response.url()).pathname === path
      && (!method || request.method() === method)
  })
}

async function fillVisibleTextboxes(page: Page, values: readonly string[]): Promise<void> {
  const textboxes = page.getByRole('textbox')
  await expect(textboxes).toHaveCount(values.length)
  for (const [index, value] of values.entries()) await textboxes.nth(index).fill(value)
}

async function fillVisibleAuthInputs(page: Page, values: readonly string[]): Promise<void> {
  const inputs = page.locator('.auth-card:visible input')
  await expect(inputs).toHaveCount(values.length)
  for (const [index, value] of values.entries()) await inputs.nth(index).fill(value)
}

async function login(page: Page, email: string, password: string): Promise<void> {
  await page.goto(AUTH_PATH)
  await fillVisibleTextboxes(page, [email, password])
  const loginResponse = apiResponse(page, '/api/v1/auth/login', 'POST')
  const meResponse = apiResponse(page, '/api/v1/auth/me', 'GET')
  await page.locator('.auth-card:visible .ym-btn.primary').click()
  expect((await loginResponse).status()).toBe(200)
  expect((await meResponse).status()).toBe(200)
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

async function waitForVerificationCode(mailpitUrl: string, recipient: string): Promise<string> {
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

async function pendingMemberAccess(page: Page): Promise<{ status: number; code: number | null }> {
  return page.evaluate(async () => {
    const storage = (window as typeof window & {
      uni?: { getStorageSync: (key: string) => unknown }
    }).uni
    const stored = storage?.getStorageSync('ym_access_token')
    if (typeof stored !== 'string' || !stored.startsWith('enc:')) return { status: 0, code: null }

    let token = ''
    try {
      token = decodeURIComponent(escape(atob(stored.slice(4))))
    } catch {
      return { status: 0, code: null }
    }
    const response = await fetch('/api/v1/users?page=1&pageSize=1', {
      headers: { Authorization: `Bearer ${token}` },
    })
    token = ''
    let code: number | null = null
    try {
      const body = await response.json() as { code?: unknown }
      if (typeof body.code === 'number') code = body.code
    } catch {
      // 只返回状态与业务码，不让响应正文或令牌跨出浏览器上下文。
    }
    return { status: response.status, code }
  })
}

async function closeContexts(contexts: BrowserContext[]): Promise<void> {
  await Promise.allSettled(contexts.map(context => context.close()))
}

test('真实后端完成邀请码注册、待审核隔离与管理员通过闭环', async ({ browser }) => {
  const adminEmail = requiredEnvironment('E2E_ADMIN_EMAIL')
  const adminPassword = requiredEnvironment('E2E_ADMIN_PASSWORD')
  const mailpitUrl = requiredEnvironment('E2E_MAILPIT_URL')
  const unique = `${Date.now()}-${globalThis.crypto.randomUUID().slice(0, 8)}`
  const memberEmail = `admission-${unique}@example.test`
  const memberPassword = `Ym!${globalThis.crypto.randomUUID()}Aa9`
  const memberName = `准入测试${unique.slice(-8)}`
  const memberNickname = `同学${unique.slice(-8)}`
  const contexts: BrowserContext[] = []

  try {
    const adminContext = await browser.newContext()
    contexts.push(adminContext)
    const adminPage = await adminContext.newPage()
    const adminApi = observeApi(adminPage)
    await login(adminPage, adminEmail, adminPassword)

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

    const pendingContext = await browser.newContext()
    contexts.push(pendingContext)
    const pendingPage = await pendingContext.newPage()
    const memberApi = observeApi(pendingPage)
    await pendingPage.goto(AUTH_PATH)
    await pendingPage.getByText('凭邀请码注册', { exact: true }).click()
    await expect(pendingPage.locator('.auth-card:visible .card-title')).toHaveText('创建账号')
    await fillVisibleAuthInputs(pendingPage, [inviteCode, memberEmail, '', memberPassword, memberPassword])

    const sendCodeResponse = apiResponse(pendingPage, '/api/v1/auth/send-verify-code', 'POST')
    await pendingPage.locator('.auth-card:visible .send-code-btn').click()
    expect((await sendCodeResponse).status()).toBe(200)
    const verificationCode = await waitForVerificationCode(mailpitUrl, memberEmail)
    await pendingPage.locator('.auth-card:visible input').nth(2).fill(verificationCode)
    await pendingPage.locator('.auth-card:visible .ym-btn.primary').click()

    await expect(pendingPage.locator('.auth-card:visible .card-title')).toHaveText('完善资料')
    await fillVisibleAuthInputs(pendingPage, [memberName, memberNickname, '2026', '测试班', '计算机'])
    const registerResponse = apiResponse(pendingPage, '/api/v1/auth/register', 'POST')
    const pendingLoginResponse = apiResponse(pendingPage, '/api/v1/auth/login', 'POST')
    const pendingMeResponse = apiResponse(pendingPage, '/api/v1/auth/me', 'GET')
    await pendingPage.locator('.auth-card:visible .btn-row .ym-btn.primary').click()
    expect((await registerResponse).status()).toBe(200)
    expect((await pendingLoginResponse).status()).toBe(200)
    expect((await pendingMeResponse).status()).toBe(200)
    await expect(pendingPage.locator('.auth-card:visible .card-title')).toHaveText('审核中')

    const pendingAccess = await pendingMemberAccess(pendingPage)
    expect(pendingAccess).toEqual({ status: 403, code: 40301 })

    await adminPage.locator('#admin-tab-users').click()
    await adminPage.locator('#user-status').selectOption('PENDING')
    const pendingUsersResponse = apiResponse(adminPage, '/api/v1/admin/users', 'GET')
    await adminPage.locator('#admin-panel-users .filter-rail .primary-button').click()
    expect((await pendingUsersResponse).status()).toBe(200)
    const memberCard = adminPage.locator('article.record-card').filter({ hasText: memberNickname })
    await expect(memberCard).toHaveCount(1)
    const approveResponse = adminPage.waitForResponse((response) => (
      response.request().method() === 'PATCH'
      && /^\/api\/v1\/admin\/users\/[^/]+$/.test(new URL(response.url()).pathname)
    ))
    await memberCard.locator('.action-button.positive').click()
    const governanceDialog = adminPage.locator('#governance-dialog')
    await expect(governanceDialog).toBeVisible()
    await governanceDialog.locator('#governance-confirm').click()
    expect((await approveResponse).status()).toBe(200)
    await expect(governanceDialog).toBeHidden()
    await expect(memberCard).toHaveCount(0)

    const finalMeResponse = apiResponse(pendingPage, '/api/v1/auth/me', 'GET')
    await pendingPage.locator('.auth-card:visible .ym-btn.ghost').click()
    expect((await finalMeResponse).status()).toBe(200)
    await expect(pendingPage.getByText('快捷入口', { exact: true })).toBeVisible()
    await expect(pendingPage).toHaveURL(/#\/pages\/dashboard\/index$/)

    expect(observed(adminApi, '/api/v1/auth/login', 200)).toBe(true)
    expect(observed(adminApi, '/api/v1/auth/me', 200)).toBe(true)
    expect(observed(adminApi, '/api/v1/admin/invite-codes', 200)).toBe(true)
    expect(observed(adminApi, '/api/v1/admin/users', 200)).toBe(true)
    expect(adminApi.some(item => item.path.startsWith('/api/v1/admin/users/') && item.status === 200)).toBe(true)
    expect(observed(memberApi, '/api/v1/auth/send-verify-code', 200)).toBe(true)
    expect(observed(memberApi, '/api/v1/auth/register', 200)).toBe(true)
    expect(observed(memberApi, '/api/v1/users', 403)).toBe(true)
    expect(memberApi.filter(item => item.path === '/api/v1/auth/me' && item.status === 200)).toHaveLength(2)
  } finally {
    await closeContexts(contexts)
  }
})
