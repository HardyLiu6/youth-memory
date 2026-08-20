import type { Page, Route } from '@playwright/test'
import type {
  AdminAuditLog,
  AdminFoodMapProfile,
  AdminInviteCode,
  AdminInviteCodeCreateResult,
  AdminMediaAsset,
  AdminUser,
  ApiResponse,
  CityAggregation,
  CityCatalogItem,
  CurrentAccount,
  ContactRevealResponse,
  DirectoryUser,
  DistrictCatalogItem,
  FoodMapMember,
  FoodMapOptions,
  LoginResult,
  MediaAccessUrlResponse,
  MediaUploadResponse,
  MemberActivity,
  MyFoodMapProfile,
  MyProfile,
  PageData,
  PublicFoodMapProfile,
  PublicUserProfile,
  UpdateCardStylePayload,
} from '../../../src/types'

export const VISUAL_MEMBER_ID = '22222222-2222-4222-8222-222222222222'
export const VISUAL_SESSION_TOKEN = 'visual-session'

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
  cardStyle: {
    background: 'GRAIN', backgroundAssetId: null, accent: 'DEFAULT', avatarShape: 'CIRCLE',
    showAvatar: true, showRealNameBadge: true, showBio: true, showCity: true,
    showGraduationYear: true, showClassName: true, showCurrentStatus: true,
  },
}

const directoryUser: DirectoryUser = {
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

const publicProfile: PublicUserProfile = {
  ...directoryUser,
  cardStyle: { ...myProfile.cardStyle },
}

const cities: CityCatalogItem[] = [
  {
    cityCode: '110100',
    cityName: '北京市',
    provinceName: '北京市',
    provinceAdcode: '110000',
    cityAdcode: '110100',
    longitude: 116.4074,
    latitude: 39.9042,
  },
  {
    cityCode: '310100',
    cityName: '上海市',
    provinceName: '上海市',
    provinceAdcode: '310000',
    cityAdcode: '310100',
    longitude: 121.4737,
    latitude: 31.2304,
  },
]

const districts: DistrictCatalogItem[] = [
  { cityCode: '110100', cityName: '北京市', districtCode: '110101', districtName: '东城区' },
  { cityCode: '110100', cityName: '北京市', districtCode: '110108', districtName: '海淀区' },
  { cityCode: '310100', cityName: '上海市', districtCode: '310115', districtName: '浦东新区' },
]

const foodMapProfile: MyFoodMapProfile = {
  cityCode: '110100',
  districtCode: '110108',
  locationLat: 39.95,
  locationLng: 116.31,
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
  nickname: directoryUser.nickname,
  realName: directoryUser.realName,
  avatarAssetId: null,
  cityCode: '110100',
  districtCode: '110108',
  locationLat: null,
  locationLng: null,
  locationText: '海淀区',
  availabilityStatus: 'OPEN_TO_MEET',
  foodTags: ['COFFEE'],
  message: '周末有空，一起喝杯咖啡。',
  contacts: directoryUser.contacts,
  updatedAt: FIXTURE_TIMESTAMP,
}

const publicFoodMapProfile: PublicFoodMapProfile = {
  userId: VISUAL_MEMBER_ID,
  nickname: directoryUser.nickname,
  avatarAssetId: null,
  cityCode: '110100',
  districtCode: '110108',
  locationPrecision: 'DISTRICT',
  locationLat: null,
  locationLng: null,
  locationText: '海淀区',
  availabilityStatus: 'OPEN_TO_MEET',
  foodTags: ['COFFEE'],
  message: '周末有空，一起喝杯咖啡。',
  updatedAt: FIXTURE_TIMESTAMP,
}

const foodMapOptions: FoodMapOptions = {
  availabilityStatuses: ['OPEN_TO_MEET', 'LIMITED_AVAILABILITY', 'PASSING_BY'],
  foodTags: ['COFFEE', 'MILK_TEA', 'HOT_POT', 'BBQ', 'CANTEEN_MEMORY', 'CITY_WALK', 'WEEKEND_MEAL', 'OTHER'],
  privacyPolicyVersion: '2026-07',
  privacyPolicyText: '仅展示由你主动选择的城市级信息。',
}

const memberActivities: MemberActivity[] = [
  {
    id: '88888888-8888-4888-8888-888888888881',
    activityType: 'FOOD_MAP_JOINED',
    actorDisplayName: '拾光同学',
    cityName: '北京市',
    availabilityStatus: 'OPEN_TO_MEET',
    createdAt: '2026-07-16T08:42:00+08:00',
  },
  {
    id: '88888888-8888-4888-8888-888888888882',
    activityType: 'PROFILE_UPDATED',
    actorDisplayName: '晨光同学',
    cityName: null,
    availabilityStatus: null,
    createdAt: '2026-07-16T07:25:00+08:00',
  },
  {
    id: '88888888-8888-4888-8888-888888888883',
    activityType: 'FOOD_MAP_STATUS_CHANGED',
    actorDisplayName: '远山同学',
    cityName: '北京市',
    availabilityStatus: 'LIMITED_AVAILABILITY',
    createdAt: '2026-07-15T21:00:00+08:00',
  },
]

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

function response(data: null): ApiResponse<void>
function response<T>(data: T): ApiResponse<T>
function response(data: unknown): ApiResponse<unknown> {
  return { code: 0, message: 'success', data, timestamp: FIXTURE_TIMESTAMP }
}

function pageData<T>(items: T[]): PageData<T> {
  return { items, page: 1, pageSize: 20, total: items.length }
}

async function fulfill(route: Route, data: unknown, status = 200) {
  await route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(response(data)) })
}

const VISUAL_AUTHORIZATION = `Bearer ${VISUAL_SESSION_TOKEN}`
const PUBLIC_AUTH_ENTRIES = new Set([
  'POST /api/v1/auth/login',
  'POST /api/v1/auth/register',
  'POST /api/v1/auth/send-verify-code',
])
const UUID_PATTERN = '[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}'
const USER_DETAIL_PATTERN = new RegExp(`^/api/v1/users/${UUID_PATTERN}$`, 'i')
const CONTACT_REVEAL_PATTERN = new RegExp(`^/api/v1/users/${UUID_PATTERN}/contacts/reveal$`, 'i')
const FOOD_MAP_MEMBER_DETAIL_PATTERN = new RegExp(`^/api/v1/food-map/members/${UUID_PATTERN}$`, 'i')
const MEDIA_ACCESS_PATTERN = new RegExp(`^/api/v1/media/${UUID_PATTERN}/access-url$`, 'i')
const ADMIN_USER_PATTERN = new RegExp(`^/api/v1/admin/users/${UUID_PATTERN}$`, 'i')
const ADMIN_INVITE_PATTERN = new RegExp(`^/api/v1/admin/invite-codes/${UUID_PATTERN}$`, 'i')
const ADMIN_FOOD_MAP_PATTERN = new RegExp(`^/api/v1/admin/food-map-profiles/${UUID_PATTERN}$`, 'i')
const ADMIN_MEDIA_PATTERN = new RegExp(`^/api/v1/admin/media-assets/${UUID_PATTERN}$`, 'i')
const DISTRICT_CATALOG_PATTERN = /^\/api\/v1\/cities\/(\d{6})\/districts$/u

type VisualHttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH'
interface VisualRouteDefinition {
  methods: readonly VisualHttpMethod[]
  path: string | RegExp
}

/** 与前端 API 客户端及后端 Controller 对齐的显式 method + path 契约。 */
export const VISUAL_ROUTE_MATRIX: readonly VisualRouteDefinition[] = [
  { methods: ['POST'], path: '/api/v1/auth/send-verify-code' },
  { methods: ['POST'], path: '/api/v1/auth/register' },
  { methods: ['POST'], path: '/api/v1/auth/reapply' },
  { methods: ['POST'], path: '/api/v1/auth/login' },
  { methods: ['GET'], path: '/api/v1/auth/me' },
  { methods: ['GET', 'PUT'], path: '/api/v1/users/me' },
  { methods: ['PUT'], path: '/api/v1/users/me/contacts' },
  { methods: ['POST'], path: '/api/v1/users/me/avatar' },
  { methods: ['PUT'], path: '/api/v1/users/me/card-style' },
  { methods: ['POST'], path: '/api/v1/users/me/card-background' },
  { methods: ['POST'], path: '/api/v1/users/me/deletion-request' },
  { methods: ['GET'], path: '/api/v1/users' },
  { methods: ['GET'], path: USER_DETAIL_PATTERN },
  { methods: ['POST'], path: CONTACT_REVEAL_PATTERN },
  { methods: ['GET'], path: '/api/v1/cities' },
  { methods: ['GET'], path: DISTRICT_CATALOG_PATTERN },
  { methods: ['GET'], path: '/api/v1/food-map/cities' },
  { methods: ['GET'], path: '/api/v1/food-map/members' },
  { methods: ['GET'], path: FOOD_MAP_MEMBER_DETAIL_PATTERN },
  { methods: ['GET'], path: '/api/v1/food-map/options' },
  { methods: ['GET', 'PUT'], path: '/api/v1/food-map/me' },
  { methods: ['PATCH'], path: '/api/v1/food-map/me/visibility' },
  { methods: ['GET'], path: '/api/v1/activities' },
  { methods: ['POST'], path: '/api/v1/media' },
  { methods: ['GET'], path: MEDIA_ACCESS_PATTERN },
  { methods: ['GET', 'PATCH'], path: '/api/v1/admin/users' },
  { methods: ['GET', 'PATCH'], path: ADMIN_USER_PATTERN },
  { methods: ['GET', 'POST', 'PATCH'], path: '/api/v1/admin/invite-codes' },
  { methods: ['PATCH'], path: ADMIN_INVITE_PATTERN },
  { methods: ['GET', 'PATCH'], path: '/api/v1/admin/food-map-profiles' },
  { methods: ['PATCH'], path: ADMIN_FOOD_MAP_PATTERN },
  { methods: ['GET', 'PATCH'], path: '/api/v1/admin/media-assets' },
  { methods: ['PATCH'], path: ADMIN_MEDIA_PATTERN },
  { methods: ['GET'], path: '/api/v1/admin/audit-logs' },
]

function parseHttpOrigin(value: string | undefined): string | null {
  if (!value) return null
  try {
    const url = new URL(value)
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.origin : null
  } catch {
    return null
  }
}

function matchesPath(pattern: string | RegExp, path: string): boolean {
  return typeof pattern === 'string' ? pattern === path : pattern.test(path)
}

function findRouteDefinition(path: string): VisualRouteDefinition | undefined {
  return VISUAL_ROUTE_MATRIX.find((definition) => matchesPath(definition.path, path))
}

function supportsMethod(definition: VisualRouteDefinition, method: string): boolean {
  return definition.methods.some((allowedMethod) => allowedMethod === method)
}

function isSupportedCoordinate(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max
}

const CARD_STYLE_PAYLOAD_KEYS: readonly (keyof UpdateCardStylePayload)[] = [
  'background', 'accent', 'avatarShape', 'showAvatar', 'showRealNameBadge', 'showBio', 'showCity',
  'showGraduationYear', 'showClassName', 'showCurrentStatus',
]

function isCardStylePayload(value: unknown): value is UpdateCardStylePayload {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const payload = value as Record<string, unknown>
  if (Object.keys(payload).length !== CARD_STYLE_PAYLOAD_KEYS.length
    || !CARD_STYLE_PAYLOAD_KEYS.every(key => Object.prototype.hasOwnProperty.call(payload, key))) return false
  return ['GRAIN', 'FILMSTRIP', 'CONTOUR', 'BLUEPRINT', 'CAMPUS', 'WARM', 'CUSTOM'].includes(String(payload.background))
    && ['DEFAULT', 'FILM', 'BLUE', 'GREEN'].includes(String(payload.accent))
    && ['CIRCLE', 'SQUIRCLE'].includes(String(payload.avatarShape))
    && CARD_STYLE_PAYLOAD_KEYS.slice(3).every(key => typeof payload[key] === 'boolean')
}

function findControlledDistrict(cityCode: string, districtCode: unknown): DistrictCatalogItem | null {
  if (typeof districtCode !== 'string') return null
  return districts.find((district) => (
    district.cityCode === cityCode && district.districtCode === districtCode
  )) ?? null
}

async function fulfillError(route: Route, status: number, code: number, message: string) {
  await route.fulfill({
    status,
    contentType: 'application/json',
    body: JSON.stringify({ code, message, data: null, timestamp: FIXTURE_TIMESTAMP }),
  })
}

export interface VisualApiRouteOptions {
  dashboardFoodMapState?: 'complete' | 'incomplete'
}

/** 为视觉测试注入可审计、无真实敏感信息的 API 响应和短期测试会话。 */
export async function installVisualApiRoutes(
  page: Page,
  options: VisualApiRouteOptions = {},
): Promise<void> {
  await page.addInitScript((sessionToken) => {
    localStorage.setItem('ym_access_token', `enc:${btoa(sessionToken)}`)
    localStorage.setItem('ym_token_expires_at', '2099-01-01T00:00:00Z')
  }, VISUAL_SESSION_TOKEN)

  let appOrigin = parseHttpOrigin(page.url())
  let currentAdminUser: AdminUser = { ...adminUser }
  let currentCardStyle = { ...myProfile.cardStyle }
  let currentFoodMapProfile: MyFoodMapProfile = options.dashboardFoodMapState === 'incomplete'
    ? {
        ...foodMapProfile,
        cityCode: null,
        districtCode: null,
        locationLat: null,
        locationLng: null,
        locationText: null,
        availabilityStatus: null,
        foodTags: [],
        message: null,
        visible: false,
        privacyPolicyVersion: null,
        privacyConfirmedAt: null,
      }
    : { ...foodMapProfile, foodTags: [...foodMapProfile.foodTags] }
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    const path = url.pathname
    const method = request.method()

    appOrigin ??= parseHttpOrigin(request.frame().url())
      ?? parseHttpOrigin(await request.headerValue('referer') ?? undefined)
    if (!appOrigin || url.origin !== appOrigin) {
      await route.abort('blockedbyclient')
      return
    }

    const endpointKey = `${method} ${path}`
    if (!PUBLIC_AUTH_ENTRIES.has(endpointKey)) {
      const authorization = await request.headerValue('authorization')
      if (authorization !== VISUAL_AUTHORIZATION) {
        return fulfillError(route, 401, 40100, '未登录或令牌无效')
      }
    }

    const definition = findRouteDefinition(path)
    if (definition && !supportsMethod(definition, method)) {
      return fulfillError(route, 405, 40500, '请求方法不支持')
    }
    if (!definition) return fulfillError(route, 501, 50000, '视觉测试未声明此接口')

    if (method === 'POST' && path === '/api/v1/auth/send-verify-code') return fulfill(route, null)
    if (method === 'POST' && path === '/api/v1/auth/register') return fulfill(route, null)
    if (method === 'POST' && path === '/api/v1/auth/reapply') return fulfill(route, null)
    if (method === 'POST' && path === '/api/v1/auth/login') {
      const loginResult: LoginResult = {
        accessToken: VISUAL_SESSION_TOKEN,
        expiresAt: '2099-01-01T00:00:00Z',
      }
      return fulfill(route, loginResult)
    }

    if (method === 'GET' && path === '/api/v1/auth/me') return fulfill(route, account)
    if (method === 'GET' && path === '/api/v1/users/me') return fulfill(route, myProfile)
    if (method === 'PUT' && path === '/api/v1/users/me') return fulfill(route, myProfile)
    if (method === 'PUT' && path === '/api/v1/users/me/contacts') return fulfill(route, myProfile.contacts)
    if (method === 'POST' && path === '/api/v1/users/me/avatar') {
      const uploadedAvatar: MediaUploadResponse = {
        id: MEDIA_ID,
        purpose: 'AVATAR',
        contentType: 'image/webp',
        sizeBytes: 32_768,
        width: 512,
        height: 512,
      }
      return fulfill(route, uploadedAvatar)
    }
    if (method === 'PUT' && path === '/api/v1/users/me/card-style') {
      const payload = request.postDataJSON() as unknown
      if (!isCardStylePayload(payload)) return fulfillError(route, 400, 40000, '名片样式参数无效')
      if (payload.background === 'CUSTOM' && currentCardStyle.backgroundAssetId === null) {
        return fulfillError(route, 400, 40000, '请先上传名片背景')
      }
      currentCardStyle = {
        ...payload,
        backgroundAssetId: payload.background === 'CUSTOM' ? currentCardStyle.backgroundAssetId : null,
      }
      return fulfill(route, currentCardStyle)
    }
    if (method === 'POST' && path === '/api/v1/users/me/card-background') {
      const contentType = await request.headerValue('content-type')
      const multipartBody = request.postData() ?? ''
      if (!contentType?.toLowerCase().startsWith('multipart/form-data;')
        || !multipartBody.includes('name="file"')) {
        return fulfillError(route, 400, 40000, '名片背景文件必填')
      }
      currentCardStyle = {
        ...currentCardStyle,
        background: 'CUSTOM',
        backgroundAssetId: MEDIA_ID,
      }
      return fulfill(route, currentCardStyle)
    }
    if (method === 'POST' && path === '/api/v1/users/me/deletion-request') return fulfill(route, null)
    if (method === 'GET' && USER_DETAIL_PATTERN.test(path)) return fulfill(route, publicProfile)
    if (method === 'GET' && path === '/api/v1/users') return fulfill(route, pageData([directoryUser]))
    if (method === 'POST' && CONTACT_REVEAL_PATTERN.test(path)) {
      const revealedContact: ContactRevealResponse = {
        contactType: 'WECHAT',
        value: 'visual-fixture-only',
        displaySeconds: 60,
      }
      return fulfill(route, revealedContact)
    }
    if (method === 'GET' && path === '/api/v1/cities') return fulfill(route, cities)
    const districtPath = DISTRICT_CATALOG_PATTERN.exec(path)
    if (method === 'GET' && districtPath) {
      const cityCode = districtPath[1]
      if (!cities.some((city) => city.cityCode === cityCode)) {
        return fulfillError(route, 404, 40400, '城市不存在或未启用')
      }
      return fulfill(route, districts.filter((district) => district.cityCode === cityCode))
    }
    if (method === 'GET' && path === '/api/v1/food-map/me') return fulfill(route, currentFoodMapProfile)
    if (method === 'PUT' && path === '/api/v1/food-map/me') {
      const payload = request.postDataJSON() as Record<string, unknown>
      const cityCode = typeof payload.cityCode === 'string' ? payload.cityCode : ''
      const city = cities.find((item) => item.cityCode === cityCode)
      if (!city) return fulfillError(route, 404, 40400, '城市不存在或未启用')
      const availabilityStatus = typeof payload.availabilityStatus === 'string'
        ? payload.availabilityStatus
        : ''
      const foodTags = Array.isArray(payload.foodTags) ? payload.foodTags : null
      const visible = payload.visible
      const locationPrecision = payload.locationPrecision === undefined
        ? 'CITY'
        : payload.locationPrecision
      const isDetailedLocation = locationPrecision === 'DISTRICT' || locationPrecision === 'PRECISE'
      const district = isDetailedLocation ? findControlledDistrict(cityCode, payload.districtCode) : null
      const markerLabel = typeof payload.markerLabel === 'string' ? payload.markerLabel.trim() : null
      const hasValidCoordinates = isSupportedCoordinate(payload.locationLat, 3, 54)
        && isSupportedCoordinate(payload.locationLng, 73, 136)
      const canReusePreciseLocationText = locationPrecision === 'PRECISE'
        && markerLabel === null
        && currentFoodMapProfile.locationPrecision === 'PRECISE'
        && currentFoodMapProfile.locationText !== null
        && currentFoodMapProfile.locationText.trim().length > 0
        && currentFoodMapProfile.cityCode === cityCode
        && currentFoodMapProfile.districtCode === district?.districtCode
        && currentFoodMapProfile.locationLat === payload.locationLat
        && currentFoodMapProfile.locationLng === payload.locationLng
      const valid = foodMapOptions.availabilityStatuses.includes(availabilityStatus as never)
        && foodTags?.every(tag => foodMapOptions.foodTags.includes(tag as never))
        && foodTags.length <= 5
        && new Set(foodTags).size === foodTags.length
        && typeof visible === 'boolean'
        && ['CITY', 'DISTRICT', 'PRECISE'].includes(String(locationPrecision))
        && (!isDetailedLocation || (district !== null && hasValidCoordinates))
        && (locationPrecision !== 'PRECISE' || canReusePreciseLocationText
          || (markerLabel !== null && markerLabel.length >= 1 && markerLabel.length <= 80))
        && (!visible || payload.privacyPolicyVersion === foodMapOptions.privacyPolicyVersion)
      if (!valid) return fulfillError(route, 400, 40000, '蹭饭资料参数无效')
      const generatedLocationText = !isDetailedLocation
        ? null
        : canReusePreciseLocationText
          ? currentFoodMapProfile.locationText
          : `${district?.cityName} · ${district?.districtName}${locationPrecision === 'PRECISE' ? ` · ${markerLabel}` : ''}`
      currentFoodMapProfile = {
        ...currentFoodMapProfile,
        cityCode,
        districtCode: district?.districtCode ?? null,
        availabilityStatus: availabilityStatus as MyFoodMapProfile['availabilityStatus'],
        foodTags: [...(foodTags ?? [])] as MyFoodMapProfile['foodTags'],
        visible,
        locationPrecision: locationPrecision as MyFoodMapProfile['locationPrecision'],
        locationLat: isDetailedLocation ? payload.locationLat as number : null,
        locationLng: isDetailedLocation ? payload.locationLng as number : null,
        locationText: generatedLocationText,
        message: typeof payload.message === 'string' ? payload.message : null,
        privacyPolicyVersion: visible
          ? foodMapOptions.privacyPolicyVersion
          : currentFoodMapProfile.privacyPolicyVersion,
        privacyConfirmedAt: visible ? FIXTURE_TIMESTAMP : currentFoodMapProfile.privacyConfirmedAt,
        updatedAt: FIXTURE_TIMESTAMP,
      }
      return fulfill(route, currentFoodMapProfile)
    }
    if (method === 'PATCH' && path === '/api/v1/food-map/me/visibility') {
      const payload = request.postDataJSON() as Record<string, unknown>
      if (payload.visible !== false) {
        return fulfillError(route, 400, 40000, '仅支持关闭地图展示')
      }
      currentFoodMapProfile = { ...currentFoodMapProfile, visible: false, updatedAt: FIXTURE_TIMESTAMP }
      return fulfill(route, currentFoodMapProfile)
    }
    if (method === 'GET' && path === '/api/v1/food-map/cities') return fulfill(route, cityAggregations)
    if (method === 'GET' && FOOD_MAP_MEMBER_DETAIL_PATTERN.test(path)) return fulfill(route, publicFoodMapProfile)
    if (method === 'GET' && path === '/api/v1/food-map/members') {
      const cityCode = url.searchParams.get('cityCode')
      if (!cityCode) return fulfillError(route, 400, 40000, 'cityCode 必填')
      const pageNumber = Number(url.searchParams.get('page') ?? '1')
      const pageSize = Number(url.searchParams.get('pageSize') ?? '20')
      if (!Number.isInteger(pageNumber) || pageNumber < 1 || !Number.isInteger(pageSize) || pageSize < 1) {
        return fulfillError(route, 400, 40000, '分页参数无效')
      }
      const excludeSelf = url.searchParams.get('excludeSelf') === 'true'
      const candidates = [foodMapMember].filter(member =>
        member.cityCode === cityCode && (!excludeSelf || member.userId !== CURRENT_USER_ID))
      const offset = (pageNumber - 1) * pageSize
      return fulfill(route, {
        items: candidates.slice(offset, offset + pageSize),
        page: pageNumber,
        pageSize,
        total: candidates.length,
      } satisfies PageData<FoodMapMember>)
    }
    if (method === 'GET' && path === '/api/v1/food-map/options') return fulfill(route, foodMapOptions)
    if (method === 'GET' && path === '/api/v1/activities') {
      return fulfill(route, {
        items: memberActivities,
        page: 1,
        pageSize: 4,
        total: memberActivities.length,
      } satisfies PageData<MemberActivity>)
    }
    if (method === 'POST' && path === '/api/v1/media') {
      const uploadedMedia: MediaUploadResponse = {
        id: MEDIA_ID,
        purpose: 'SITE_IMAGE',
        contentType: 'image/webp',
        sizeBytes: 32_768,
        width: 512,
        height: 512,
      }
      return fulfill(route, uploadedMedia)
    }
    if (method === 'GET' && MEDIA_ACCESS_PATTERN.test(path)) {
      const noExternalAsset: MediaAccessUrlResponse = {
        url: 'https://visual-media.invalid/private?signature=redacted',
        expiresInSeconds: 300,
      }
      return fulfill(route, noExternalAsset)
    }
    if (method === 'GET' && path === '/api/v1/admin/users') return fulfill(route, pageData([currentAdminUser]))
    if (method === 'GET' && ADMIN_USER_PATTERN.test(path)) return fulfill(route, currentAdminUser)
    if (method === 'PATCH' && (path === '/api/v1/admin/users' || ADMIN_USER_PATTERN.test(path))) {
      currentAdminUser = { ...currentAdminUser, accountStatus: 'ACTIVE', updatedAt: FIXTURE_TIMESTAMP }
      return fulfill(route, null)
    }
    if (method === 'GET' && path === '/api/v1/admin/invite-codes') return fulfill(route, pageData([adminInvite]))
    if (method === 'POST' && path === '/api/v1/admin/invite-codes') {
      const createdInvite: AdminInviteCodeCreateResult = {
        id: INVITE_ID,
        plaintext: 'VISUAL-ONLY-CODE',
        maxUses: 3,
        expiresAt: null,
        createdAt: FIXTURE_TIMESTAMP,
      }
      return fulfill(route, createdInvite)
    }
    if (method === 'PATCH' && (path === '/api/v1/admin/invite-codes' || ADMIN_INVITE_PATTERN.test(path))) {
      return fulfill(route, null)
    }
    if (method === 'GET' && path === '/api/v1/admin/food-map-profiles') return fulfill(route, pageData([adminFoodProfile]))
    if (method === 'PATCH' && (path === '/api/v1/admin/food-map-profiles' || ADMIN_FOOD_MAP_PATTERN.test(path))) {
      return fulfill(route, null)
    }
    if (method === 'GET' && path === '/api/v1/admin/media-assets') return fulfill(route, pageData([adminMedia]))
    if (method === 'PATCH' && (path === '/api/v1/admin/media-assets' || ADMIN_MEDIA_PATTERN.test(path))) {
      return fulfill(route, null)
    }
    if (method === 'GET' && path === '/api/v1/admin/audit-logs') return fulfill(route, pageData([adminAudit]))

    await fulfillError(route, 501, 50000, '视觉测试未声明此接口')
  })
}
