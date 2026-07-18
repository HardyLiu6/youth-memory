import { expect, test, type BrowserContext, type Page, type Response } from '@playwright/test'
import {
  apiResponse,
  closeContexts,
  createActiveMember,
  observeApi,
  observed,
  type ActiveMemberSession,
} from './support/real-admission'
import { inspectCityCenterEvidence } from './support/real-acceptance-evidence'
import { matchesExactApiRequest } from './support/real-governance'

type UnknownRecord = Record<string, unknown>

const FOOD_MAP_PATH = '/#/pages/food-map/index'
const FOOD_MAP_PROFILE_PATH = '/#/pages/food-map/profile'
const ADMIN_PATH = '/#/pages/admin/index'

interface AggregationCounts {
  visibleMemberCount: number
  openToMeetCount: number
  coffeeCount: number
}

interface ControlledCity {
  code: string
  name: string
  province: string
  longitude: number
  latitude: number
}

async function resetDocument(page: Page): Promise<void> {
  await page.goto('about:blank')
}

function record(value: unknown): UnknownRecord | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as UnknownRecord
    : null
}

async function envelopeData(response: Response): Promise<unknown> {
  return record(await response.json())?.data
}

function firstControlledCity(envelope: unknown): ControlledCity {
  const data = record(envelope)?.data
  const first = Array.isArray(data) ? record(data[0]) : null
  const code = typeof first?.cityCode === 'string' ? first.cityCode : ''
  const name = typeof first?.cityName === 'string' ? first.cityName : ''
  const province = typeof first?.provinceName === 'string' ? first.provinceName : ''
  const longitude = typeof first?.longitude === 'number' ? first.longitude : Number.NaN
  const latitude = typeof first?.latitude === 'number' ? first.latitude : Number.NaN
  expect(Boolean(code && name && province && Number.isFinite(longitude) && Number.isFinite(latitude))).toBe(true)
  return { code, name, province, longitude, latitude }
}

async function currentPrivacyVersion(response: Response): Promise<string> {
  const data = record(await envelopeData(response))
  const version = typeof data?.privacyPolicyVersion === 'string' ? data.privacyPolicyVersion : ''
  expect(Boolean(version)).toBe(true)
  return version
}

function aggregationCounts(envelope: unknown, cityCode: string): AggregationCounts {
  const data = record(envelope)?.data
  expect(Array.isArray(data)).toBe(true)
  const items = Array.isArray(data) ? data : []
  const city = items.map(record).find(item => item?.cityCode === cityCode)
  if (!city) return { visibleMemberCount: 0, openToMeetCount: 0, coffeeCount: 0 }
  const counts = {
    visibleMemberCount: city.visibleMemberCount,
    openToMeetCount: city.openToMeetCount,
    coffeeCount: city.coffeeCount,
  }
  expect(Object.values(counts).every(count => typeof count === 'number' && count >= 0)).toBe(true)
  return counts as AggregationCounts
}

function incrementedAggregation(baseline: AggregationCounts): AggregationCounts {
  return {
    visibleMemberCount: baseline.visibleMemberCount + 1,
    openToMeetCount: baseline.openToMeetCount + 1,
    coffeeCount: baseline.coffeeCount + 1,
  }
}

async function memberResult(
  response: Response,
  nickname: string,
  loginEmailAbsentFromValue: (value: unknown) => boolean,
) {
  const envelope = record(await response.json())
  const data = record(envelope?.data)
  const rawItems = data?.items
  const items = Array.isArray(rawItems) ? rawItems : []
  const url = new URL(response.url())
  return {
    status: response.status(),
    methodIsGet: response.request().method() === 'GET',
    pageIsFirst: url.searchParams.get('page') === '1',
    pageSizeIsBounded: url.searchParams.get('pageSize') === '20',
    statusFilter: url.searchParams.get('status'),
    tagFilter: url.searchParams.get('tag'),
    totalCoversItems: typeof data?.total === 'number' && data.total >= items.length,
    targetCount: items.filter(item => record(item)?.nickname === nickname).length,
    loginEmailAbsent: loginEmailAbsentFromValue(envelope),
  }
}

async function queryCityMembers(
  page: Page,
  cityCode: string,
  cityName: string,
  nickname: string,
  loginEmailAbsentFromValue: (value: unknown) => boolean,
) {
  await resetDocument(page)
  const initialMembers = apiResponse(page, '/api/v1/food-map/members', 'GET')
  await page.goto(`/#/pages/food-map/city?cityCode=${encodeURIComponent(cityCode)}&cityName=${encodeURIComponent(cityName)}`)
  return memberResult(await initialMembers, nickname, loginEmailAbsentFromValue)
}

async function loadMapCounts(
  page: Page,
  cityCode: string,
  catalogEnvelope: unknown,
  requireAggregation = false,
): Promise<AggregationCounts> {
  await resetDocument(page)
  const citiesResponse = apiResponse(page, '/api/v1/food-map/cities', 'GET')
  await page.goto(FOOD_MAP_PATH)
  const response = await citiesResponse
  expect(response.status()).toBe(200)
  expect(response.request().method()).toBe('GET')
  const aggregationEnvelope = await response.json()
  const center = inspectCityCenterEvidence(catalogEnvelope, aggregationEnvelope, cityCode)
  expect({ safe: center.safe, catalogCount: center.catalogCount }).toEqual({
    safe: true,
    catalogCount: 1,
  })
  if (requireAggregation) {
    expect({
      aggregationCount: center.aggregationCount,
      centerMatchesExactly: center.centerMatchesExactly,
    }).toEqual({ aggregationCount: 1, centerMatchesExactly: true })
  } else {
    expect([0, 1]).toContain(center.aggregationCount)
    expect(center.centerMatchesExactly).toBe(center.aggregationCount === 1)
  }
  return aggregationCounts(aggregationEnvelope, cityCode)
}

async function applyMemberFilter(
  page: Page,
  section: 'status' | 'tag',
  value: string,
  expectedStatus: string | null,
  expectedTag: string | null,
  nickname: string,
  expectedTargetCount: number,
  loginEmailAbsentFromValue: (value: unknown) => boolean,
): Promise<void> {
  const responsePromise = apiResponse(page, '/api/v1/food-map/members', 'GET')
  await page.locator(`[data-filter-section="${section}"] [data-filter-value="${value}"]`).click()
  expect(await memberResult(
    await responsePromise,
    nickname,
    loginEmailAbsentFromValue,
  )).toEqual({
    status: 200,
    methodIsGet: true,
    pageIsFirst: true,
    pageSizeIsBounded: true,
    statusFilter: expectedStatus,
    tagFilter: expectedTag,
    totalCoversItems: true,
    targetCount: expectedTargetCount,
    loginEmailAbsent: true,
  })
}

async function saveVisibleCityProfile(
  session: ActiveMemberSession,
  expectedPrivacyVersion: string,
  hooks: { onCommitted: () => void; onVerified: (visible: boolean) => void },
): Promise<void> {
  const { memberPage } = session
  await memberPage.locator('#food-map-city-trigger').click()
  const cityOptions = memberPage.locator('.fmp-city-popup-item')
  await expect(cityOptions).not.toHaveCount(0)
  await cityOptions.first().click({ timeout: 10_000 })
  await memberPage.getByRole('radio', { name: '欢迎约饭' }).click({ timeout: 10_000 })
  const firstTag = memberPage.locator('.fmp-taggrid .fmp-chip').first()
  await expect(firstTag).toBeVisible()
  if (await firstTag.getAttribute('aria-pressed') !== 'true') {
    await firstTag.click({ timeout: 10_000 })
  }
  await expect(firstTag).toHaveAttribute('aria-pressed', 'true')
  await memberPage.getByRole('radio', { name: '城市级' }).click({ timeout: 10_000 })
  const visibility = memberPage.locator('.fmp-visible-card[role="switch"]')
  await expect(visibility).toHaveAttribute('aria-checked', 'false')
  await memberPage.locator('.fmp-visible-card .wd-switch').click({ timeout: 10_000 })
  await expect(visibility).toHaveAttribute('aria-checked', 'true')
  await memberPage.locator('.fmp-consent[role="checkbox"]').click({ timeout: 10_000 })

  const updateResponsePromise = apiResponse(memberPage, '/api/v1/food-map/me', 'PUT')
  await memberPage.locator('.fmp-submit-btn').click({ timeout: 10_000 })
  const updateResponse = await updateResponsePromise
  const updateStatus = updateResponse.status()
  if (updateStatus === 200) hooks.onCommitted()
  const body = record(updateResponse.request().postDataJSON())
  const exactPositionFields = ['locationLat', 'locationLng', 'locationText', 'longitude', 'latitude']
  const safeRequestContract = {
    status: updateStatus,
    privacyVersionMatches: body?.privacyPolicyVersion === expectedPrivacyVersion,
    cityPrecision: body?.locationPrecision === 'CITY',
    visible: body?.visible === true,
    controlledStatus: body?.availabilityStatus === 'OPEN_TO_MEET',
    includesTag: Array.isArray(body?.foodTags) && body?.foodTags.includes('COFFEE'),
    exactPositionAbsent: exactPositionFields.every(key => body?.[key] == null),
  }
  expect(safeRequestContract).toEqual({
    status: 200,
    privacyVersionMatches: true,
    cityPrecision: true,
    visible: true,
    controlledStatus: true,
    includesTag: true,
    exactPositionAbsent: true,
  })
  await expect(visibility).toHaveAttribute('aria-checked', 'true')
  const verified = await readOwnMapState(memberPage)
  expect(verified.visible).toBe(true)
  hooks.onVerified(verified.visible)
}

async function closeMapVisibility(
  page: Page,
  hooks: { onCommitted: () => void; onVerified: (visible: boolean) => void },
): Promise<void> {
  await resetDocument(page)
  const optionsResponse = apiResponse(page, '/api/v1/food-map/options', 'GET')
  const catalogResponse = apiResponse(page, '/api/v1/cities', 'GET')
  const profileResponse = apiResponse(page, '/api/v1/food-map/me', 'GET')
  await page.goto(FOOD_MAP_PROFILE_PATH)
  expect((await optionsResponse).status()).toBe(200)
  expect((await catalogResponse).status()).toBe(200)
  expect((await profileResponse).status()).toBe(200)
  const closeResponsePromise = page.waitForResponse((response) => {
    const pathname = new URL(response.url()).pathname
    const method = response.request().method()
    return (pathname === '/api/v1/food-map/me/visibility' && method === 'PATCH')
      || (pathname === '/api/v1/food-map/me' && method === 'PUT')
  }, { timeout: 15_000 })
  await page.locator('.fmp-exit-btn').click({ timeout: 10_000 })
  const modalConfirm = page.locator('.uni-modal__btn_primary')
  await expect(modalConfirm).toHaveText('确认退出')
  await modalConfirm.click({ timeout: 10_000 })
  const closeResponse = await closeResponsePromise
  const closeStatus = closeResponse.status()
  if (closeStatus === 200) hooks.onCommitted()
  expect(closeStatus).toBe(200)
  const safeBody = record(closeResponse.request().postDataJSON())
  expect(safeBody?.visible === false).toBe(true)
  const verified = await readOwnMapState(page)
  expect(verified.visible).toBe(false)
  hooks.onVerified(verified.visible)
}

async function openProfilePage(session: ActiveMemberSession) {
  await resetDocument(session.memberPage)
  const optionsResponse = apiResponse(session.memberPage, '/api/v1/food-map/options', 'GET')
  const catalogResponse = apiResponse(session.memberPage, '/api/v1/cities', 'GET')
  const profileResponse = apiResponse(session.memberPage, '/api/v1/food-map/me', 'GET')
  await session.memberPage.goto(FOOD_MAP_PROFILE_PATH)
  const responses = await Promise.all([optionsResponse, catalogResponse, profileResponse])
  responses.forEach(response => expect(response.status()).toBe(200))
  const catalogEnvelope = await responses[1].json()
  return {
    privacyVersion: await currentPrivacyVersion(responses[0]),
    city: firstControlledCity(catalogEnvelope),
    catalogEnvelope,
  }
}

async function governMapProfile(
  adminPage: Page,
  nickname: string,
  action: 'HIDE' | 'RESTORE',
  hooks: { onCommitted: () => void; onVerified: (status: 'NORMAL' | 'HIDDEN') => void },
): Promise<void> {
  await resetDocument(adminPage)
  await adminPage.goto(ADMIN_PATH)
  await expect(adminPage.getByRole('heading', { name: '档案治理台账' })).toBeVisible()
  const listResponse = apiResponse(adminPage, '/api/v1/admin/food-map-profiles', 'GET')
  await adminPage.locator('#admin-tab-food-map').click()
  await expect(adminPage.locator('#admin-tab-food-map')).toHaveAttribute('aria-selected', 'true')
  await expect(adminPage.getByRole('heading', { name: '地图治理' })).toBeVisible()
  const list = await listResponse
  expect(list.status()).toBe(200)
  const listData = record(await envelopeData(list))
  const rawListItems = listData?.items
  const listItems = Array.isArray(rawListItems) ? rawListItems : []
  const safeListSummary = {
    targetOnFirstPage: listItems.some(item => record(item)?.nickname === nickname),
    itemCount: listItems.length,
    totalIsPositive: typeof listData?.total === 'number' && listData.total > 0,
  }
  expect(safeListSummary.totalIsPositive).toBe(true)
  expect(safeListSummary.targetOnFirstPage).toBe(true)
  const refreshResponse = apiResponse(adminPage, '/api/v1/admin/food-map-profiles', 'GET')
  await adminPage.getByRole('button', { name: '刷新当前治理列表' }).click()
  expect((await refreshResponse).status()).toBe(200)
  await expect(adminPage.locator('article.record-card')).toHaveCount(listItems.length)
  const card = adminPage.locator('article.record-card').filter({ hasText: nickname })
  for (let pageIndex = 0; pageIndex < 10 && await card.count() === 0; pageIndex += 1) {
    const loadMore = adminPage.getByRole('button', { name: '加载更多', exact: true })
    if (await loadMore.count() === 0) break
    const nextPageResponse = apiResponse(adminPage, '/api/v1/admin/food-map-profiles', 'GET')
    await loadMore.click({ timeout: 10_000 })
    expect((await nextPageResponse).status()).toBe(200)
  }
  await expect(card).toHaveCount(1)
  const mutationResponse = apiResponse(adminPage, /^\/api\/v1\/admin\/food-map-profiles\/[^/]+$/, 'PATCH')
  await card.getByRole('button', { name: action === 'HIDE' ? '治理隐藏' : '恢复治理状态' }).click()
  const dialog = adminPage.locator('#governance-dialog')
  await expect(dialog).toBeVisible()
  await dialog.locator('#governance-confirm').click()
  const response = await mutationResponse
  const mutationStatus = response.status()
  if (mutationStatus === 200) hooks.onCommitted()
  const safeContract = {
    status: mutationStatus,
    actionMatches: record(response.request().postDataJSON())?.action === action,
  }
  expect(safeContract).toEqual({ status: 200, actionMatches: true })
  await expect(dialog).toBeHidden()
  const verified = await queryMapGovernanceStatus(
    adminPage, nickname, action === 'HIDE' ? 'HIDDEN' : 'NORMAL',
  )
  hooks.onVerified(verified)
}

async function loadUserGovernanceCard(
  adminPage: Page,
  memberId: string,
  nickname: string,
  status: 'ACTIVE' | 'DISABLED',
) {
  await resetDocument(adminPage)
  await adminPage.goto(ADMIN_PATH)
  await expect(adminPage.getByRole('heading', { name: '档案治理台账' })).toBeVisible()
  await adminPage.locator('#admin-tab-users').click()
  await expect(adminPage.locator('#admin-tab-users')).toHaveAttribute('aria-selected', 'true')
  await adminPage.locator('#user-status').selectOption(status)
  const listResponse = adminPage.waitForResponse(response => matchesExactApiRequest(
    response.url(), response.request().method(), '/api/v1/admin/users',
    { status, page: '1', pageSize: '20' },
  ), { timeout: 15_000 })
  await adminPage.locator('#admin-panel-users').getByRole('button', {
    name: '应用筛选', exact: true,
  }).click()
  const response = await listResponse
  expect(response.status()).toBe(200)
  const data = record(await envelopeData(response))
  const rawItems = data?.items
  const items = Array.isArray(rawItems) ? rawItems : []
  expect(items.filter(item => (
    record(item)?.userId === memberId && record(item)?.accountStatus === status
  ))).toHaveLength(1)
  const card = adminPage.locator('article.record-card').filter({ hasText: nickname })
  await expect(card).toHaveCount(1)
  return card
}

async function governUser(
  adminPage: Page,
  memberId: string,
  nickname: string,
  action: 'DISABLE' | 'ENABLE',
  hooks: { onCommitted: () => void; onVerified: (status: 'ACTIVE' | 'DISABLED') => void },
): Promise<void> {
  const currentStatus = action === 'DISABLE' ? 'ACTIVE' : 'DISABLED'
  const card = await loadUserGovernanceCard(adminPage, memberId, nickname, currentStatus)
  const responsePromise = apiResponse(adminPage, `/api/v1/admin/users/${memberId}`, 'PATCH')
  await card.getByRole('button', { name: action === 'DISABLE' ? '停用' : '启用', exact: true }).click()
  const dialog = adminPage.locator('#governance-dialog')
  await expect(dialog).toBeVisible()
  await dialog.locator('#governance-confirm').click()
  const response = await responsePromise
  const status = response.status()
  if (status === 200) hooks.onCommitted()
  expect({
    status,
    action: record(response.request().postDataJSON())?.action,
    exactPath: new URL(response.url()).pathname,
    method: response.request().method(),
  }).toEqual({
    status: 200,
    action,
    exactPath: `/api/v1/admin/users/${memberId}`,
    method: 'PATCH',
  })
  await expect(dialog).toBeHidden()
  const verified = action === 'DISABLE' ? 'DISABLED' : 'ACTIVE'
  await loadUserGovernanceCard(adminPage, memberId, nickname, verified)
  hooks.onVerified(verified)
}

async function queryMapGovernanceStatus(
  adminPage: Page,
  nickname: string,
  status: 'NORMAL' | 'HIDDEN',
): Promise<'NORMAL' | 'HIDDEN'> {
  await resetDocument(adminPage)
  await adminPage.goto(ADMIN_PATH)
  await adminPage.locator('#admin-tab-food-map').click()
  await adminPage.locator('#map-status').selectOption(status)
  const listResponse = adminPage.waitForResponse(response => matchesExactApiRequest(
    response.url(), response.request().method(), '/api/v1/admin/food-map-profiles',
    { moderationStatus: status, page: '1', pageSize: '20' },
  ), { timeout: 15_000 })
  await adminPage.locator('#admin-panel-food-map').getByRole('button', {
    name: '应用筛选', exact: true,
  }).click()
  const response = await listResponse
  expect(response.status()).toBe(200)
  const data = record(await envelopeData(response))
  const rawItems = data?.items
  const items = Array.isArray(rawItems) ? rawItems : []
  let targetCount = items.filter(item => (
    record(item)?.nickname === nickname && record(item)?.moderationStatus === status
  )).length
  const totalPages = Math.ceil((typeof data?.total === 'number' ? data.total : 0) / 20)
  for (let page = 2; page <= totalPages && targetCount === 0; page += 1) {
    const nextResponse = adminPage.waitForResponse(candidate => matchesExactApiRequest(
      candidate.url(), candidate.request().method(), '/api/v1/admin/food-map-profiles',
      { moderationStatus: status, page: String(page), pageSize: '20' },
    ), { timeout: 15_000 })
    await adminPage.getByRole('button', { name: '加载更多', exact: true }).click()
    const next = await nextResponse
    expect(next.status()).toBe(200)
    const nextData = record(await envelopeData(next))
    const nextRawItems = nextData?.items
    const nextItems = Array.isArray(nextRawItems) ? nextRawItems : []
    targetCount += nextItems.filter(item => (
      record(item)?.nickname === nickname && record(item)?.moderationStatus === status
    )).length
  }
  expect(targetCount).toBe(1)
  return status
}

async function readOwnMapState(page: Page): Promise<{ visible: boolean; moderationStatus: 'NORMAL' | 'HIDDEN' }> {
  await resetDocument(page)
  const responsePromise = apiResponse(page, '/api/v1/food-map/me', 'GET')
  await page.goto(FOOD_MAP_PROFILE_PATH)
  const response = await responsePromise
  expect(response.status()).toBe(200)
  const data = record(await envelopeData(response))
  const state = { visible: data?.visible, moderationStatus: data?.moderationStatus }
  expect(typeof state.visible).toBe('boolean')
  expect(['NORMAL', 'HIDDEN']).toContain(state.moderationStatus)
  return state as { visible: boolean; moderationStatus: 'NORMAL' | 'HIDDEN' }
}

async function queryAdminCleanupState(
  adminPage: Page,
  memberId: string,
): Promise<{ accountStatus: 'ACTIVE' | 'DISABLED'; moderationStatus: 'NORMAL' | 'HIDDEN' }> {
  const evidence = await adminPage.evaluate(async (targetId) => {
    const fail = { completed: false, accountStatus: null, moderationStatus: null }
    let timeoutId: ReturnType<typeof setTimeout> | undefined
    const operation = (async () => {
      try {
        const modulePath = '/src/api/admin.ts'
        const { adminApi } = await import(/* @vite-ignore */ modulePath) as {
          adminApi: {
            getUser: (id: string) => Promise<{ accountStatus: string }>
            listFoodMapProfiles: (params: { page: number; pageSize: number }) => Promise<{
              items: Array<{ userId: string; moderationStatus: string }>
              total: number
            }>
          }
        }
        const user = await adminApi.getUser(targetId)
        const first = await adminApi.listFoodMapProfiles({ page: 1, pageSize: 50 })
        const items = [...first.items]
        const pageCount = Math.ceil(first.total / 50)
        for (let page = 2; page <= pageCount; page += 1) {
          const next = await adminApi.listFoodMapProfiles({ page, pageSize: 50 })
          items.push(...next.items)
        }
        const profile = items.find(item => item.userId === targetId)
        return {
          completed: true,
          accountStatus: user.accountStatus,
          moderationStatus: profile?.moderationStatus ?? null,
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
  }, memberId)
  expect(evidence.completed).toBe(true)
  expect(['ACTIVE', 'DISABLED']).toContain(evidence.accountStatus)
  expect(['NORMAL', 'HIDDEN']).toContain(evidence.moderationStatus)
  return evidence as { accountStatus: 'ACTIVE' | 'DISABLED'; moderationStatus: 'NORMAL' | 'HIDDEN' }
}

async function queryAuthoritativeCleanupState(
  session: ActiveMemberSession,
  includeVisibility: boolean,
): Promise<{
  accountStatus: 'ACTIVE' | 'DISABLED'
  moderationStatus: 'NORMAL' | 'HIDDEN'
  visible: boolean | null
}> {
  const adminState = await queryAdminCleanupState(session.adminPage, session.memberId)
  let visible: boolean | null = null
  if (includeVisibility && adminState.accountStatus === 'ACTIVE') {
    await session.ensureMemberAuthenticated(session.memberPage)
    visible = (await readOwnMapState(session.memberPage)).visible
  }
  return { ...adminState, visible }
}

test('真实地图完成默认隐藏、城市级展示、SDK回退、关闭与治理闭环', async ({ browser }) => {
  test.setTimeout(300_000)
  const contexts: BrowserContext[] = []
  let target: ActiveMemberSession | null = null
  let viewer: ActiveMemberSession | null = null
  let mapVisibilityDirty = false
  let targetMapCreated = false
  let mapModerationDirty = false
  let accountStatusDirty = false
  let controlledCity: ControlledCity | null = null
  let controlledCatalogEnvelope: unknown = null
  let baselineAggregation: AggregationCounts | null = null
  let primaryError: unknown = null
  const cleanupErrors: unknown[] = []

  try {
    target = await createActiveMember(browser)
    contexts.push(target.adminContext, target.memberContext)
    viewer = await createActiveMember(browser)
    contexts.push(viewer.adminContext, viewer.memberContext)

    const { privacyVersion, city, catalogEnvelope } = await openProfilePage(target)
    controlledCity = city
    controlledCatalogEnvelope = catalogEnvelope
    const beforeMembers = await queryCityMembers(
      viewer.memberPage,
      city.code,
      city.name,
      target.memberNickname,
      target.loginEmailAbsentFromValue,
    )
    expect(beforeMembers).toEqual({
      status: 200,
      methodIsGet: true,
      pageIsFirst: true,
      pageSizeIsBounded: true,
      statusFilter: null,
      tagFilter: null,
      totalCoversItems: true,
      targetCount: 0,
      loginEmailAbsent: true,
    })
    const baselineCounts = await loadMapCounts(viewer.memberPage, city.code, catalogEnvelope)
    baselineAggregation = baselineCounts

    await saveVisibleCityProfile(target, privacyVersion, {
      onCommitted: () => { mapVisibilityDirty = true; targetMapCreated = true },
      onVerified: (visible) => { mapVisibilityDirty = visible },
    })

    expect(await loadMapCounts(viewer.memberPage, city.code, catalogEnvelope, true))
      .toEqual(incrementedAggregation(baselineCounts))
    const visibleMembers = await queryCityMembers(
      viewer.memberPage,
      city.code,
      city.name,
      target.memberNickname,
      target.loginEmailAbsentFromValue,
    )
    expect(visibleMembers).toEqual({
      status: 200,
      methodIsGet: true,
      pageIsFirst: true,
      pageSizeIsBounded: true,
      statusFilter: null,
      tagFilter: null,
      totalCoversItems: true,
      targetCount: 1,
      loginEmailAbsent: true,
    })
    expect(await target.loginEmailAbsentFrom(viewer.memberPage)).toBe(true)

    await applyMemberFilter(
      viewer.memberPage, 'status', 'OPEN_TO_MEET', 'OPEN_TO_MEET', null,
      target.memberNickname, 1, target.loginEmailAbsentFromValue,
    )
    await applyMemberFilter(
      viewer.memberPage, 'status', 'LIMITED_AVAILABILITY', 'LIMITED_AVAILABILITY', null,
      target.memberNickname, 0, target.loginEmailAbsentFromValue,
    )
    await applyMemberFilter(
      viewer.memberPage, 'status', 'OPEN_TO_MEET', 'OPEN_TO_MEET', null,
      target.memberNickname, 1, target.loginEmailAbsentFromValue,
    )
    await applyMemberFilter(
      viewer.memberPage, 'tag', 'COFFEE', 'OPEN_TO_MEET', 'COFFEE',
      target.memberNickname, 1, target.loginEmailAbsentFromValue,
    )
    await applyMemberFilter(
      viewer.memberPage, 'tag', 'MILK_TEA', 'OPEN_TO_MEET', 'MILK_TEA',
      target.memberNickname, 0, target.loginEmailAbsentFromValue,
    )

    let blockedExternalSdk = false
    await viewer.memberContext.route('https://webapi.amap.com/**', async (route) => {
      blockedExternalSdk = true
      await route.abort('blockedbyclient')
    })
    const fallbackPage = await viewer.memberContext.newPage()
    const fallbackApi = observeApi(fallbackPage)
    const fallbackCitiesResponse = apiResponse(fallbackPage, '/api/v1/food-map/cities', 'GET')
    await fallbackPage.goto(FOOD_MAP_PATH)
    const fallbackAggregationEnvelope = await (await fallbackCitiesResponse).json()
    expect(inspectCityCenterEvidence(catalogEnvelope, fallbackAggregationEnvelope, city.code)).toEqual({
      safe: true,
      catalogCount: 1,
      aggregationCount: 1,
      centerMatchesExactly: true,
    })
    expect(aggregationCounts(fallbackAggregationEnvelope, city.code)).toEqual(incrementedAggregation(baselineCounts))
    await expect(fallbackPage.locator('.map-unavailable-note')).toBeVisible({ timeout: 20_000 })
    expect(blockedExternalSdk).toBe(true)
    const provinceChips = fallbackPage.locator('.region-scroll:not(.city-scroll) .chip')
    const provinceIndex = await provinceChips.evaluateAll((elements, expectedName) => (
      elements.findIndex(element => element.textContent?.includes(String(expectedName)))
    ), city.province)
    expect(provinceIndex >= 0).toBe(true)
    await provinceChips.nth(provinceIndex).click()
    const cityChips = fallbackPage.locator('.city-scroll .chip')
    await expect(cityChips).not.toHaveCount(0)
    const cityIndex = await cityChips.evaluateAll((elements, expectedName) => (
      elements.findIndex(element => element.textContent?.includes(String(expectedName)))
    ), city.name)
    expect(cityIndex >= 0).toBe(true)
    const fallbackMemberResponse = apiResponse(fallbackPage, '/api/v1/food-map/members', 'GET')
    await cityChips.nth(cityIndex).click()
    const fallbackMemberResult = await memberResult(
      await fallbackMemberResponse,
      target.memberNickname,
      target.loginEmailAbsentFromValue,
    )
    expect(fallbackMemberResult.targetCount).toBe(1)
    await fallbackPage.locator('.dt-link').click()
    await expect(fallbackPage.locator('.cm-grid .member').filter({ hasText: target.memberNickname })).toHaveCount(1)
    expect(observed(fallbackApi, '/api/v1/food-map/cities', 200, 'GET')).toBe(true)
    expect(observed(fallbackApi, '/api/v1/food-map/members', 200, 'GET')).toBe(true)
    await fallbackPage.close()
    await viewer.memberContext.unroute('https://webapi.amap.com/**')

    await closeMapVisibility(target.memberPage, {
      onCommitted: () => { mapVisibilityDirty = true },
      onVerified: (visible) => { mapVisibilityDirty = visible },
    })
    expect(await loadMapCounts(viewer.memberPage, city.code, catalogEnvelope)).toEqual(baselineCounts)
    expect((await queryCityMembers(
      viewer.memberPage, city.code, city.name, target.memberNickname, target.loginEmailAbsentFromValue,
    )).targetCount).toBe(0)

    const reopened = await openProfilePage(target)
    await saveVisibleCityProfile(target, reopened.privacyVersion, {
      onCommitted: () => { mapVisibilityDirty = true; targetMapCreated = true },
      onVerified: (visible) => { mapVisibilityDirty = visible },
    })
    await governMapProfile(target.adminPage, target.memberNickname, 'HIDE', {
      onCommitted: () => { mapModerationDirty = true },
      onVerified: (status) => { mapModerationDirty = status !== 'NORMAL' },
    })
    expect(await loadMapCounts(viewer.memberPage, city.code, catalogEnvelope)).toEqual(baselineCounts)
    expect((await queryCityMembers(
      viewer.memberPage, city.code, city.name, target.memberNickname, target.loginEmailAbsentFromValue,
    )).targetCount).toBe(0)

    await governMapProfile(target.adminPage, target.memberNickname, 'RESTORE', {
      onCommitted: () => { mapModerationDirty = true },
      onVerified: (status) => { mapModerationDirty = status !== 'NORMAL' },
    })
    expect(await loadMapCounts(viewer.memberPage, city.code, catalogEnvelope, true))
      .toEqual(incrementedAggregation(baselineCounts))

    await governUser(
      target.adminPage, target.memberId, target.memberNickname, 'DISABLE',
      {
        onCommitted: () => { accountStatusDirty = true },
        onVerified: (status) => { accountStatusDirty = status !== 'ACTIVE' },
      },
    )
    expect(await loadMapCounts(viewer.memberPage, city.code, catalogEnvelope)).toEqual(baselineCounts)
    expect((await queryCityMembers(
      viewer.memberPage, city.code, city.name, target.memberNickname, target.loginEmailAbsentFromValue,
    )).targetCount).toBe(0)

    await governUser(
      target.adminPage, target.memberId, target.memberNickname, 'ENABLE',
      {
        onCommitted: () => { accountStatusDirty = true },
        onVerified: (status) => { accountStatusDirty = status !== 'ACTIVE' },
      },
    )
    expect(await loadMapCounts(viewer.memberPage, city.code, catalogEnvelope, true))
      .toEqual(incrementedAggregation(baselineCounts))
    expect((await queryCityMembers(
      viewer.memberPage, city.code, city.name, target.memberNickname, target.loginEmailAbsentFromValue,
    )).targetCount).toBe(1)

    await closeMapVisibility(target.memberPage, {
      onCommitted: () => { mapVisibilityDirty = true },
      onVerified: (visible) => { mapVisibilityDirty = visible },
    })
    await governMapProfile(target.adminPage, target.memberNickname, 'HIDE', {
      onCommitted: () => { mapModerationDirty = true },
      onVerified: (status) => { mapModerationDirty = status !== 'NORMAL' },
    })
    await governMapProfile(target.adminPage, target.memberNickname, 'RESTORE', {
      onCommitted: () => { mapModerationDirty = true },
      onVerified: (status) => { mapModerationDirty = status !== 'NORMAL' },
    })
    expect(await loadMapCounts(viewer.memberPage, city.code, catalogEnvelope)).toEqual(baselineCounts)
    expect((await queryCityMembers(
      viewer.memberPage, city.code, city.name, target.memberNickname, target.loginEmailAbsentFromValue,
    )).targetCount).toBe(0)

    expect(observed(target.memberApi, '/api/v1/food-map/options', 200, 'GET')).toBe(true)
    expect(observed(target.memberApi, '/api/v1/cities', 200, 'GET')).toBe(true)
    expect(observed(target.memberApi, '/api/v1/food-map/me', 200, 'GET')).toBe(true)
    expect(observed(target.memberApi, '/api/v1/food-map/me', 200, 'PUT')).toBe(true)
    expect(
      observed(target.memberApi, '/api/v1/food-map/me/visibility', 200, 'PATCH')
      || observed(target.memberApi, '/api/v1/food-map/me', 200, 'PUT'),
    ).toBe(true)
    expect(observed(target.adminApi, /^\/api\/v1\/admin\/food-map-profiles\/[^/]+$/, 200, 'PATCH')).toBe(true)
    expect(observed(target.adminApi, `/api/v1/admin/users/${target.memberId}`, 200, 'PATCH')).toBe(true)
  } catch (error) {
    primaryError = error
  } finally {
    if (target && targetMapCreated && !target.adminPage.isClosed() && !target.memberPage.isClosed()) {
      try {
        const cleanupState = await queryAuthoritativeCleanupState(target, false)
        accountStatusDirty = cleanupState.accountStatus !== 'ACTIVE'
        mapModerationDirty = cleanupState.moderationStatus !== 'NORMAL'
        if (cleanupState.accountStatus === 'DISABLED') {
          await governUser(
            target.adminPage, target.memberId, target.memberNickname, 'ENABLE',
            {
              onCommitted: () => { accountStatusDirty = true },
              onVerified: (status) => { accountStatusDirty = status !== 'ACTIVE' },
            },
          )
        }
        if (cleanupState.moderationStatus === 'HIDDEN') {
          await governMapProfile(target.adminPage, target.memberNickname, 'RESTORE', {
            onCommitted: () => { mapModerationDirty = true },
            onVerified: (status) => { mapModerationDirty = status !== 'NORMAL' },
          })
        }
        const writableState = await queryAuthoritativeCleanupState(target, true)
        accountStatusDirty = writableState.accountStatus !== 'ACTIVE'
        mapModerationDirty = writableState.moderationStatus !== 'NORMAL'
        mapVisibilityDirty = writableState.visible === true
        if (writableState.visible === true) {
          await closeMapVisibility(target.memberPage, {
            onCommitted: () => { mapVisibilityDirty = true },
            onVerified: (visible) => { mapVisibilityDirty = visible },
          })
        }
        const finalState = await queryAuthoritativeCleanupState(target, true)
        accountStatusDirty = finalState.accountStatus !== 'ACTIVE'
        mapModerationDirty = finalState.moderationStatus !== 'NORMAL'
        mapVisibilityDirty = finalState.visible === true
        expect({ accountStatusDirty, mapModerationDirty, mapVisibilityDirty }).toEqual({
          accountStatusDirty: false,
          mapModerationDirty: false,
          mapVisibilityDirty: false,
        })
        if (viewer && controlledCity && controlledCatalogEnvelope && baselineAggregation
          && !viewer.memberPage.isClosed()) {
          expect(await loadMapCounts(
            viewer.memberPage, controlledCity.code, controlledCatalogEnvelope,
          )).toEqual(baselineAggregation)
          expect((await queryCityMembers(
            viewer.memberPage, controlledCity.code, controlledCity.name,
            target.memberNickname, target.loginEmailAbsentFromValue,
          )).targetCount).toBe(0)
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
    throw new AggregateError([primaryError, ...cleanupErrors], '地图 E2E 主流程失败且清理或终态回查未通过')
  }
  if (primaryError) throw primaryError
  if (cleanupErrors.length) throw new AggregateError(cleanupErrors, '地图 E2E 清理或终态回查失败')
})
