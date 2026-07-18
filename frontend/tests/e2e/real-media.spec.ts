import { expect, test, type BrowserContext, type Page, type Response } from '@playwright/test'
import {
  apiResponse,
  closeContexts,
  createActiveMember,
  type ActiveMemberSession,
} from './support/real-admission'
import { gpsExifJpeg, parseExifGps, pngAvatar, rejectedSamples, type UploadSample } from './support/media-samples'

type UnknownRecord = Record<string, unknown>

interface AccessEvidence {
  status: number
  code: number | null
  ttl?: unknown
  queryTtl?: number
  signedStatus?: number
  signedType?: string | null
  unsignedStatus?: number
  gps?: ReturnType<typeof parseExifGps>
}

const PROFILE_PATH = '/#/pages/profile/index?tab=info'
const SETTINGS_VISIBILITY_PATH = '/#/pages/settings/index?section=visibility'
const SAFE_FORBIDDEN = /object(?:Key|[_-]key)|bucket(?:Name|[_-]name)?|access(?:Key|[_-]key)|secret(?:Key|[_-]key)|minio|x-amz|(?:access[_-]?)?url|https?:\/\/|avatars|declared-wrong|extension-wrong|invalid\.jpg|unsupported\.gif|oversized\.jpg/i

function record(value: unknown): UnknownRecord | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as UnknownRecord : null
}

async function uploadResult(response: Response) {
  const envelope = record(await response.json())
  const data = record(envelope?.data)
  return {
    status: response.status(),
    code: typeof envelope?.code === 'number' ? envelope.code : null,
    id: typeof data?.id === 'string' ? data.id : '',
    purpose: data?.purpose,
    contentType: data?.contentType,
    sizePositive: typeof data?.sizeBytes === 'number' && data.sizeBytes > 0,
    dimensionsPositive: typeof data?.width === 'number' && data.width > 0
      && typeof data?.height === 'number' && data.height > 0,
    safe: !SAFE_FORBIDDEN.test(JSON.stringify(envelope)),
  }
}

async function setFilesWithKeyboard(
  page: Page,
  key: 'Enter' | 'Space',
  sample: UploadSample,
): Promise<Response> {
  const uploadButton = page.getByRole('button', { name: '上传或替换头像' })
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    uploadButton.press(key),
  ])
  const responsePromise = apiResponse(page, '/api/v1/users/me/avatar', 'POST')
  const [, response] = await Promise.all([chooser.setFiles(sample), responsePromise])
  return response
}

async function setFilesByClick(page: Page, sample: UploadSample): Promise<Response> {
  const uploadButton = page.getByRole('button', { name: '上传或替换头像' })
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    uploadButton.click(),
  ])
  const responsePromise = apiResponse(page, '/api/v1/users/me/avatar', 'POST')
  const [, response] = await Promise.all([chooser.setFiles(sample), responsePromise])
  return response
}

async function accessEvidence(page: Page, assetId: string, inspectObject: boolean): Promise<AccessEvidence> {
  if (!inspectObject) return page.evaluate(async (id) => {
    const storage = (window as typeof window & { uni?: { getStorageSync: (key: string) => unknown } }).uni
    const stored = storage?.getStorageSync('ym_access_token')
    if (typeof stored !== 'string' || !stored.startsWith('enc:')) return { status: 0, code: null }
    let token = ''
    try { token = decodeURIComponent(escape(atob(stored.slice(4)))) } catch { return { status: 0, code: null } }
    const response = await fetch(`/api/v1/media/${encodeURIComponent(id)}/access-url`, {
      headers: { Authorization: `Bearer ${token}` },
    })
    token = ''
    let body: { code?: unknown, data?: { url?: unknown, expiresInSeconds?: unknown } } = {}
    try { body = await response.json() } catch { /* 响应正文不离开浏览器上下文。 */ }
    return { status: response.status, code: typeof body.code === 'number' ? body.code : null }
  }, assetId)

  const remote = await page.evaluateHandle(async (id) => {
    const storage = (window as typeof window & { uni?: { getStorageSync: (key: string) => unknown } }).uni
    const stored = storage?.getStorageSync('ym_access_token')
    if (typeof stored !== 'string' || !stored.startsWith('enc:')) {
      return { evidence: { status: 0, code: null }, bytes: new Uint8Array() }
    }
    let token = ''
    try { token = decodeURIComponent(escape(atob(stored.slice(4)))) } catch {
      return { evidence: { status: 0, code: null }, bytes: new Uint8Array() }
    }
    const response = await fetch(`/api/v1/media/${encodeURIComponent(id)}/access-url`, {
      headers: { Authorization: `Bearer ${token}` },
    })
    token = ''
    let body: { code?: unknown, data?: { url?: unknown, expiresInSeconds?: unknown } } = {}
    try { body = await response.json() } catch { /* 响应正文不离开浏览器上下文。 */ }
    if (!response.ok || typeof body.data?.url !== 'string') {
      return {
        evidence: { status: response.status, code: typeof body.code === 'number' ? body.code : null },
        bytes: new Uint8Array(),
      }
    }
    const signedUrl = body.data.url
    const parsed = new URL(signedUrl)
    const queryTtl = Number(parsed.searchParams.get('X-Amz-Expires'))
    const signed = await fetch(signedUrl)
    const bytes = new Uint8Array(await signed.arrayBuffer())
    parsed.search = ''
    const unsigned = await fetch(parsed.toString())
    return {
      evidence: {
        status: response.status,
        code: typeof body.code === 'number' ? body.code : null,
        ttl: body.data.expiresInSeconds,
        queryTtl,
        signedStatus: signed.status,
        signedType: signed.headers.get('content-type'),
        unsignedStatus: unsigned.status,
      },
      bytes,
    }
  }, assetId)
  try {
    const evidence = await remote.evaluate(value => value.evidence)
    const bytes = await remote.getProperty('bytes')
    try {
      return { ...evidence, gps: await page.evaluate(parseExifGps, bytes) }
    } finally {
      await bytes.dispose()
    }
  } finally {
    await remote.dispose()
  }
}

async function anonymousAccess(page: Page, assetId: string) {
  return page.evaluate(async (id) => {
    const response = await fetch(`/api/v1/media/${encodeURIComponent(id)}/access-url`)
    let code: number | null = null
    try {
      const body = await response.json() as { code?: unknown }
      if (typeof body.code === 'number') code = body.code
    } catch { /* 只返回状态和业务码。 */ }
    return { status: response.status, code }
  }, assetId)
}

async function currentAvatarEvidence(page: Page) {
  return page.evaluate(async () => {
    const storage = (window as typeof window & { uni?: { getStorageSync: (key: string) => unknown } }).uni
    const stored = storage?.getStorageSync('ym_access_token')
    if (typeof stored !== 'string' || !stored.startsWith('enc:')) return { status: 0, code: null, id: '' }
    let token = decodeURIComponent(escape(atob(stored.slice(4))))
    const response = await fetch('/api/v1/users/me', { headers: { Authorization: `Bearer ${token}` } })
    token = ''
    const body = await response.json() as { code?: unknown, data?: { avatarAssetId?: unknown } }
    return {
      status: response.status,
      code: typeof body.code === 'number' ? body.code : null,
      id: typeof body.data?.avatarAssetId === 'string' ? body.data.avatarAssetId : '',
    }
  })
}

async function initializeHiddenFoodMapProfile(page: Page) {
  return page.evaluate(async () => {
    const storage = (window as typeof window & { uni?: { getStorageSync: (key: string) => unknown } }).uni
    const stored = storage?.getStorageSync('ym_access_token')
    if (typeof stored !== 'string' || !stored.startsWith('enc:')) return { status: 0, code: null }
    let token = decodeURIComponent(escape(atob(stored.slice(4))))
    const headers = { Authorization: `Bearer ${token}` }
    const [citiesResponse, optionsResponse] = await Promise.all([
      fetch('/api/v1/cities', { headers }),
      fetch('/api/v1/food-map/options', { headers }),
    ])
    const citiesBody = await citiesResponse.json() as { data?: Array<{ cityCode?: unknown }> }
    const optionsBody = await optionsResponse.json() as {
      data?: { availabilityStatuses?: unknown, foodTags?: unknown, privacyPolicyVersion?: unknown }
    }
    const cityCode = citiesBody.data?.find(item => typeof item.cityCode === 'string')?.cityCode
    const availabilityStatuses = optionsBody.data?.availabilityStatuses
    const foodTags = optionsBody.data?.foodTags
    const privacyPolicyVersion = optionsBody.data?.privacyPolicyVersion
    if (!citiesResponse.ok || !optionsResponse.ok || typeof cityCode !== 'string'
      || !Array.isArray(availabilityStatuses) || typeof availabilityStatuses[0] !== 'string'
      || !Array.isArray(foodTags) || typeof foodTags[0] !== 'string'
      || typeof privacyPolicyVersion !== 'string') {
      token = ''
      return { status: 0, code: null }
    }
    const response = await fetch('/api/v1/food-map/me', {
      method: 'PUT',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        cityCode,
        locationPrecision: 'CITY',
        availabilityStatus: availabilityStatuses[0],
        foodTags: [foodTags[0]],
        message: '',
        visible: false,
        privacyPolicyVersion,
      }),
    })
    token = ''
    let code: number | null = null
    try {
      const body = await response.json() as { code?: unknown }
      if (typeof body.code === 'number') code = body.code
    } catch { /* 只返回状态和业务码。 */ }
    return { status: response.status, code }
  })
}

async function setDirectoryVisible(page: Page, enabled: boolean): Promise<void> {
  await page.goto(SETTINGS_VISIBILITY_PATH)
  const profileResponse = apiResponse(page, '/api/v1/users/me', 'GET')
  await page.reload()
  expect((await profileResponse).status()).toBe(200)
  const toggle = page.getByRole('switch', { name: '出现在同学录' })
  if ((await toggle.getAttribute('aria-checked')) !== String(enabled)) {
    const update = apiResponse(page, '/api/v1/users/me', 'PUT')
    await toggle.click()
    expect((await update).status()).toBe(200)
  }
  await expect(toggle).toHaveAttribute('aria-checked', String(enabled))
}

async function openProfile(page: Page): Promise<void> {
  await page.goto(PROFILE_PATH)
  const profile = apiResponse(page, '/api/v1/users/me', 'GET')
  await page.reload()
  expect((await profile).status()).toBe(200)
}

async function saveAvatarVisibility(page: Page, enabled: boolean): Promise<void> {
  await page.locator('[data-nav="info"]').first().click()
  const toggle = page.getByRole('switch', { name: '对同学展示头像' })
  await toggle.focus()
  await page.keyboard.press('Shift+Tab')
  await page.keyboard.press('Tab')
  await expect(toggle).toBeFocused()
  const initial = await toggle.getAttribute('aria-checked')
  const key = initial === String(enabled) ? null : (enabled ? 'Enter' : 'Space')
  if (key) {
    await toggle.press(key)
    await expect(toggle).toHaveAttribute('aria-checked', String(enabled))
  }
  const saveButton = page.locator('.tb-btn.primary')
  const profileUpdate = apiResponse(page, '/api/v1/users/me', 'PUT')
  const foodMapUpdate = apiResponse(page, '/api/v1/food-map/me', 'PUT')
  await saveButton.click()
  const [profileResponse, foodMapResponse] = await Promise.all([profileUpdate, foodMapUpdate])
  expect(profileResponse.status()).toBe(200)
  expect(foodMapResponse.status()).toBe(200)
  await expect(saveButton).toHaveAttribute('aria-busy', 'false')
  await expect(saveButton).not.toBeDisabled()
  const reload = apiResponse(page, '/api/v1/users/me', 'GET')
  await page.reload()
  expect((await reload).status()).toBe(200)
  await page.locator('[data-nav="info"]').first().click()
  await expect(page.getByRole('switch', { name: '对同学展示头像' })).toHaveAttribute('aria-checked', String(enabled))
}

async function cleanupOwnerPrivacy(owner: ActiveMemberSession | null): Promise<void> {
  if (!owner) return
  const errors: unknown[] = []
  if (owner.memberPage.isClosed()) throw new Error('成员页面已关闭，无法执行隐私清理')
  try {
    await openProfile(owner.memberPage)
    await saveAvatarVisibility(owner.memberPage, false)
  } catch (error) {
    errors.push(error)
  }
  if (owner.memberPage.isClosed()) {
    errors.push(new Error('头像清理后成员页面已关闭，无法关闭同学录展示'))
  } else {
    try {
      await setDirectoryVisible(owner.memberPage, false)
    } catch (error) {
      errors.push(error)
    }
  }
  if (errors.length) throw new AggregateError(errors, '媒体 E2E 隐私清理失败')
}

async function findDirectoryUserId(viewer: Page, nickname: string): Promise<string> {
  return viewer.evaluate(async (target) => {
    const storage = (window as typeof window & { uni?: { getStorageSync: (key: string) => unknown } }).uni
    const stored = storage?.getStorageSync('ym_access_token')
    if (typeof stored !== 'string' || !stored.startsWith('enc:')) return ''
    let token = decodeURIComponent(escape(atob(stored.slice(4))))
    const response = await fetch(`/api/v1/users?keyword=${encodeURIComponent(target)}&page=1&pageSize=20`, {
      headers: { Authorization: `Bearer ${token}` },
    })
    token = ''
    const body = await response.json() as { data?: { items?: Array<{ userId?: unknown, nickname?: unknown }> } }
    const match = body.data?.items?.find(item => item.nickname === target)
    return typeof match?.userId === 'string' ? match.userId : ''
  }, nickname)
}

test('真实媒体完成净化、私有授权、头像可见性、替换与拒绝闭环', async ({ browser }) => {
  test.setTimeout(180_000)
  const contexts: BrowserContext[] = []
  let owner: ActiveMemberSession | null = null
  let viewer: ActiveMemberSession | null = null
  let primaryError: unknown = null

  try {
    owner = await createActiveMember(browser)
    contexts.push(owner.adminContext, owner.memberContext)
    viewer = await createActiveMember(browser)
    contexts.push(viewer.adminContext, viewer.memberContext)
    const ownerPage = owner.memberPage
    const viewerPage = viewer.memberPage
    expect(await initializeHiddenFoodMapProfile(ownerPage)).toEqual({ status: 200, code: 0 })

    const load = apiResponse(ownerPage, '/api/v1/users/me', 'GET')
    await ownerPage.goto(PROFILE_PATH)
    expect((await load).status()).toBe(200)
    await ownerPage.locator('[data-nav="card"]').first().click()
    const uploadButton = ownerPage.getByRole('button', { name: '上传或替换头像' })
    await expect(uploadButton).toHaveCount(1)
    await uploadButton.focus()
    await ownerPage.keyboard.press('Shift+Tab')
    await ownerPage.keyboard.press('Tab')
    await expect(uploadButton).toBeFocused()

    const gpsJpeg = await gpsExifJpeg()
    const sourceGps = parseExifGps(gpsJpeg.buffer)
    expect(sourceGps).not.toBeNull()
    expect(sourceGps?.latitude).toBeCloseTo(31.2304, 7)
    expect(sourceGps?.longitude).toBeCloseTo(121.4737, 7)
    const first = await uploadResult(await setFilesWithKeyboard(ownerPage, 'Enter', gpsJpeg))
    expect(first).toMatchObject({ status: 200, code: 0, purpose: 'AVATAR', contentType: 'image/jpeg', sizePositive: true, dimensionsPositive: true, safe: true })
    expect(first.id).not.toBe('')
    const firstAssetId = first.id

    expect(await accessEvidence(viewerPage, firstAssetId, false)).toEqual({ status: 404, code: 40400 })
    expect(await anonymousAccess(viewerPage, firstAssetId)).toEqual({ status: 401, code: 40100 })
    const ownerEvidence = await accessEvidence(ownerPage, firstAssetId, true)
    expect(ownerEvidence).toMatchObject({ status: 200, code: 0, signedStatus: 200, signedType: 'image/jpeg', gps: null })
    expect(Number(ownerEvidence.ttl)).toBeGreaterThan(0)
    expect(Number(ownerEvidence.ttl)).toBeLessThanOrEqual(300)
    expect(Number(ownerEvidence.queryTtl)).toBeGreaterThan(0)
    expect(Number(ownerEvidence.queryTtl)).toBeLessThanOrEqual(300)
    expect([401, 403]).toContain(ownerEvidence.unsignedStatus)

    await setDirectoryVisible(ownerPage, true)
    await openProfile(ownerPage)
    await saveAvatarVisibility(ownerPage, true)
    expect(await accessEvidence(viewerPage, firstAssetId, true)).toMatchObject({ status: 200, code: 0, signedStatus: 200 })
    const ownerUserId = await findDirectoryUserId(viewerPage, owner.memberNickname)
    expect(ownerUserId).not.toBe('')
    await viewerPage.goto(`/#/pages/profile/public?userId=${encodeURIComponent(ownerUserId)}`)
    const publicAvatar = viewerPage.locator('.public-hero .avatar-img')
    await expect(publicAvatar).toBeVisible()
    await expect.poll(() => publicAvatar.locator('img').evaluate((image: HTMLImageElement) => image.naturalWidth > 0)).toBe(true)

    await openProfile(ownerPage)
    await saveAvatarVisibility(ownerPage, false)
    expect(await accessEvidence(viewerPage, firstAssetId, false)).toEqual({ status: 404, code: 40400 })
    await viewerPage.reload()
    await expect(viewerPage.locator('.public-hero .avatar-img')).toHaveCount(0)
    await expect(viewerPage.locator('.public-hero .avatar:not(.avatar-img)').filter({ hasText: owner.memberNickname.charAt(0) })).toBeVisible()

    await ownerPage.locator('[data-nav="card"]').first().click()
    const png = await pngAvatar()
    const second = await uploadResult(await setFilesWithKeyboard(ownerPage, 'Space', png))
    expect(second).toMatchObject({ status: 200, code: 0, purpose: 'AVATAR', contentType: 'image/png', sizePositive: true, dimensionsPositive: true, safe: true })
    expect(second.id).not.toBe(firstAssetId)
    const secondAssetId = second.id
    expect(await accessEvidence(ownerPage, secondAssetId, true)).toMatchObject({ status: 200, code: 0, signedStatus: 200, signedType: 'image/png' })
    expect(await accessEvidence(ownerPage, firstAssetId, false)).toEqual({ status: 404, code: 40400 })

    // GET /users/me 在 showAvatar=false 时按隐私契约隐藏 avatarAssetId；重新发布 B 后再证明拒绝请求未改绑定。
    await saveAvatarVisibility(ownerPage, true)
    await ownerPage.locator('[data-nav="card"]').first().click()

    const previewImage = ownerPage.locator('.business-card .image-avatar img')
    await expect.poll(() => previewImage.evaluate((image: HTMLImageElement) => image.naturalWidth > 0)).toBe(true)
    const previewBefore = await previewImage.getAttribute('src')
    expect(previewBefore).not.toBeNull()
    for (const sample of await rejectedSamples()) {
      const rejected = await uploadResult(await setFilesByClick(ownerPage, sample))
      expect(rejected).toMatchObject({ status: 400, code: 40000, id: '', safe: true })
      await expect(previewImage).toHaveAttribute('src', previewBefore ?? '')
      const visibleText = await ownerPage.locator('body').innerText()
      expect(SAFE_FORBIDDEN.test(visibleText)).toBe(false)
      expect(await currentAvatarEvidence(ownerPage)).toEqual({ status: 200, code: 0, id: secondAssetId })
      expect(await accessEvidence(ownerPage, secondAssetId, false)).toMatchObject({ status: 200, code: 0 })
    }
  } catch (error) {
    primaryError = error
  } finally {
    const cleanupErrors: unknown[] = []
    try {
      await cleanupOwnerPrivacy(owner)
    } catch (error) {
      cleanupErrors.push(error)
    }
    try {
      await closeContexts(contexts)
    } catch (error) {
      cleanupErrors.push(error)
    }
    if (primaryError && cleanupErrors.length) {
      throw new AggregateError(
        [primaryError, ...cleanupErrors],
        '媒体 E2E 主流程失败且隐私清理或上下文关闭未通过',
      )
    }
    if (primaryError) throw primaryError
    if (cleanupErrors.length) throw new AggregateError(cleanupErrors, '媒体 E2E 隐私清理或上下文关闭失败')
  }
})
