import type { Page, Route } from '@playwright/test'
import type {
  AdminAuditLog,
  AdminFoodMapProfile,
  AdminInviteCode,
  AdminMediaAsset,
  AdminUser,
  ApiResponse,
  CityAggregation,
  CityCatalogItem,
  CurrentAccount,
  DirectoryUser,
  FoodMapMember,
  FoodMapOptions,
  MediaAccessUrlResponse,
  MyFoodMapProfile,
  MyProfile,
  PageData,
} from '../../../src/types'

export const VISUAL_MEMBER_ID = '22222222-2222-4222-8222-222222222222'

const CURRENT_USER_ID = '11111111-1111-4111-8111-111111111111'
const ADMIN_USER_ID = '33333333-3333-4333-8333-333333333333'
const FOOD_PROFILE_ID = '44444444-4444-4444-8444-444444444444'
const INVITE_ID = '55555555-5555-4555-8555-555555555555'
const MEDIA_ID = '66666666-6666-4666-8666-666666666666'
const AUDIT_ID = '77777777-7777-4777-8777-777777777777'
const FIXTURE_TIMESTAMP = '2026-07-16T08:00:00+08:00'

const account: CurrentAccount = {
  userId: CURRENT_USER_ID,
  role: 'ADMIN',
  accountStatus: 'ACTIVE',
  rejectionReason: null,
  capabilities: ['PROFILE_READ', 'FOOD_MAP_READ', 'ADMIN_GOVERNANCE'],
}

const myProfile: MyProfile = {
  nickname: '晚风同学',
  realName: '林同学',
  className: '计算机 2 班',
  major: '计算机科学与技术',
  graduationYear: 2026,
  currentCityCode: '110100',
  currentStatus: 'WORKING',
  bio: '把校园故事写进每一次重逢。',
  avatarAssetId: null,
  directoryVisible: true,
  showRealName: true,
  showAvatar: true,
  contacts: [{ type: 'WECHAT', maskedValue: 'wind_****_26', visibleToActiveUsers: true }],
}

const publicProfile: DirectoryUser = {
  userId: VISUAL_MEMBER_ID,
  nickname: '拾光同学',
  realName: '周同学',
  className: '计算机 2 班',
  major: '计算机科学与技术',
  graduationYear: 2026,
  currentCityCode: '110100',
  currentStatus: 'POSTGRADUATE',
  bio: '在北京继续学习，也期待和老同学再见。',
  avatarAssetId: null,
  contacts: [{ type: 'WECHAT', maskedValue: 'memory_****_26', visibleToActiveUsers: true }],
}

const cities: CityCatalogItem[] = [{
  cityCode: '110100',
  cityName: '北京市',
  provinceName: '北京市',
  provinceAdcode: '110000',
  cityAdcode: '110100',
  longitude: 116.4074,
  latitude: 39.9042,
}]

const foodMapProfile: MyFoodMapProfile = {
  cityCode: '110100',
  locationLat: null,
  locationLng: null,
  locationText: '北京市·海淀区',
  locationPrecision: 'DISTRICT',
  availabilityStatus: 'OPEN_TO_MEET',
  foodTags: ['COFFEE', 'CANTEEN_MEMORY'],
  message: '周末有空，一起喝杯咖啡。',
  visible: true,
  moderationStatus: 'NORMAL',
  privacyPolicyVersion: '2026-07',
  privacyConfirmedAt: FIXTURE_TIMESTAMP,
  updatedAt: FIXTURE_TIMESTAMP,
}

const cityAggregations: CityAggregation[] = [{
  cityCode: '110100',
  cityName: '北京市',
  provinceName: '北京市',
  provinceAdcode: '110000',
  cityAdcode: '110100',
  longitude: 116.4074,
  latitude: 39.9042,
  visibleMemberCount: 1,
  openToMeetCount: 1,
  coffeeCount: 1,
}]

const foodMapMember: FoodMapMember = {
  userId: VISUAL_MEMBER_ID,
  nickname: publicProfile.nickname,
  realName: publicProfile.realName,
  avatarAssetId: null,
  cityCode: '110100',
  locationLat: null,
  locationLng: null,
  locationText: '海淀区',
  availabilityStatus: 'OPEN_TO_MEET',
  foodTags: ['COFFEE'],
  message: '周末有空，一起喝杯咖啡。',
  contacts: publicProfile.contacts,
  updatedAt: FIXTURE_TIMESTAMP,
}

const foodMapOptions: FoodMapOptions = {
  availabilityStatuses: ['OPEN_TO_MEET', 'LIMITED_AVAILABILITY', 'PASSING_BY'],
  foodTags: ['COFFEE', 'MILK_TEA', 'HOT_POT', 'BBQ', 'CANTEEN_MEMORY', 'CITY_WALK', 'WEEKEND_MEAL', 'OTHER'],
  privacyPolicyVersion: '2026-07',
  privacyPolicyText: '仅展示由你主动选择的城市级信息。',
}

const adminUser: AdminUser = {
  userId: VISUAL_MEMBER_ID,
  realName: '周同学',
  nickname: '拾光同学',
  emailMasked: 'z***@example.invalid',
  role: 'USER',
  accountStatus: 'PENDING',
  graduationYear: 2026,
  className: '计算机 2 班',
  major: '计算机科学与技术',
  rejectionReason: null,
  createdAt: FIXTURE_TIMESTAMP,
  updatedAt: FIXTURE_TIMESTAMP,
}

const adminInvite: AdminInviteCode = {
  id: INVITE_ID,
  maxUses: 3,
  usedCount: 0,
  expiresAt: null,
  disabled: false,
  disabledAt: null,
  note: '视觉测试专用记录',
  createdAt: FIXTURE_TIMESTAMP,
}

const adminFoodProfile: AdminFoodMapProfile = {
  profileId: FOOD_PROFILE_ID,
  userId: VISUAL_MEMBER_ID,
  nickname: '拾光同学',
  cityCode: '110100',
  cityName: '北京市',
  availabilityStatus: 'OPEN_TO_MEET',
  message: '周末有空，一起喝杯咖啡。',
  visible: true,
  moderationStatus: 'NORMAL',
  hiddenAt: null,
  updatedAt: FIXTURE_TIMESTAMP,
}

const adminMedia: AdminMediaAsset = {
  id: MEDIA_ID,
  ownerId: VISUAL_MEMBER_ID,
  purpose: 'AVATAR',
  status: 'ACTIVE',
  contentType: 'image/webp',
  sizeBytes: 32_768,
  width: 512,
  height: 512,
  createdAt: FIXTURE_TIMESTAMP,
  updatedAt: FIXTURE_TIMESTAMP,
}

const adminAudit: AdminAuditLog = {
  id: AUDIT_ID,
  actorId: ADMIN_USER_ID,
  actorIp: null,
  targetType: 'USER',
  targetId: VISUAL_MEMBER_ID,
  action: 'APPROVE',
  reasonSummary: '视觉测试治理记录',
  createdAt: FIXTURE_TIMESTAMP,
}

function response<T>(data: T): ApiResponse<T> {
  return { code: 0, message: 'success', data, timestamp: FIXTURE_TIMESTAMP }
}

function pageData<T>(items: T[]): PageData<T> {
  return { items, page: 1, pageSize: 20, total: items.length }
}

async function fulfill(route: Route, data: unknown, status = 200) {
  await route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(response(data)) })
}

const VISUAL_AUTHORIZATION = 'Bearer visual-session'
const PUBLIC_AUTH_ENTRIES = new Set([
  'POST /api/v1/auth/login',
  'POST /api/v1/auth/register',
  'POST /api/v1/auth/send-verify-code',
])
const GET_ENDPOINTS = new Set([
  '/api/v1/auth/me',
  '/api/v1/users/me',
  '/api/v1/users',
  '/api/v1/cities',
  '/api/v1/food-map/me',
  '/api/v1/food-map/cities',
  '/api/v1/food-map/members',
  '/api/v1/food-map/options',
  '/api/v1/admin/users',
  '/api/v1/admin/invite-codes',
  '/api/v1/admin/food-map-profiles',
  '/api/v1/admin/media-assets',
  '/api/v1/admin/audit-logs',
])
const UUID_PATTERN = '[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}'
const USER_DETAIL_PATTERN = new RegExp(`^/api/v1/(?:admin/)?users/${UUID_PATTERN}$`, 'i')
const MEDIA_ACCESS_PATTERN = new RegExp(`^/api/v1/media/${UUID_PATTERN}/access-url$`, 'i')

function parseHttpOrigin(value: string | undefined): string | null {
  if (!value) return null
  try {
    const url = new URL(value)
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.origin : null
  } catch {
    return null
  }
}

function isKnownEndpoint(path: string): boolean {
  return GET_ENDPOINTS.has(path)
    || USER_DETAIL_PATTERN.test(path)
    || MEDIA_ACCESS_PATTERN.test(path)
    || [...PUBLIC_AUTH_ENTRIES].some((entry) => entry.endsWith(` ${path}`))
}

async function fulfillError(route: Route, status: number, code: number, message: string) {
  await route.fulfill({
    status,
    contentType: 'application/json',
    body: JSON.stringify({ code, message, data: null, timestamp: FIXTURE_TIMESTAMP }),
  })
}

/** 为视觉测试注入可审计、无真实敏感信息的 API 响应和短期测试会话。 */
export async function installVisualApiRoutes(page: Page): Promise<void> {
  await page.addInitScript(() => {
    localStorage.setItem('ym_access_token', 'enc:dmlzdWFsLXNlc3Npb24=')
    localStorage.setItem('ym_token_expires_at', '2099-01-01T00:00:00Z')
  })

  let appOrigin = parseHttpOrigin(page.url())
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    const path = url.pathname
    const method = request.method()

    appOrigin ??= parseHttpOrigin(request.frame().url())
      ?? parseHttpOrigin(await request.headerValue('referer') ?? undefined)
    if (!appOrigin || url.origin !== appOrigin) {
      await route.fallback()
      return
    }

    const endpointKey = `${method} ${path}`
    if (!PUBLIC_AUTH_ENTRIES.has(endpointKey)) {
      const authorization = await request.headerValue('authorization')
      if (authorization !== VISUAL_AUTHORIZATION) {
        return fulfillError(route, 401, 40100, '未登录或令牌无效')
      }
    }

    if (isKnownEndpoint(path) && method !== 'GET' && !PUBLIC_AUTH_ENTRIES.has(endpointKey)) {
      return fulfillError(route, 405, 40500, '请求方法不支持')
    }

    if (method === 'GET' && path === '/api/v1/auth/me') return fulfill(route, account)
    if (method === 'GET' && path === '/api/v1/users/me') return fulfill(route, myProfile)
    if (method === 'GET' && path === `/api/v1/users/${VISUAL_MEMBER_ID}`) return fulfill(route, publicProfile)
    if (method === 'GET' && path === '/api/v1/users') return fulfill(route, pageData([publicProfile]))
    if (method === 'GET' && path === '/api/v1/cities') return fulfill(route, cities)
    if (method === 'GET' && path === '/api/v1/food-map/me') return fulfill(route, foodMapProfile)
    if (method === 'GET' && path === '/api/v1/food-map/cities') return fulfill(route, cityAggregations)
    if (method === 'GET' && path === '/api/v1/food-map/members') return fulfill(route, pageData([foodMapMember]))
    if (method === 'GET' && path === '/api/v1/food-map/options') return fulfill(route, foodMapOptions)
    if (method === 'GET' && MEDIA_ACCESS_PATTERN.test(path)) {
      const noExternalAsset: MediaAccessUrlResponse = { url: 'data:image/gif;base64,R0lGODlhAQABAAAAACw=', expiresInSeconds: 300 }
      return fulfill(route, noExternalAsset)
    }
    if (method === 'GET' && path === '/api/v1/admin/users') return fulfill(route, pageData([adminUser]))
    if (method === 'GET' && path === `/api/v1/admin/users/${VISUAL_MEMBER_ID}`) return fulfill(route, adminUser)
    if (method === 'GET' && path === '/api/v1/admin/invite-codes') return fulfill(route, pageData([adminInvite]))
    if (method === 'GET' && path === '/api/v1/admin/food-map-profiles') return fulfill(route, pageData([adminFoodProfile]))
    if (method === 'GET' && path === '/api/v1/admin/media-assets') return fulfill(route, pageData([adminMedia]))
    if (method === 'GET' && path === '/api/v1/admin/audit-logs') return fulfill(route, pageData([adminAudit]))

    await fulfillError(route, 501, 50000, '视觉测试未声明此接口')
  })
}
