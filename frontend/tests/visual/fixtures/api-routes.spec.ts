import { expect, test } from '@playwright/test'
import {
  VISUAL_MEMBER_ID,
  VISUAL_SESSION_TOKEN,
  installVisualApiRoutes,
} from './api-routes'

const authorization = { Authorization: `Bearer ${VISUAL_SESSION_TOKEN}` }

test('登录响应中的会话令牌可继续读取当前账号', async ({ page }) => {
  await installVisualApiRoutes(page)
  await page.goto('/')

  const result = await page.evaluate(async () => {
    const loginResponse = await fetch('/api/v1/auth/login', { method: 'POST' })
    const loginBody = await loginResponse.json()
    const accountResponse = await fetch('/api/v1/auth/me', {
      headers: { Authorization: `Bearer ${loginBody.data.accessToken}` },
    })
    const accountBody = await accountResponse.json()

    return {
      loginStatus: loginResponse.status,
      accountStatus: accountResponse.status,
      accountState: accountBody.data?.accountStatus ?? null,
    }
  })

  expect(result).toEqual({
    loginStatus: 200,
    accountStatus: 200,
    accountState: 'ACTIVE',
  })
})

test('视觉 API 夹具为受控城市提供区县目录并执行路由边界', async ({ page }) => {
  await installVisualApiRoutes(page)
  await page.goto('/')

  const result = await page.evaluate(async (authorizationHeader) => {
    const fetchJson = async (path: string, init?: RequestInit) => {
      const response = await fetch(path, init)
      return { status: response.status, body: await response.json() }
    }
    const authenticatedGet = (path: string) => fetchJson(path, {
      headers: { Authorization: authorizationHeader },
    })
    const [beijing, shanghai, unknown, unopened, missingAuthorization, wrongMethod, nearPath] = await Promise.all([
      authenticatedGet('/api/v1/cities/110100/districts'),
      authenticatedGet('/api/v1/cities/310100/districts'),
      authenticatedGet('/api/v1/cities/999999/districts'),
      authenticatedGet('/api/v1/cities/440100/districts'),
      fetchJson('/api/v1/cities/110100/districts'),
      fetchJson('/api/v1/cities/110100/districts', { method: 'POST', headers: { Authorization: authorizationHeader } }),
      authenticatedGet('/api/v1/cities/110100/districts/extra'),
    ])
    return { beijing, shanghai, unknown, unopened, missingAuthorization, wrongMethod, nearPath }
  }, authorization.Authorization)

  expect(result.beijing).toMatchObject({
    status: 200,
    body: {
      code: 0,
      data: [
        { cityCode: '110100', cityName: '北京市', districtCode: '110101', districtName: '东城区' },
        { cityCode: '110100', cityName: '北京市', districtCode: '110108', districtName: '海淀区' },
      ],
    },
  })
  expect(result.shanghai).toMatchObject({
    status: 200,
    body: { code: 0, data: [{ cityCode: '310100', cityName: '上海市', districtCode: '310115', districtName: '浦东新区' }] },
  })
  expect(result.unknown).toMatchObject({ status: 404, body: { code: 40400, message: '城市不存在或未启用', data: null } })
  expect(result.unopened).toMatchObject({ status: 404, body: { code: 40400, message: '城市不存在或未启用', data: null } })
  expect(result.missingAuthorization).toMatchObject({ status: 401, body: { code: 40100, data: null } })
  expect(result.wrongMethod).toMatchObject({ status: 405, body: { code: 40500, data: null } })
  expect(result.nearPath).toMatchObject({ status: 501, body: { code: 50000, data: null } })
})

test('视觉夹具只为当前应用源提供完整且需认证的 API 契约', async ({ page }) => {
  await installVisualApiRoutes(page)
  await page.goto('/')

  const initialFoodMapProfile = await page.evaluate(async (authorizationHeader) => {
    const response = await fetch('/api/v1/food-map/me', {
      headers: { Authorization: authorizationHeader },
    })
    return { status: response.status, body: await response.json() }
  }, authorization.Authorization)

  expect(initialFoodMapProfile).toMatchObject({
    status: 200,
    body: {
      code: 0,
      data: {
        cityCode: '110100',
        districtCode: '110108',
        locationPrecision: 'DISTRICT',
        locationLat: 39.95,
        locationLng: 116.31,
        locationText: '北京市·海淀区',
        visible: true,
      },
    },
  })

  const result = await page.evaluate(async ({ memberId, authorizationHeader }) => {
    const fetchJson = async (path: string, init?: RequestInit) => {
      const response = await fetch(path, init)
      return { status: response.status, body: await response.json() }
    }
    const authenticatedGet = (path: string) => fetchJson(path, {
      headers: { Authorization: authorizationHeader },
    })
    const authenticatedMutation = (path: string, method: string, body = {}) => fetchJson(path, {
      method,
      headers: { Authorization: authorizationHeader, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    const uploadForm = new FormData()
    uploadForm.set('purpose', 'SITE_IMAGE')
    uploadForm.set('file', new Blob(['visual'], { type: 'image/webp' }), 'visual.webp')
    const cardBackgroundForm = new FormData()
    cardBackgroundForm.set('file', new Blob(['card-background'], { type: 'image/webp' }), 'card-background.webp')
    const cardStylePayload = {
      background: 'FILMSTRIP',
      accent: 'FILM',
      avatarShape: 'SQUIRCLE',
      showAvatar: true,
      showRealNameBadge: false,
      showBio: true,
      showCity: false,
      showGraduationYear: true,
      showClassName: false,
      showCurrentStatus: true,
    }

    const [
      account,
      profile,
      directoryUsers,
      publicFoodMapProfile,
      cities,
      foodMapCities,
      foodMapMembers,
      pagedFoodMapMembers,
      missingFoodMapCity,
      foodMapOptions,
      activities,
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
      login,
      updateProfile,
      updateContacts,
      uploadAvatar,
      updateCardStyle,
      uploadCardBackground,
      requestDeletion,
      revealContact,
      uploadMedia,
      patchAdminUser,
      createInvite,
      patchInvite,
      patchAdminFoodMap,
      patchAdminMedia,
    ] = await Promise.all([
      authenticatedGet('/api/v1/auth/me'),
      authenticatedGet(`/api/v1/users/${memberId}`),
      authenticatedGet('/api/v1/users'),
      authenticatedGet(`/api/v1/food-map/members/${memberId}`),
      authenticatedGet('/api/v1/cities'),
      authenticatedGet('/api/v1/food-map/cities'),
      authenticatedGet('/api/v1/food-map/members?cityCode=110100&page=1&pageSize=1&excludeSelf=true'),
      authenticatedGet('/api/v1/food-map/members?cityCode=110100&page=2&pageSize=1&excludeSelf=true'),
      authenticatedGet('/api/v1/food-map/members'),
      authenticatedGet('/api/v1/food-map/options'),
      authenticatedGet('/api/v1/activities?page=1&pageSize=4'),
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
      fetchJson('/api/v1/auth/login', { method: 'POST' }),
      authenticatedMutation('/api/v1/users/me', 'PUT', { realName: '林同学' }),
      authenticatedMutation('/api/v1/users/me/contacts', 'PUT', { contacts: [] }),
      authenticatedMutation('/api/v1/users/me/avatar', 'POST'),
      authenticatedMutation('/api/v1/users/me/card-style', 'PUT', cardStylePayload),
      fetchJson('/api/v1/users/me/card-background', {
        method: 'POST',
        headers: { Authorization: authorizationHeader },
        body: cardBackgroundForm,
      }),
      authenticatedMutation('/api/v1/users/me/deletion-request', 'POST'),
      authenticatedMutation(`/api/v1/users/${memberId}/contacts/reveal`, 'POST', { contactType: 'WECHAT' }),
      fetchJson('/api/v1/media', {
        method: 'POST',
        headers: { Authorization: authorizationHeader },
        body: uploadForm,
      }),
      authenticatedMutation(`/api/v1/admin/users/${memberId}`, 'PATCH', { action: 'APPROVE' }),
      authenticatedMutation('/api/v1/admin/invite-codes', 'POST', { maxUses: 3 }),
      authenticatedMutation(`/api/v1/admin/invite-codes/55555555-5555-4555-8555-555555555555`, 'PATCH', { action: 'DISABLE' }),
      authenticatedMutation(`/api/v1/admin/food-map-profiles/44444444-4444-4444-8444-444444444444`, 'PATCH', { action: 'HIDE' }),
      authenticatedMutation(`/api/v1/admin/media-assets/66666666-6666-4666-8666-666666666666`, 'PATCH', { action: 'DELETE' }),
    ])
    const invalidUpdateFoodMap = await authenticatedMutation('/api/v1/food-map/me', 'PUT', {
      cityCode: '110100',
    })
    const invalidCardStyleAsset = await authenticatedMutation('/api/v1/users/me/card-style', 'PUT', {
      ...cardStylePayload,
      backgroundAssetId: '66666666-6666-4666-8666-666666666666',
    })
    const invalidCardStyleMissingSwitch = await authenticatedMutation('/api/v1/users/me/card-style', 'PUT', {
      ...cardStylePayload,
      showCity: undefined,
    })
    const invalidCardBackgroundUpload = await authenticatedMutation('/api/v1/users/me/card-background', 'POST', {})
    const wrongCardStyleMethod = await authenticatedMutation('/api/v1/users/me/card-style', 'POST', cardStylePayload)
    const invalidDuplicateTags = await authenticatedMutation('/api/v1/food-map/me', 'PUT', {
      cityCode: '110100',
      availabilityStatus: 'OPEN_TO_MEET',
      foodTags: ['COFFEE', 'COFFEE'],
      visible: false,
    })
    const invalidTooManyTags = await authenticatedMutation('/api/v1/food-map/me', 'PUT', {
      cityCode: '110100',
      availabilityStatus: 'OPEN_TO_MEET',
      foodTags: ['COFFEE', 'MILK_TEA', 'HOT_POT', 'BBQ', 'CANTEEN_MEMORY', 'CITY_WALK'],
      visible: false,
    })
    const invalidDetailedLocation = await authenticatedMutation('/api/v1/food-map/me', 'PUT', {
      cityCode: '110100',
      availabilityStatus: 'OPEN_TO_MEET',
      foodTags: ['COFFEE'],
      visible: false,
      locationPrecision: 'DISTRICT',
      districtCode: '110108',
      locationText: '海淀区',
    })
    const invalidMismatchedDistrict = await authenticatedMutation('/api/v1/food-map/me', 'PUT', {
      cityCode: '110100', districtCode: '310115', locationPrecision: 'DISTRICT',
      locationLat: 39.95, locationLng: 116.31, availabilityStatus: 'OPEN_TO_MEET', foodTags: [], visible: false,
    })
    const invalidUnknownDistrict = await authenticatedMutation('/api/v1/food-map/me', 'PUT', {
      cityCode: '110100', districtCode: '110199', locationPrecision: 'DISTRICT',
      locationLat: 39.95, locationLng: 116.31, availabilityStatus: 'OPEN_TO_MEET', foodTags: [], visible: false,
    })
    const updateFoodMap = await authenticatedMutation('/api/v1/food-map/me', 'PUT', {
      cityCode: '110100',
      availabilityStatus: 'LIMITED_AVAILABILITY',
      foodTags: ['COFFEE'],
      visible: true,
      privacyPolicyVersion: '2026-07',
      locationPrecision: 'DISTRICT',
      districtCode: '110108',
      locationLat: 39.95,
      locationLng: 116.31,
      locationText: '恶意旧位置文本',
      message: '新的视觉测试留言',
    })
    const updatePreciseFoodMap = await authenticatedMutation('/api/v1/food-map/me', 'PUT', {
      cityCode: '110100', districtCode: '110108', locationPrecision: 'PRECISE',
      locationLat: 39.95, locationLng: 116.31, markerLabel: '  学院南门  ', locationText: '恶意精确位置',
      availabilityStatus: 'LIMITED_AVAILABILITY', foodTags: ['COFFEE'], visible: false,
    })
    const reusePreciseFoodMapWithoutMarkerLabel = await authenticatedMutation('/api/v1/food-map/me', 'PUT', {
      cityCode: '110100', districtCode: '110108', locationPrecision: 'PRECISE',
      locationLat: 39.9500, locationLng: 116.3100, locationText: '恶意旧位置文本',
      availabilityStatus: 'LIMITED_AVAILABILITY', foodTags: ['COFFEE'], message: '只改非位置字段', visible: false,
    })
    const invalidPreciseLocationChangeWithoutMarkerLabel = await authenticatedMutation('/api/v1/food-map/me', 'PUT', {
      cityCode: '110100', districtCode: '110108', locationPrecision: 'PRECISE',
      locationLat: 39.96, locationLng: 116.3100,
      availabilityStatus: 'LIMITED_AVAILABILITY', foodTags: ['COFFEE'], visible: false,
    })
    const invalidPreciseEmptyLabel = await authenticatedMutation('/api/v1/food-map/me', 'PUT', {
      cityCode: '110100', districtCode: '110108', locationPrecision: 'PRECISE',
      locationLat: 39.95, locationLng: 116.31, markerLabel: '   ',
      availabilityStatus: 'LIMITED_AVAILABILITY', foodTags: ['COFFEE'], visible: false,
    })
    const replaceFoodMapWithCityDefaults = await authenticatedMutation('/api/v1/food-map/me', 'PUT', {
      cityCode: '110100',
      availabilityStatus: 'PASSING_BY',
      foodTags: [],
      visible: false,
      districtCode: '310115',
      locationLat: 31.22,
      locationLng: 121.48,
      locationText: '不应保留的旧位置',
      markerLabel: '不应保留的精确标记',
    })
    const invalidEnableVisibility = await authenticatedMutation('/api/v1/food-map/me/visibility', 'PATCH', { visible: true })
    const hideFoodMap = await authenticatedMutation('/api/v1/food-map/me/visibility', 'PATCH', { visible: false })
    const finalFoodMapProfile = await authenticatedGet('/api/v1/food-map/me')
    const patchedAdminUser = await authenticatedGet(`/api/v1/admin/users/${memberId}`)

    let externalBlocked = false
    try {
      await fetch('https://fixture-external.invalid/api/v1/cities', {
        headers: { Authorization: authorizationHeader },
      })
    } catch {
      externalBlocked = true
    }

    const loginSummary = {
      status: login.status,
      body: {
        code: login.body.code,
        data: { expiresAt: login.body.data.expiresAt },
      },
    }
    const publicAuthEntrySummary = {
      status: publicAuthEntry.status,
      body: { code: publicAuthEntry.body.code },
    }

    return {
      account,
      profile,
      directoryUsers,
      publicFoodMapProfile,
      cities,
      foodMapCities,
      foodMapMembers,
      pagedFoodMapMembers,
      missingFoodMapCity,
      foodMapOptions,
      activities,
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
      publicAuthEntry: publicAuthEntrySummary,
      login: loginSummary,
      updateProfile,
      updateContacts,
      uploadAvatar,
      updateCardStyle,
      uploadCardBackground,
      invalidCardStyleAsset,
      invalidCardStyleMissingSwitch,
      invalidCardBackgroundUpload,
      wrongCardStyleMethod,
      requestDeletion,
      revealContact,
      invalidUpdateFoodMap,
      invalidDuplicateTags,
      invalidTooManyTags,
      invalidDetailedLocation,
      invalidMismatchedDistrict,
      invalidUnknownDistrict,
      updateFoodMap,
      updatePreciseFoodMap,
      reusePreciseFoodMapWithoutMarkerLabel,
      invalidPreciseLocationChangeWithoutMarkerLabel,
      invalidPreciseEmptyLabel,
      replaceFoodMapWithCityDefaults,
      invalidEnableVisibility,
      hideFoodMap,
      finalFoodMapProfile,
      uploadMedia,
      patchAdminUser,
      patchedAdminUser,
      createInvite,
      patchInvite,
      patchAdminFoodMap,
      patchAdminMedia,
      externalBlocked,
    }
  }, { memberId: VISUAL_MEMBER_ID, authorizationHeader: authorization.Authorization })

  expect(result.account).toMatchObject({
    status: 200,
    body: { code: 0, message: 'success', data: { accountStatus: 'ACTIVE' } },
  })
  expect(result.profile).toMatchObject({
    status: 200,
    body: {
      code: 0,
      data: {
        userId: VISUAL_MEMBER_ID,
        currentCityCode: '110100',
        cardStyle: { background: 'GRAIN', backgroundAssetId: null },
      },
    },
  })
  expect(result.directoryUsers.body.data).toMatchObject({
    items: [{ userId: VISUAL_MEMBER_ID, currentCityCode: '110100' }],
  })
  expect(result.directoryUsers.body.data.items[0]).not.toHaveProperty('cardStyle')
  expect(result.publicFoodMapProfile).toMatchObject({
    status: 200,
    body: {
      code: 0,
      data: {
        userId: VISUAL_MEMBER_ID,
        locationPrecision: 'DISTRICT',
        locationLat: null,
        locationLng: null,
      },
    },
  })
  expect(result.publicFoodMapProfile.body.data).not.toHaveProperty('realName')
  expect(result.publicFoodMapProfile.body.data).not.toHaveProperty('contacts')
  expect(result.cities.body.data).toEqual(expect.arrayContaining([
    expect.objectContaining({ cityCode: '110100', cityName: '北京市' }),
    expect.objectContaining({ cityCode: '310100', cityName: '上海市' }),
  ]))
  expect(result.foodMapCities.body.data).toEqual([
    expect.objectContaining({ cityCode: '110100', visibleMemberCount: 1 }),
  ])
  expect(result.foodMapMembers.body.data).toMatchObject({
    page: 1,
    pageSize: 1,
    total: 1,
    items: [expect.objectContaining({ userId: VISUAL_MEMBER_ID })],
  })
  expect(result.pagedFoodMapMembers.body.data).toMatchObject({
    page: 2,
    pageSize: 1,
    total: 1,
    items: [],
  })
  expect(result.missingFoodMapCity).toMatchObject({
    status: 400,
    body: { code: 40000, data: null },
  })
  expect(result.foodMapOptions.body.data).toMatchObject({ privacyPolicyVersion: '2026-07' })
  expect(result.activities.body.data).toMatchObject({
    page: 1,
    pageSize: 4,
    total: 3,
    items: [
      {
        id: expect.any(String),
        activityType: 'FOOD_MAP_JOINED',
        actorDisplayName: '拾光同学',
        cityName: '北京市',
      },
      expect.any(Object),
      expect.any(Object),
    ],
  })
  expect(JSON.stringify(result.activities.body.data)).not.toContain('message')
  expect(JSON.stringify(result.activities.body.data)).not.toContain('contacts')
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
  expect(result.publicAuthEntry).toMatchObject({ status: 200, body: { code: 0 } })
  expect(result.login).toMatchObject({ status: 200, body: { code: 0, data: { expiresAt: '2099-01-01T00:00:00Z' } } })
  expect(result.updateProfile).toMatchObject({ status: 200, body: { code: 0, data: { realName: '林同学' } } })
  expect(result.updateContacts).toMatchObject({ status: 200, body: { code: 0, data: expect.any(Array) } })
  expect(result.uploadAvatar).toMatchObject({ status: 200, body: { code: 0, data: { id: expect.any(String) } } })
  expect(result.updateCardStyle).toMatchObject({
    status: 200,
    body: {
      code: 0,
      data: {
        background: 'FILMSTRIP',
        backgroundAssetId: null,
        accent: 'FILM',
        avatarShape: 'SQUIRCLE',
        showRealNameBadge: false,
        showCity: false,
        showClassName: false,
      },
    },
  })
  expect(result.uploadCardBackground).toMatchObject({
    status: 200,
    body: {
      code: 0,
      data: {
        background: 'CUSTOM',
        backgroundAssetId: '66666666-6666-4666-8666-666666666666',
      },
    },
  })
  expect(result.invalidCardStyleAsset).toMatchObject({ status: 400, body: { code: 40000, data: null } })
  expect(result.invalidCardStyleMissingSwitch).toMatchObject({ status: 400, body: { code: 40000, data: null } })
  expect(result.invalidCardBackgroundUpload).toMatchObject({ status: 400, body: { code: 40000, data: null } })
  expect(result.wrongCardStyleMethod).toMatchObject({ status: 405, body: { code: 40500, data: null } })
  expect(result.requestDeletion).toMatchObject({ status: 200, body: { code: 0, data: null } })
  expect(result.revealContact).toMatchObject({ status: 200, body: { code: 0, data: { displaySeconds: 60 } } })
  expect(result.invalidUpdateFoodMap).toMatchObject({
    status: 400,
    body: { code: 40000, data: null },
  })
  expect(result.invalidDuplicateTags).toMatchObject({
    status: 400,
    body: { code: 40000, data: null },
  })
  expect(result.invalidTooManyTags).toMatchObject({
    status: 400,
    body: { code: 40000, data: null },
  })
  expect(result.invalidDetailedLocation).toMatchObject({
    status: 400,
    body: { code: 40000, data: null },
  })
  expect(result.invalidMismatchedDistrict).toMatchObject({ status: 400, body: { code: 40000, data: null } })
  expect(result.invalidUnknownDistrict).toMatchObject({ status: 400, body: { code: 40000, data: null } })
  expect(result.updateFoodMap).toMatchObject({
    status: 200,
    body: {
      code: 0,
      data: {
        cityCode: '110100',
        districtCode: '110108',
        availabilityStatus: 'LIMITED_AVAILABILITY',
        foodTags: ['COFFEE'],
        visible: true,
        privacyPolicyVersion: '2026-07',
        locationPrecision: 'DISTRICT',
        locationLat: 39.95,
        locationLng: 116.31,
        locationText: '北京市 · 海淀区',
        message: '新的视觉测试留言',
      },
    },
  })
  expect(result.updatePreciseFoodMap).toMatchObject({
    status: 200,
    body: {
      code: 0,
      data: {
        cityCode: '110100', districtCode: '110108', locationPrecision: 'PRECISE',
        locationText: '北京市 · 海淀区 · 学院南门',
      },
    },
  })
  expect(result.reusePreciseFoodMapWithoutMarkerLabel).toMatchObject({
    status: 200,
    body: {
      code: 0,
      data: {
        locationPrecision: 'PRECISE',
        locationText: '北京市 · 海淀区 · 学院南门',
        message: '只改非位置字段',
      },
    },
  })
  expect(result.invalidPreciseLocationChangeWithoutMarkerLabel).toMatchObject({
    status: 400,
    body: { code: 40000, data: null },
  })
  expect(result.invalidPreciseEmptyLabel).toMatchObject({ status: 400, body: { code: 40000, data: null } })
  expect(result.replaceFoodMapWithCityDefaults).toMatchObject({
    status: 200,
    body: {
      code: 0,
      data: {
        cityCode: '110100',
        districtCode: null,
        availabilityStatus: 'PASSING_BY',
        foodTags: [],
        visible: false,
        locationPrecision: 'CITY',
        locationLat: null,
        locationLng: null,
        locationText: null,
        message: null,
      },
    },
  })
  expect(result.invalidEnableVisibility).toMatchObject({
    status: 400,
    body: { code: 40000, data: null },
  })
  expect(result.hideFoodMap).toMatchObject({ status: 200, body: { code: 0, data: { visible: false } } })
  expect(result.finalFoodMapProfile).toMatchObject({
    status: 200,
    body: { code: 0, data: { cityCode: '110100', visible: false } },
  })
  expect(result.uploadMedia).toMatchObject({ status: 200, body: { code: 0, data: { purpose: 'SITE_IMAGE' } } })
  expect(result.patchAdminUser).toMatchObject({ status: 200, body: { code: 0, data: null } })
  expect(result.patchedAdminUser).toMatchObject({ status: 200, body: { code: 0, data: { accountStatus: 'ACTIVE' } } })
  expect(result.createInvite).toMatchObject({ status: 200, body: { code: 0, data: { id: expect.any(String) } } })
  expect(result.patchInvite).toMatchObject({ status: 200, body: { code: 0, data: null } })
  expect(result.patchAdminFoodMap).toMatchObject({ status: 200, body: { code: 0, data: null } })
  expect(result.patchAdminMedia).toMatchObject({ status: 200, body: { code: 0, data: null } })
  expect(result.externalBlocked).toBe(true)

  expect(result.account.body.timestamp).toMatch(/^\d{4}-\d{2}-\d{2}T/)
  expect(JSON.stringify(result)).not.toContain('accessToken')
})
