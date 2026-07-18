import { expect, test } from '@playwright/test'
import {
  assertPageFixtureDeviceContract,
  loginForReleaseSmoke,
  unauthenticatedColdStartProbe,
  waitForApi,
} from './support/release-smoke'
import { expectedRuntimeDeviceContract } from './release-smoke-matrix'

test('真实后端只读核心流与响应式重排冒烟', async ({ page }, testInfo) => {
  await assertPageFixtureDeviceContract(page, testInfo)
  await loginForReleaseSmoke(page)

  const mutations: string[] = []
  page.on('request', (request) => {
    const pathname = new URL(request.url()).pathname
    if (pathname.startsWith('/api/v1/') && !['GET', 'HEAD', 'OPTIONS'].includes(request.method())) {
      mutations.push(`${request.method()} ${pathname}`)
    }
  })

  const profileResponse = waitForApi(page, '/api/v1/users/me')
  await page.goto('/#/pages/profile/index?tab=info')
  expect((await profileResponse).status()).toBe(200)
  await expect(page.locator('[data-pane="info"]')).toBeVisible()

  const directoryUsersResponse = waitForApi(page, '/api/v1/users')
  const directoryCitiesResponse = waitForApi(page, '/api/v1/cities')
  await page.goto('/#/pages/classmates/index')
  expect((await directoryUsersResponse).status()).toBe(200)
  expect((await directoryCitiesResponse).status()).toBe(200)
  await expect(page.locator('.page-head .h1')).toHaveText('同学录')

  const device = expectedRuntimeDeviceContract(testInfo.project.name)
  const directoryLayout = await page.locator('.cl-layout').evaluate((layout) => {
    const side = layout.querySelector('.cl-side')?.getBoundingClientRect()
    const main = layout.querySelector('.cl-main')?.getBoundingClientRect()
    return {
      columns: getComputedStyle(layout).gridTemplateColumns,
      sideTop: side?.top ?? 0,
      sideBottom: side?.bottom ?? 0,
      mainTop: main?.top ?? 0,
    }
  })
  if (device.isMobile) {
    expect(directoryLayout.columns.trim().split(/\s+/u)).toHaveLength(1)
    expect(directoryLayout.mainTop).toBeGreaterThanOrEqual(directoryLayout.sideBottom - 1)
  } else {
    expect(directoryLayout.columns.trim().split(/\s+/u).length).toBeGreaterThan(1)
    expect(directoryLayout.mainTop).toBeLessThan(directoryLayout.sideBottom)
  }

  const cityAggregationResponse = waitForApi(page, '/api/v1/food-map/cities')
  await page.goto('/#/pages/food-map/index')
  expect((await cityAggregationResponse).status()).toBe(200)
  await expect(page.getByText('蹭饭地图', { exact: true }).first()).toBeVisible()
  const mapColumns = await page.locator('.fm-split').evaluate(element => (
    getComputedStyle(element).gridTemplateColumns.trim().split(/\s+/u).length
  ))
  if (device.isMobile) expect(mapColumns).toBe(1)
  else expect(mapColumns).toBeGreaterThan(1)

  const foodMapOptionsResponse = waitForApi(page, '/api/v1/food-map/options')
  const foodMapCatalogResponse = waitForApi(page, '/api/v1/cities')
  const ownFoodMapProfileResponse = waitForApi(page, '/api/v1/food-map/me')
  await page.goto('/#/pages/food-map/profile')
  expect((await foodMapOptionsResponse).status()).toBe(200)
  expect((await foodMapCatalogResponse).status()).toBe(200)
  expect((await ownFoodMapProfileResponse).status()).toBe(200)

  await page.locator('#food-map-city-trigger').click({ timeout: 10_000 })
  const cityOptions = page.locator('.fmp-city-popup-item')
  await expect(cityOptions).not.toHaveCount(0)
  await cityOptions.first().click({ timeout: 10_000 })

  await page.getByRole('radio', { name: '城市级' }).click({ timeout: 10_000 })
  await page.getByRole('radio', { name: '区级' }).click({ timeout: 10_000 })
  const districtOptions = page.locator('[data-district-code]')
  expect(await districtOptions.count()).toBeGreaterThan(1)
  await districtOptions.first().click({ timeout: 10_000 })
  const markerOptions = page.locator('[data-location-action="select-controlled-marker"]')
  expect(await markerOptions.count()).toBe(9)
  await markerOptions.first().click({ timeout: 10_000 })
  const confirmLocationButton = page.locator('.fmp-location-card .wd-button')
    .filter({ hasText: '确认使用本次位置' })
  await confirmLocationButton.click({ timeout: 10_000 })
  await expect(page.getByText('已确认本次位置', { exact: true })).toBeVisible()

  await districtOptions.nth(1).click({ timeout: 10_000 })
  await expect(page.getByText('已确认本次位置', { exact: true })).toHaveCount(0)
  await expect(markerOptions.first()).toHaveAttribute('aria-checked', 'false')
  await expect(confirmLocationButton).toHaveCount(0)
  await markerOptions.nth(1).click({ timeout: 10_000 })
  await expect(confirmLocationButton).toBeVisible()

  await page.getByRole('radio', { name: '精确标记点' }).click({ timeout: 10_000 })
  await page.locator('.fmp-marker-input input').fill('发布冒烟本地草稿点', { timeout: 10_000 })
  await markerOptions.nth(4).click({ timeout: 10_000 })
  await expect(confirmLocationButton).toBeVisible()

  const standaloneProfileLayout = await page.evaluate(() => ({
    clientWidth: document.documentElement.clientWidth,
    scrollWidth: document.documentElement.scrollWidth,
  }))
  expect(standaloneProfileLayout.scrollWidth).toBeLessThanOrEqual(standaloneProfileLayout.clientWidth + 1)

  expect(mutations).toEqual([])
  expect(await unauthenticatedColdStartProbe(page)).toEqual({ status: 401, code: 40100 })
  await expect(page).toHaveURL(/#\/pages\/auth\/index\?view=login$/u)
  await expect(page.locator('.auth-card:visible .card-title')).toHaveText('欢迎回来')
})
