import { expect, test } from '@playwright/test'
import {
  VISUAL_MEMBER_ID,
  installVisualApiRoutes,
} from './api-routes'

const authorization = { Authorization: 'Bearer visual-session' }

test('视觉夹具只为当前应用源提供完整且需认证的 API 契约', async ({ page }) => {
  await page.route('https://fixture-external.invalid/**', async (route) => {
    await route.fulfill({
      status: 418,
      contentType: 'application/json',
      body: JSON.stringify({ source: 'external-fallback' }),
    })
  })
  await installVisualApiRoutes(page)
  await page.goto('/')

  const result = await page.evaluate(async ({ memberId, authorizationHeader }) => {
    const fetchJson = async (path: string, init?: RequestInit) => {
      const response = await fetch(path, init)
      return { status: response.status, body: await response.json() }
    }
    const authenticatedGet = (path: string) => fetchJson(path, {
      headers: { Authorization: authorizationHeader },
    })

    const [
      account,
      profile,
      cities,
      foodMapProfile,
      foodMapCities,
      foodMapMembers,
      foodMapOptions,
      media,
      malformedMedia,
      adminUsers,
      adminInvites,
      adminFoodMap,
      adminMedia,
      adminAudit,
      unknown,
      wrongMethod,
      nearPath,
      missingAuthorization,
      wrongAuthorization,
      publicAuthEntry,
      external,
    ] = await Promise.all([
      authenticatedGet('/api/v1/auth/me'),
      authenticatedGet(`/api/v1/users/${memberId}`),
      authenticatedGet('/api/v1/cities'),
      authenticatedGet('/api/v1/food-map/me'),
      authenticatedGet('/api/v1/food-map/cities'),
      authenticatedGet('/api/v1/food-map/members'),
      authenticatedGet('/api/v1/food-map/options'),
      authenticatedGet('/api/v1/media/66666666-6666-4666-8666-666666666666/access-url'),
      authenticatedGet('/api/v1/media/66666666-not-a-uuid/access-url'),
      authenticatedGet('/api/v1/admin/users'),
      authenticatedGet('/api/v1/admin/invite-codes'),
      authenticatedGet('/api/v1/admin/food-map-profiles'),
      authenticatedGet('/api/v1/admin/media-assets'),
      authenticatedGet('/api/v1/admin/audit-logs'),
      authenticatedGet('/api/v1/not-declared'),
      fetchJson('/api/v1/cities', { method: 'POST', headers: { Authorization: authorizationHeader } }),
      authenticatedGet(`/api/v1/users/${memberId}/extra`),
      fetchJson('/api/v1/cities'),
      fetchJson('/api/v1/cities', { headers: { Authorization: 'Bearer wrong-session' } }),
      fetchJson('/api/v1/auth/login', { method: 'POST' }),
      fetchJson('https://fixture-external.invalid/api/v1/cities'),
    ])

    return {
      account,
      profile,
      cities,
      foodMapProfile,
      foodMapCities,
      foodMapMembers,
      foodMapOptions,
      media,
      malformedMedia,
      adminUsers,
      adminInvites,
      adminFoodMap,
      adminMedia,
      adminAudit,
      unknown,
      wrongMethod,
      nearPath,
      missingAuthorization,
      wrongAuthorization,
      publicAuthEntry,
      external,
    }
  }, { memberId: VISUAL_MEMBER_ID, authorizationHeader: authorization.Authorization })

  expect(result.account).toMatchObject({
    status: 200,
    body: { code: 0, message: 'success', data: { accountStatus: 'ACTIVE' } },
  })
  expect(result.profile).toMatchObject({
    status: 200,
    body: { code: 0, data: { userId: VISUAL_MEMBER_ID, currentCityCode: '110100' } },
  })
  expect(result.cities.body.data).toEqual([
    expect.objectContaining({ cityCode: '110100', cityName: '北京市' }),
  ])
  expect(result.foodMapProfile.body.data).toMatchObject({ cityCode: '110100', visible: true })
  expect(result.foodMapCities.body.data).toEqual([
    expect.objectContaining({ cityCode: '110100', visibleMemberCount: 1 }),
  ])
  expect(result.foodMapMembers.body.data).toMatchObject({ total: 1, items: [expect.any(Object)] })
  expect(result.foodMapOptions.body.data).toMatchObject({ privacyPolicyVersion: '2026-07' })
  expect(result.media.body.data).toMatchObject({ expiresInSeconds: 300 })
  expect(result.malformedMedia).toMatchObject({ status: 501, body: { code: 50000, data: null } })
  expect(result.adminUsers.body.data).toMatchObject({ total: 1, items: [expect.any(Object)] })
  expect(result.adminUsers.body.data.items[0].emailMasked).toBe('z***@example.invalid')
  expect(result.adminInvites.body.data).toMatchObject({ total: 1, items: [expect.any(Object)] })
  expect(result.adminFoodMap.body.data).toMatchObject({ total: 1, items: [expect.any(Object)] })
  expect(result.adminMedia.body.data).toMatchObject({ total: 1, items: [expect.any(Object)] })
  expect(result.adminAudit.body.data).toMatchObject({ total: 1, items: [expect.any(Object)] })

  expect(result.unknown).toMatchObject({ status: 501, body: { code: 50000, data: null } })
  expect(result.wrongMethod).toMatchObject({ status: 405, body: { code: 40500, data: null } })
  expect(result.nearPath).toMatchObject({ status: 501, body: { code: 50000, data: null } })
  expect(result.missingAuthorization).toMatchObject({ status: 401, body: { code: 40100, data: null } })
  expect(result.wrongAuthorization).toMatchObject({ status: 401, body: { code: 40100, data: null } })
  expect(result.publicAuthEntry).toMatchObject({ status: 501, body: { code: 50000, data: null } })
  expect(result.external).toEqual({ status: 418, body: { source: 'external-fallback' } })

  expect(result.account.body.timestamp).toMatch(/^\d{4}-\d{2}-\d{2}T/)
  expect(JSON.stringify(result)).not.toContain('visual-session')
})
