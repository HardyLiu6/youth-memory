import { expect, test, type BrowserContext, type Locator, type Page, type Response } from '@playwright/test'
import {
  apiResponse,
  closeContexts,
  createActiveMember,
  observed,
  type ActiveMemberSession,
} from './support/real-admission'
import { matchesExactApiRequest } from './support/real-governance'
import { pngAvatar } from './support/media-samples'

type UnknownRecord = Record<string, unknown>

const DIRECTORY_PATH = '/#/pages/classmates/index'
const PROFILE_PATH = '/#/pages/profile/index?tab=info'
const SETTINGS_VISIBILITY_PATH = '/#/pages/settings/index?section=visibility'

const contactEditLabels = ['微信', 'QQ', '电话', '邮箱', '微博', '小红书', '抖音', '其他'] as const
const contactPublicLabels = ['微信', 'QQ', '手机', '邮箱', '微博', '小红书', '抖音', '其他'] as const
type BrowserDirectoryOperation =
  | 'list-absent'
  | 'list-hidden'
  | 'list-hidden-real-name'
  | 'list-published-avatar-hidden'
  | 'detail-absent'
  | 'detail-hidden'
  | 'detail-published-avatar-hidden'

function record(value: unknown): UnknownRecord | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as UnknownRecord
    : null
}

async function searchDirectory(
  page: Page,
  nickname: string,
) {
  const input = page.locator('.cl-search .cl-input input')
  await input.fill(nickname)
  const responsePromise = page.waitForResponse(response => matchesExactApiRequest(
    response.url(), response.request().method(), '/api/v1/users',
    { page: '1', pageSize: '20', keyword: nickname },
  ), { timeout: 15_000 })
  const action = page.locator('.cl-search .search-action').click({ timeout: 10_000 })
  const settled = await Promise.allSettled([responsePromise, action])
  if (settled.some(result => result.status === 'rejected')) {
    throw new Error('同学录搜索请求未完整收敛')
  }
  const response = settled[0].status === 'fulfilled' ? settled[0].value : null
  if (!response) throw new Error('同学录搜索未返回响应')
  expect(response.status()).toBe(200)
  const card = page.locator('.cl-grid .cl-card').filter({ hasText: nickname })
  return {
    targetCount: await card.count(),
    totalIsNonNegative: await page.locator('.section-title').evaluate((element) => (
      /^\d+\s位同学$/.test(element.textContent?.trim() ?? '')
    )),
  }
}

function initializeBrowserProfileSecrets(publicSuffix: string): void {
    const key = '__ym_e2e_profile_evidence_v1'
    const existing = sessionStorage.getItem(key)
    if (existing) return
    const phoneTail = publicSuffix.replace(/[^0-9]/g, '').padStart(8, '0').slice(-8)
    sessionStorage.setItem(key, JSON.stringify({
      realName: `真实姓名-${publicSuffix}`,
      className: `私密班级-${publicSuffix}`,
      major: `私密专业-${publicSuffix}`,
      bio: `私密简介-${publicSuffix}`,
      contacts: {
        '微信': `wx-private-${publicSuffix}`,
        QQ: `9${phoneTail}`,
        '电话': `139${phoneTail}`,
        '手机': `139${phoneTail}`,
        '邮箱': `private-${publicSuffix}@example.net`,
        '微博': `wb-private-${publicSuffix}`,
        '小红书': `xhs-private-${publicSuffix}`,
        '抖音': `dy-private-${publicSuffix}`,
        '其他': `other-private-${publicSuffix}`,
      },
    }))
}

async function installBrowserProfileSecrets(page: Page, publicSuffix: string): Promise<void> {
  await page.addInitScript(initializeBrowserProfileSecrets, publicSuffix)
  await page.evaluate(initializeBrowserProfileSecrets, publicSuffix)
}

async function fillBrowserProfileSecret(
  locator: Locator,
  field: 'realName' | 'className' | 'major' | 'bio',
): Promise<void> {
  const applied = await locator.evaluate((element: HTMLInputElement | HTMLTextAreaElement, key) => {
    const raw = sessionStorage.getItem('__ym_e2e_profile_evidence_v1')
    if (!raw) return false
    const secrets = JSON.parse(raw) as Record<string, unknown>
    const value = secrets[key]
    if (typeof value !== 'string') return false
    element.value = value
    element.dispatchEvent(new Event('input', { bubbles: true }))
    return true
  }, field)
  expect(applied).toBe(true)
}

async function fillBrowserContactSecret(locator: Locator, label: string): Promise<void> {
  const applied = await locator.evaluate((element: HTMLInputElement, contactLabel) => {
    const raw = sessionStorage.getItem('__ym_e2e_profile_evidence_v1')
    if (!raw) return false
    const secrets = JSON.parse(raw) as { contacts?: Record<string, unknown> }
    const value = secrets.contacts?.[contactLabel]
    if (typeof value !== 'string') return false
    element.value = value
    element.dispatchEvent(new Event('input', { bubbles: true }))
    return true
  }, label)
  expect(applied).toBe(true)
}

async function browserProfileEvidence(page: Page, mode: 'persisted' | 'revealed-wechat'): Promise<boolean> {
  return page.evaluate((evidenceMode) => {
    const raw = sessionStorage.getItem('__ym_e2e_profile_evidence_v1')
    if (!raw) return false
    const secrets = JSON.parse(raw) as {
      realName: string
      className: string
      major: string
      bio: string
      contacts: Record<string, string>
    }
    if (evidenceMode === 'revealed-wechat') {
      const row = Array.from(document.querySelectorAll('.contact-list .contact-row'))
        .find(row => row.textContent?.includes('微信'))
      const value = row?.querySelector('.contact-value')?.textContent?.trim()
      return value === secrets.contacts['微信']
    }
    const inputs = Array.from(document.querySelectorAll<HTMLInputElement>('[data-pane="info"] .fg-input input'))
    const bio = document.querySelector<HTMLTextAreaElement>('[data-pane="info"] .fg-textarea textarea')
    return inputs.length === 5
      && inputs[1]?.value === secrets.realName
      && inputs[2]?.value === '2027'
      && inputs[3]?.value === secrets.className
      && inputs[4]?.value === secrets.major
      && bio?.value === secrets.bio
  }, mode)
}

async function installBrowserRevealEvidence(page: Page): Promise<void> {
  const installed = await page.evaluate(() => {
    type BrowserRecord = Record<string, unknown>
    const host = window as typeof window & {
      uni?: { request: (options: BrowserRecord) => unknown }
      __ymRevealEvidence?: { durationIs60: boolean; responseAt: number }
    }
    const uniApi = host.uni
    if (!uniApi?.request) return false
    delete host.__ymRevealEvidence
    const originalRequest = uniApi.request
    uniApi.request = (options) => {
      const url = typeof options.url === 'string' ? options.url : ''
      if (!/\/contacts\/reveal$/.test(new URL(url, location.origin).pathname)) {
        return originalRequest.call(uniApi, options)
      }
      const success = options.success
      const fail = options.fail
      return originalRequest.call(uniApi, {
        ...options,
        success: (response: unknown) => {
          const result = response && typeof response === 'object' && !Array.isArray(response)
            ? response as BrowserRecord
            : null
          const envelope = result?.data && typeof result.data === 'object' && !Array.isArray(result.data)
            ? result.data as BrowserRecord
            : null
          const data = envelope?.data && typeof envelope.data === 'object' && !Array.isArray(envelope.data)
            ? envelope.data as BrowserRecord
            : null
          host.__ymRevealEvidence = {
            durationIs60: data?.displaySeconds === 60,
            responseAt: Date.now(),
          }
          uniApi.request = originalRequest
          if (typeof success === 'function') (success as (value: unknown) => void)(response)
        },
        fail: (error: unknown) => {
          uniApi.request = originalRequest
          if (typeof fail === 'function') (fail as (value: unknown) => void)(error)
        },
      })
    }
    return true
  })
  expect(installed).toBe(true)
}

async function browserRevealRecoveryEvidence(page: Page): Promise<{
  durationIs60: boolean
  recovered: boolean
  elapsedMs: number
}> {
  return page.evaluate(() => {
    const host = window as typeof window & {
      __ymRevealEvidence?: { durationIs60: boolean; responseAt: number }
    }
    const evidence = host.__ymRevealEvidence
    const row = Array.from(document.querySelectorAll('.contact-list .contact-row'))
      .find(item => item.textContent?.includes('微信'))
    const value = row?.querySelector('.contact-value')?.textContent?.trim() ?? ''
    const button = row?.querySelector('.reveal-btn')?.textContent?.trim() ?? ''
    const recovered = value.includes('*') && button === '查看明文'
    return {
      durationIs60: evidence?.durationIs60 === true,
      recovered,
      elapsedMs: recovered && evidence ? Date.now() - evidence.responseAt : 0,
    }
  })
}

async function runBoundedProductionUserApi(
  page: Page,
  operation: BrowserDirectoryOperation,
  targetId: string,
  publicKeyword: string,
  hiddenAvatarAssetId: string,
): Promise<{ safe: boolean; targetCount: number }> {
  const isList = operation.startsWith('list-')
  const expectedStatus = operation === 'detail-absent' ? 404 : 200
  const responsePromise = page.waitForResponse((response) => {
    const url = new URL(response.url())
    if (response.request().method() !== 'GET') return false
    if (!isList) return url.pathname === `/api/v1/users/${targetId}`
    return url.pathname === '/api/v1/users'
      && url.searchParams.get('page') === '1'
      && url.searchParams.get('pageSize') === '20'
      && Boolean(url.searchParams.get('keyword'))
  }, { timeout: 15_000 })
  const productionCall = page.evaluate(async ({ mode, userId, nickname, avatarId }) => {
    type BrowserRecord = Record<string, unknown>
    type CapturedResponse = { status: number; body: unknown }
    const fail = { completed: false, safe: false, targetCount: 0 }
    let timeoutId: ReturnType<typeof setTimeout> | undefined
    const operation = (async () => {
      const raw = sessionStorage.getItem('__ym_e2e_profile_evidence_v1')
      if (!raw) return fail
      const secrets = JSON.parse(raw) as {
        realName: string
        className: string
        major: string
        bio: string
        contacts: Record<string, string>
      }
      const runtimeSecrets = [
        secrets.realName, secrets.className, secrets.major, secrets.bio,
        ...Object.values(secrets.contacts), avatarId,
      ].filter(Boolean)
      const asRecord = (value: unknown): BrowserRecord | null => (
        value !== null && typeof value === 'object' && !Array.isArray(value)
          ? value as BrowserRecord
          : null
      )
      const exactKeys = (value: BrowserRecord, keys: readonly string[]) => {
        const actual = Object.keys(value).sort()
        const expected = [...keys].sort()
        return actual.length === expected.length && actual.every((key, index) => key === expected[index])
      }
      const genericSecret = /bearer\s|access[_-]?token|password|verification[_-]?code|invite[_-]?(?:code|plaintext)|encrypted[_-]?value|encryption[_-]?key|object[_-]?key|bucket[_-]?name|secret[_-]?key|x-amz|https?:\/\//i
      const directoryKeys = [
        'avatarAssetId', 'bio', 'className', 'contacts', 'currentCityCode', 'currentStatus',
        'graduationYear', 'major', 'nickname', 'realName', 'userId',
      ]
      const itemShape = (value: unknown) => {
        const item = asRecord(value)
        return Boolean(item && exactKeys(item, directoryKeys) && typeof item.userId === 'string')
      }
      let captured: CapturedResponse | null = null
      const uniApi = (window as typeof window & { uni?: { request: (options: BrowserRecord) => unknown } }).uni
      if (!uniApi?.request) return fail
      const originalRequest = uniApi.request
      uniApi.request = (options) => {
        const success = options.success
        return originalRequest.call(uniApi, {
          ...options,
          success: (response: unknown) => {
            const result = asRecord(response)
            captured = {
              status: typeof result?.statusCode === 'number' ? result.statusCode : 0,
              body: result?.data,
            }
            if (typeof success === 'function') (success as (value: unknown) => void)(response)
          },
        })
      }
      try {
        const modulePath = '/src/api/user.ts'
        const { userApi } = await import(/* @vite-ignore */ modulePath) as {
          userApi: {
            getDetail: (id: string) => Promise<unknown>
            listDirectory: (params: { page: number; pageSize: number; keyword: string }) => Promise<unknown>
          }
        }
        const keyword = mode === 'list-hidden-real-name' ? secrets.realName : nickname
        try {
          if (mode.startsWith('detail-')) await userApi.getDetail(userId)
          else await userApi.listDirectory({ page: 1, pageSize: 20, keyword })
        } catch {
          // 原始错误不离开浏览器，下方只检查捕获的安全响应。
        }
      } catch {
        return fail
      } finally {
        uniApi.request = originalRequest
      }

      const response = captured as CapturedResponse | null
      const envelope = asRecord(response?.body)
      if (!response || !envelope || !exactKeys(envelope, ['code', 'data', 'message', 'timestamp'])) return fail
      const serialized = JSON.stringify(envelope)
      const commonSafe = !genericSecret.test(serialized)
      if (mode === 'detail-absent') {
        return {
          completed: true,
          safe: response.status === 404 && envelope.code === 40400
            && envelope.message === '资源不存在' && envelope.data === null
            && commonSafe && runtimeSecrets.every(secret => !serialized.includes(secret)),
          targetCount: 0,
        }
      }
      if (response.status !== 200 || envelope.code !== 0 || envelope.message !== '成功' || !commonSafe) return fail
      const pageData = mode.startsWith('list-') ? asRecord(envelope.data) : null
      if (pageData && !exactKeys(pageData, ['items', 'page', 'pageSize', 'total'])) return fail
      const data = mode.startsWith('detail-') ? [envelope.data] : pageData?.items
      const items = Array.isArray(data) ? data : []
      if (!items.every(itemShape)) return fail
      const targets = items.filter(item => asRecord(item)?.userId === userId)
      if (mode === 'list-absent' || mode === 'list-hidden-real-name') {
        return {
          completed: true,
          safe: targets.length === 0 && runtimeSecrets.every(secret => !serialized.includes(secret)),
          targetCount: targets.length,
        }
      }
      const target = asRecord(targets[0])
      if (targets.length !== 1 || !target) return { completed: true, safe: false, targetCount: targets.length }
      const contacts = Array.isArray(target.contacts) ? target.contacts : []
      const rawContactsAbsent = Object.values(secrets.contacts).every(secret => !serialized.includes(secret))
      const baseMatches = target.className === secrets.className
        && target.major === secrets.major && target.bio === secrets.bio
        && target.avatarAssetId === null && !serialized.includes(avatarId)
      const hidden = target.realName === null && contacts.length === 0
      const published = target.realName === secrets.realName && contacts.length === 8 && rawContactsAbsent
      return {
        completed: true,
        safe: baseMatches && (mode.includes('published') ? published : hidden),
        targetCount: targets.length,
      }
    })().catch(() => fail)
    const timeout = new Promise<typeof fail>((resolve) => {
      timeoutId = setTimeout(() => resolve(fail), 10_000)
    })
    const result = await Promise.race([operation, timeout])
    if (timeoutId !== undefined) clearTimeout(timeoutId)
    return result
  }, { mode: operation, userId: targetId, nickname: publicKeyword, avatarId: hiddenAvatarAssetId })
  const settled = await Promise.allSettled([responsePromise, productionCall])
  if (settled.some(result => result.status === 'rejected')) {
    throw new Error('同学录生产 API 证据请求未完整收敛')
  }
  const response = settled[0].status === 'fulfilled' ? settled[0].value : null
  const evidence = settled[1].status === 'fulfilled' ? settled[1].value : null
  if (!response || !evidence?.completed) throw new Error('同学录生产 API 证据请求超时')
  expect(response.status()).toBe(expectedStatus)
  return { safe: evidence.safe, targetCount: evidence.targetCount }
}

async function uploadHiddenAvatar(page: Page): Promise<string> {
  await page.locator('[data-nav="card"]').first().click({ timeout: 10_000 })
  const uploadButton = page.getByRole('button', { name: '上传或替换头像' })
  const chooserSettled = await Promise.allSettled([
    page.waitForEvent('filechooser'),
    uploadButton.click(),
  ])
  if (chooserSettled.some(result => result.status === 'rejected')) {
    throw new Error('头像文件选择请求未完整收敛')
  }
  const chooser = chooserSettled[0].status === 'fulfilled' ? chooserSettled[0].value : null
  if (!chooser) throw new Error('头像文件选择器未就绪')
  const uploadResponse = apiResponse(page, '/api/v1/users/me/avatar', 'POST')
  const response = await settleResponseAction(uploadResponse, chooser.setFiles(await pngAvatar()))
  expect(response.status()).toBe(200)
  const data = record(await envelopeData(response))
  const assetId = typeof data?.id === 'string' ? data.id : ''
  expect(/^[0-9a-f-]{36}$/i.test(assetId)).toBe(true)
  return assetId
}

async function performUnifiedProfileSave(page: Page): Promise<void> {
  const responsePromises = [
    apiResponse(page, '/api/v1/users/me', 'PUT'),
    apiResponse(page, '/api/v1/users/me/contacts', 'PUT'),
    apiResponse(page, '/api/v1/food-map/me', 'PUT'),
  ]
  const action = page.locator('.tb-btn.primary').click({ timeout: 10_000 })
  const settled = await Promise.allSettled([...responsePromises, action])
  if (settled.some(result => result.status === 'rejected')) {
    throw new Error('统一资料保存请求未完整收敛')
  }
  const statuses = settled.slice(0, 3).map(result => (
    result.status === 'fulfilled' ? (result.value as Response).status() : null
  ))
  expect(statuses).toEqual([200, 200, 200])
  await expect(page.locator('.tb-btn.primary')).toHaveAttribute('aria-busy', 'false')
  await expect(page.locator('.tb-btn.primary')).not.toBeDisabled()
}

async function expectAvatarStillPrivateAfterRepublish(page: Page, assetId: string): Promise<void> {
  const responsePromise = apiResponse(page, `/api/v1/media/${assetId}/access-url`, 'GET')
  const productionCall = page.evaluate(async (hiddenAssetId) => {
    const fail = { completed: false, rejectedSafely: false }
    let timeoutId: ReturnType<typeof setTimeout> | undefined
    const operation = (async () => {
      try {
        const modulePath = '/src/api/media.ts'
        const { mediaApi } = await import(/* @vite-ignore */ modulePath) as {
          mediaApi: { getAccessUrl: (id: string) => Promise<unknown> }
        }
        try {
          await mediaApi.getAccessUrl(hiddenAssetId)
          return { completed: true, rejectedSafely: false }
        } catch (error) {
          const candidate = error as { code?: unknown; statusCode?: unknown }
          return {
            completed: true,
            rejectedSafely: candidate.code === 40400 && candidate.statusCode === 404,
          }
        }
      } catch {
        return fail
      }
    })().catch(() => fail)
    const timeout = new Promise<typeof fail>((resolve) => {
      timeoutId = setTimeout(() => resolve(fail), 10_000)
    })
    const result = await Promise.race([operation, timeout])
    if (timeoutId !== undefined) clearTimeout(timeoutId)
    return result
  }, assetId)
  const settled = await Promise.allSettled([responsePromise, productionCall])
  if (settled.some(result => result.status === 'rejected')) {
    throw new Error('隐藏头像授权证据请求未完整收敛')
  }
  const response = settled[0].status === 'fulfilled' ? settled[0].value : null
  const evidence = settled[1].status === 'fulfilled' ? settled[1].value : null
  expect({ status: response?.status(), completed: evidence?.completed, rejectedSafely: evidence?.rejectedSafely })
    .toEqual({ status: 404, completed: true, rejectedSafely: true })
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

async function settleResponseAction(
  responsePromise: Promise<Response>,
  action: Promise<unknown>,
): Promise<Response> {
  const settled = await Promise.allSettled([responsePromise, action])
  if (settled.some(result => result.status === 'rejected')) {
    throw new Error('资料联调请求未完整收敛')
  }
  const response = settled[0].status === 'fulfilled' ? settled[0].value : null
  if (!response) throw new Error('资料联调请求未返回响应')
  return response
}

async function setDirectoryVisibility(
  page: Page,
  enabled: boolean,
) {
  const initialProfileResponse = apiResponse(page, '/api/v1/users/me', 'GET')
  const navigation = page.url().includes(SETTINGS_VISIBILITY_PATH.slice(1))
    ? page.reload()
    : page.goto(SETTINGS_VISIBILITY_PATH)
  expect((await settleResponseAction(initialProfileResponse, navigation)).status()).toBe(200)
  const directorySwitch = page.getByRole('switch', { name: '出现在同学录' })
  if (await directorySwitch.getAttribute('aria-checked') !== String(enabled)) {
    const updateResponse = apiResponse(page, '/api/v1/users/me', 'PUT')
    expect((await settleResponseAction(
      updateResponse,
      directorySwitch.click({ timeout: 10_000 }),
    )).status()).toBe(200)
  }
  await expect(directorySwitch).toHaveAttribute('aria-checked', String(enabled))
  const reloadResponse = apiResponse(page, '/api/v1/users/me', 'GET')
  expect((await settleResponseAction(reloadResponse, page.reload())).status()).toBe(200)
  await expect(page.getByRole('switch', { name: '出现在同学录' })).toHaveAttribute(
    'aria-checked',
    String(enabled),
  )
}

async function closeProfilePrivacy(
  page: Page,
): Promise<void> {
  await page.goto('about:blank')
  const loadResponse = apiResponse(page, '/api/v1/users/me', 'GET')
  expect((await settleResponseAction(loadResponse, page.goto(PROFILE_PATH))).status()).toBe(200)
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
      await fillBrowserContactSecret(item.locator('.fg-input input'), label)
      await item.locator('.switch').click({ timeout: 10_000 })
      changed = true
    }
  }
  if (changed) await performUnifiedProfileSave(page)
  await setDirectoryVisibility(page, false)
}

async function expectOwnPrivacyClosed(page: Page, expectedContactCount?: number): Promise<void> {
  const responsePromise = apiResponse(page, '/api/v1/users/me', 'GET')
  const response = await settleResponseAction(responsePromise, page.reload())
  expect(response.status()).toBe(200)
  const data = record(await envelopeData(response))
  const rawContacts = data?.contacts
  const contacts = Array.isArray(rawContacts) ? rawContacts : []
  const safeState = {
    directoryVisible: data?.directoryVisible,
    showRealName: data?.showRealName,
    showAvatar: data?.showAvatar,
    everyContactHidden: contacts.every(contact => record(contact)?.visibleToActiveUsers === false),
  }
  expect(safeState).toEqual({
    directoryVisible: false,
    showRealName: false,
    showAvatar: false,
    everyContactHidden: true,
  })
  if (expectedContactCount !== undefined) expect(contacts.length).toBe(expectedContactCount)
}

test('真实后端完成默认隐藏、资料联系方式、同学录查看与关闭展示闭环', async ({ browser }) => {
  test.setTimeout(220_000)
  const contexts: BrowserContext[] = []
  let session: ActiveMemberSession | null = null
  let primaryError: unknown = null
  const cleanupErrors: unknown[] = []
  let hiddenAvatarAssetId = ''

  try {
    session = await createActiveMember(browser)
    contexts.push(session.adminContext, session.memberContext)
    const { adminPage: viewerPage, memberPage, memberNickname, uniqueSuffix } = session
    await Promise.all([
      installBrowserProfileSecrets(memberPage, uniqueSuffix),
      installBrowserProfileSecrets(viewerPage, uniqueSuffix),
    ])

    const initialDirectoryResponse = apiResponse(viewerPage, '/api/v1/users', 'GET')
    expect((await settleResponseAction(
      initialDirectoryResponse,
      viewerPage.goto(DIRECTORY_PATH),
    )).status()).toBe(200)
    const hiddenResult = await searchDirectory(viewerPage, memberNickname)
    expect(hiddenResult.totalIsNonNegative).toBe(true)
    expect(hiddenResult.targetCount).toBe(0)
    expect(await session.loginEmailAbsentFrom(viewerPage)).toBe(true)
    await expect(viewerPage.locator('.cl-grid .cl-card').filter({ hasText: memberNickname })).toHaveCount(0)

    const loadProfileResponse = apiResponse(memberPage, '/api/v1/users/me', 'GET')
    expect((await settleResponseAction(
      loadProfileResponse,
      memberPage.goto(PROFILE_PATH),
    )).status()).toBe(200)
    await dismissTweaks(memberPage)
    hiddenAvatarAssetId = await uploadHiddenAvatar(memberPage)
    await memberPage.locator('[data-nav="info"]').first().click({ timeout: 10_000 })
    const infoPane = memberPage.locator('[data-pane="info"]')
    const profileInputs = infoPane.locator('.fg-input input')
    await expect(profileInputs).toHaveCount(5)
    await profileInputs.nth(0).fill(memberNickname)
    await fillBrowserProfileSecret(profileInputs.nth(1), 'realName')
    await profileInputs.nth(2).fill('2027')
    await fillBrowserProfileSecret(profileInputs.nth(3), 'className')
    await fillBrowserProfileSecret(profileInputs.nth(4), 'major')
    await fillBrowserProfileSecret(infoPane.locator('.fg-textarea textarea'), 'bio')
    const realNameSwitch = infoPane.locator('.fg-with-switch .switch')
    await expect(realNameSwitch).not.toHaveClass(/\bon\b/)

    await memberPage.locator('[data-nav="contact"]').first().click({ timeout: 10_000 })
    const contactPane = memberPage.locator('[data-pane="contact"]')
    await expect(contactPane.locator('.contact-item')).toHaveCount(0)
    for (const label of contactEditLabels) {
      await contactPane.locator('.add-contact').click({ timeout: 10_000 })
      await contactPane.locator('.contact-type-option').filter({ hasText: label }).click({ timeout: 10_000 })
      const item = contactPane.locator('.contact-item').filter({ hasText: label })
      await expect(item).toHaveCount(1)
      await fillBrowserContactSecret(item.locator('.fg-input input'), label)
      await expect(item.locator('.ci-vis')).toHaveText('未公开')
    }

    await performUnifiedProfileSave(memberPage)

    const persistedProfileResponse = apiResponse(memberPage, '/api/v1/users/me', 'GET')
    expect((await settleResponseAction(
      persistedProfileResponse,
      memberPage.reload(),
    )).status()).toBe(200)
    await memberPage.locator('[data-nav="info"]').first().click({ timeout: 10_000 })
    expect(await browserProfileEvidence(memberPage, 'persisted')).toBe(true)
    await expect(memberPage.locator('[data-pane="info"] .fg-with-switch .switch')).not.toHaveClass(/\bon\b/)

    await viewerPage.goto(DIRECTORY_PATH)
    expect(await searchDirectory(viewerPage, memberNickname)).toMatchObject({ targetCount: 0 })
    expect(await runBoundedProductionUserApi(
      viewerPage, 'list-absent', session.memberId, memberNickname, hiddenAvatarAssetId,
    )).toEqual({ safe: true, targetCount: 0 })
    expect(await runBoundedProductionUserApi(
      viewerPage, 'detail-absent', session.memberId, memberNickname, hiddenAvatarAssetId,
    )).toEqual({ safe: true, targetCount: 0 })

    await setDirectoryVisibility(memberPage, true)

    await viewerPage.goto(DIRECTORY_PATH)
    expect(await searchDirectory(viewerPage, memberNickname)).toMatchObject({ targetCount: 1 })
    expect(await runBoundedProductionUserApi(
      viewerPage, 'list-hidden', session.memberId, memberNickname, hiddenAvatarAssetId,
    )).toEqual({ safe: true, targetCount: 1 })
    expect(await runBoundedProductionUserApi(
      viewerPage, 'detail-hidden', session.memberId, memberNickname, hiddenAvatarAssetId,
    )).toEqual({ safe: true, targetCount: 1 })
    expect(await runBoundedProductionUserApi(
      viewerPage, 'list-hidden-real-name', session.memberId, memberNickname, hiddenAvatarAssetId,
    )).toEqual({ safe: true, targetCount: 0 })

    const republishProfileResponse = apiResponse(memberPage, '/api/v1/users/me', 'GET')
    expect((await settleResponseAction(
      republishProfileResponse,
      memberPage.goto(PROFILE_PATH),
    )).status()).toBe(200)
    await dismissTweaks(memberPage)
    await memberPage.locator('[data-nav="info"]').first().click({ timeout: 10_000 })
    const publishRealNameSwitch = memberPage.locator('[data-pane="info"] .fg-with-switch .switch')
    await expect(publishRealNameSwitch).not.toHaveClass(/\bon\b/)
    await publishRealNameSwitch.click({ timeout: 10_000 })
    await expect(publishRealNameSwitch).toHaveClass(/\bon\b/)
    await memberPage.locator('[data-nav="contact"]').first().click({ timeout: 10_000 })
    const publishContactPane = memberPage.locator('[data-pane="contact"]')
    for (const label of contactPublicLabels) {
      const item = publishContactPane.locator('.contact-item').filter({ hasText: label })
      await fillBrowserContactSecret(item.locator('.fg-input input'), label)
      await item.locator('.switch').click({ timeout: 10_000 })
      await expect(item.locator('.ci-vis')).toHaveText('已公开')
    }
    await performUnifiedProfileSave(memberPage)

    await viewerPage.goto(DIRECTORY_PATH)
    const visibleResult = await searchDirectory(viewerPage, memberNickname)
    expect(visibleResult.totalIsNonNegative).toBe(true)
    expect(visibleResult.targetCount).toBe(1)
    const republishedListEvidence = await runBoundedProductionUserApi(
      viewerPage, 'list-published-avatar-hidden', session.memberId, memberNickname, hiddenAvatarAssetId,
    )
    expect(republishedListEvidence).toEqual({ safe: true, targetCount: 1 })
    const republishedDetailEvidence = await runBoundedProductionUserApi(
      viewerPage, 'detail-published-avatar-hidden', session.memberId, memberNickname, hiddenAvatarAssetId,
    )
    expect(republishedDetailEvidence).toEqual({ safe: true, targetCount: 1 })
    const memberCard = viewerPage.locator('.cl-grid .cl-card').filter({ hasText: memberNickname })
    await expect(memberCard).toHaveCount(1)
    await expect(memberCard.locator('.avatar-image')).toHaveCount(0)
    await expect(memberCard.locator('.avatar:not(.avatar-image)')).toBeVisible()
    await expectAvatarStillPrivateAfterRepublish(viewerPage, hiddenAvatarAssetId)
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
    await installBrowserRevealEvidence(viewerPage)
    const revealResponsePromise = apiResponse(
      viewerPage,
      `/api/v1/users/${session.memberId}/contacts/reveal`,
      'POST',
    )
    const revealAction = wechatRow.locator('.reveal-btn').click({ timeout: 10_000 })
    const revealSettled = await Promise.allSettled([revealResponsePromise, revealAction])
    if (revealSettled.some(result => result.status === 'rejected')) {
      throw new Error('联系方式查看请求未完整收敛')
    }
    const revealResponse = revealSettled[0].status === 'fulfilled' ? revealSettled[0].value : null
    if (!revealResponse) throw new Error('联系方式查看未返回响应')
    expect(revealResponse.status()).toBe(200)
    const revealRequestBody = record(revealResponse.request().postDataJSON())
    expect(revealRequestBody?.contactType === 'WECHAT').toBe(true)
    await expect(wechatRow.locator('.reveal-btn')).toHaveText(/^(5[5-9]|60)s$/)
    expect(await browserProfileEvidence(viewerPage, 'revealed-wechat')).toBe(true)
    expect(await browserRevealRecoveryEvidence(viewerPage)).toEqual({
      durationIs60: true,
      recovered: false,
      elapsedMs: 0,
    })

    let recoveryElapsedMs = 0
    await expect.poll(
      async () => {
        const evidence = await browserRevealRecoveryEvidence(viewerPage)
        if (evidence.recovered) recoveryElapsedMs = evidence.elapsedMs
        return evidence.durationIs60 && evidence.recovered
      },
      { timeout: 65_000, intervals: [1_000] },
    ).toBe(true)
    // 从生产 API 响应触发明文展示计时，与页面倒计时器使用同一浏览器时钟。
    expect(recoveryElapsedMs).toBeGreaterThanOrEqual(58_000)
    expect(recoveryElapsedMs).toBeLessThanOrEqual(65_000)

    await closeProfilePrivacy(memberPage)
    await expectOwnPrivacyClosed(memberPage, 8)
    await viewerPage.goto(DIRECTORY_PATH)
    const removedResult = await searchDirectory(viewerPage, memberNickname)
    expect(removedResult.targetCount).toBe(0)
    expect(await session.loginEmailAbsentFrom(viewerPage)).toBe(true)
    expect(await runBoundedProductionUserApi(
      viewerPage, 'list-absent', session.memberId, memberNickname, hiddenAvatarAssetId,
    )).toEqual({ safe: true, targetCount: 0 })
    expect(await viewerPage.locator('.cl-grid .cl-card').filter({ hasText: memberNickname }).count()).toBe(0)
    expect(await runBoundedProductionUserApi(
      viewerPage, 'detail-absent', session.memberId, memberNickname, hiddenAvatarAssetId,
    )).toEqual({ safe: true, targetCount: 0 })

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
        await closeProfilePrivacy(session.memberPage)
        await expectOwnPrivacyClosed(session.memberPage)
        if (!session.adminPage.isClosed()) {
          expect(await runBoundedProductionUserApi(
            session.adminPage, 'detail-absent', session.memberId,
            session.memberNickname, hiddenAvatarAssetId,
          )).toEqual({ safe: true, targetCount: 0 })
        }
      } catch (error) {
        cleanupErrors.push(error)
      }
    }
    try {
      await closeContexts(contexts)
    } catch (error) {
      cleanupErrors.push(error)
    }
  }

  if (primaryError && cleanupErrors.length) {
    throw new AggregateError([primaryError, ...cleanupErrors], '资料 E2E 主流程失败且隐私清理或终态回查未通过')
  }
  if (primaryError) throw primaryError
  if (cleanupErrors.length) throw new AggregateError(cleanupErrors, '资料 E2E 隐私清理或终态回查失败')
})
