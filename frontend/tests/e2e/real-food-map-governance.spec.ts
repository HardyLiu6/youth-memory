import { expect, test, type BrowserContext, type Page, type Response } from '@playwright/test'
import {
  apiResponse,
  closeContexts,
  createActiveMember,
  observeApi,
  observed,
  type ActiveMemberSession,
} from './support/real-admission'

type UnknownRecord = Record<string, unknown>

const FOOD_MAP_PATH = '/#/pages/food-map/index'
const FOOD_MAP_PROFILE_PATH = '/#/pages/food-map/profile'
const ADMIN_PATH = '/#/pages/admin/index'

interface AggregationCounts {
  visibleMemberCount: number
  openToMeetCount: number
  coffeeCount: number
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

async function firstControlledCity(response: Response): Promise<{ code: string; name: string; province: string }> {
  const data = await envelopeData(response)
  const first = Array.isArray(data) ? record(data[0]) : null
  const code = typeof first?.cityCode === 'string' ? first.cityCode : ''
  const name = typeof first?.cityName === 'string' ? first.cityName : ''
  const province = typeof first?.provinceName === 'string' ? first.provinceName : ''
  expect(Boolean(code && name && province)).toBe(true)
  return { code, name, province }
}

async function currentPrivacyVersion(response: Response): Promise<string> {
  const data = record(await envelopeData(response))
  const version = typeof data?.privacyPolicyVersion === 'string' ? data.privacyPolicyVersion : ''
  expect(Boolean(version)).toBe(true)
  return version
}

async function aggregationCounts(response: Response, cityCode: string): Promise<AggregationCounts> {
  const data = await envelopeData(response)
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

async function loadMapCounts(page: Page, cityCode: string): Promise<AggregationCounts> {
  await resetDocument(page)
  const citiesResponse = apiResponse(page, '/api/v1/food-map/cities', 'GET')
  await page.goto(FOOD_MAP_PATH)
  const response = await citiesResponse
  expect(response.status()).toBe(200)
  expect(response.request().method()).toBe('GET')
  return aggregationCounts(response, cityCode)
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
  onSaved: () => void,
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
  if (updateStatus === 200) onSaved()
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
}

async function closeMapVisibility(page: Page, onClosed: () => void): Promise<void> {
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
  if (closeStatus === 200) onClosed()
  expect(closeStatus).toBe(200)
  const safeBody = record(closeResponse.request().postDataJSON())
  expect(safeBody?.visible === false).toBe(true)
}

async function openProfilePage(session: ActiveMemberSession) {
  await resetDocument(session.memberPage)
  const optionsResponse = apiResponse(session.memberPage, '/api/v1/food-map/options', 'GET')
  const catalogResponse = apiResponse(session.memberPage, '/api/v1/cities', 'GET')
  const profileResponse = apiResponse(session.memberPage, '/api/v1/food-map/me', 'GET')
  await session.memberPage.goto(FOOD_MAP_PROFILE_PATH)
  const responses = await Promise.all([optionsResponse, catalogResponse, profileResponse])
  responses.forEach(response => expect(response.status()).toBe(200))
  return {
    privacyVersion: await currentPrivacyVersion(responses[0]),
    city: await firstControlledCity(responses[1]),
  }
}

async function governMapProfile(
  adminPage: Page,
  nickname: string,
  action: 'HIDE' | 'RESTORE',
  onSuccess: (hidden: boolean) => void,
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
  if (mutationStatus === 200) onSuccess(action === 'HIDE')
  const safeContract = {
    status: mutationStatus,
    actionMatches: record(response.request().postDataJSON())?.action === action,
  }
  expect(safeContract).toEqual({ status: 200, actionMatches: true })
  await expect(dialog).toBeHidden()
}

test('真实地图完成默认隐藏、城市级展示、SDK回退、关闭与治理闭环', async ({ browser }) => {
  test.setTimeout(300_000)
  const contexts: BrowserContext[] = []
  let target: ActiveMemberSession | null = null
  let viewer: ActiveMemberSession | null = null
  let targetVisible = false
  let governanceHidden = false

  try {
    target = await createActiveMember(browser)
    contexts.push(target.adminContext, target.memberContext)
    viewer = await createActiveMember(browser)
    contexts.push(viewer.adminContext, viewer.memberContext)

    const { privacyVersion, city } = await openProfilePage(target)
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
    const baselineCounts = await loadMapCounts(viewer.memberPage, city.code)

    await saveVisibleCityProfile(target, privacyVersion, () => { targetVisible = true })

    expect(await loadMapCounts(viewer.memberPage, city.code)).toEqual(incrementedAggregation(baselineCounts))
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
    expect(await aggregationCounts(await fallbackCitiesResponse, city.code))
      .toEqual(incrementedAggregation(baselineCounts))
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

    await closeMapVisibility(target.memberPage, () => { targetVisible = false })
    expect(await loadMapCounts(viewer.memberPage, city.code)).toEqual(baselineCounts)
    expect((await queryCityMembers(
      viewer.memberPage, city.code, city.name, target.memberNickname, target.loginEmailAbsentFromValue,
    )).targetCount).toBe(0)

    const reopened = await openProfilePage(target)
    await saveVisibleCityProfile(target, reopened.privacyVersion, () => { targetVisible = true })
    await governMapProfile(target.adminPage, target.memberNickname, 'HIDE', (hidden) => {
      governanceHidden = hidden
    })
    expect(await loadMapCounts(viewer.memberPage, city.code)).toEqual(baselineCounts)
    expect((await queryCityMembers(
      viewer.memberPage, city.code, city.name, target.memberNickname, target.loginEmailAbsentFromValue,
    )).targetCount).toBe(0)

    await governMapProfile(target.adminPage, target.memberNickname, 'RESTORE', (hidden) => {
      governanceHidden = hidden
    })
    expect(await loadMapCounts(viewer.memberPage, city.code)).toEqual(incrementedAggregation(baselineCounts))

    await closeMapVisibility(target.memberPage, () => { targetVisible = false })
    await governMapProfile(target.adminPage, target.memberNickname, 'HIDE', (hidden) => {
      governanceHidden = hidden
    })
    await governMapProfile(target.adminPage, target.memberNickname, 'RESTORE', (hidden) => {
      governanceHidden = hidden
    })
    expect(await loadMapCounts(viewer.memberPage, city.code)).toEqual(baselineCounts)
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
  } finally {
    if (target && targetVisible && !target.memberPage.isClosed()) {
      try {
        await closeMapVisibility(target.memberPage, () => { targetVisible = false })
      } catch {
        // 清理失败不能覆盖原始结果；合成数据仅运行在可重置环境。
      }
    }
    if (target && governanceHidden && !target.adminPage.isClosed()) {
      try {
        await governMapProfile(target.adminPage, target.memberNickname, 'RESTORE', (hidden) => {
          governanceHidden = hidden
        })
      } catch {
        // 恢复治理失败不能覆盖原始结果；状态追踪只在 PATCH 200 后更新。
      }
    }
    await closeContexts(contexts)
  }
})
