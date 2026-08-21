import type { ContactType, CurrentStatus, FoodTag } from '../../../src/types'

type UnknownRecord = Record<string, unknown>

export type DirectoryEvidenceMode = 'page' | 'detail'

export interface CityCenterEvidence {
  safe: boolean
  catalogCount: number
  aggregationCount: number
  centerMatchesExactly: boolean
}

export interface DirectoryPrivacyEvidence {
  safe: boolean
  targetCount: number
}

export interface DirectoryPrivacyExpectation {
  realName?: string | null
  avatarAssetId?: string | null
  contactCount?: number
}

export interface RuntimePrivacySecrets {
  email: string
  realName: string
  hiddenContact: string
}

export type CleanupDirtyState = Record<string, boolean>

export interface FoodMapMemberPrivacyExpectation {
  precision: 'CITY' | 'DISTRICT' | 'PRECISE'
  cityCode: string
  districtCode?: string | null
  locationLat: number | null
  locationLng: number | null
  locationText: string | null
  realName?: string | null
  avatarAssetId?: string | null
  contactCount?: number
}

const ENVELOPE_KEYS = ['code', 'data', 'message', 'timestamp'] as const
const DIRECTORY_KEYS = [
  'avatarAssetId',
  'bio',
  'className',
  'contacts',
  'currentCityCode',
  'currentStatus',
  'graduationYear',
  'major',
  'nickname',
  'realName',
  'userId',
] as const
const PUBLIC_PROFILE_KEYS = [...DIRECTORY_KEYS, 'cardStyle'] as const
const CONTACT_KEYS = ['maskedValue', 'type', 'visibleToActiveUsers'] as const
const CARD_STYLE_KEYS = [
  'accent', 'avatarShape', 'background', 'backgroundAssetId', 'showAvatar', 'showBio',
  'showCity', 'showClassName', 'showCurrentStatus', 'showGraduationYear', 'showRealNameBadge',
] as const
const PAGE_KEYS = ['items', 'page', 'pageSize', 'total'] as const
const FOOD_MAP_MEMBER_KEYS = [
  'availabilityStatus', 'avatarAssetId', 'cityCode', 'contacts', 'districtCode', 'foodTags', 'locationLat',
  'locationLng', 'locationText', 'message', 'nickname', 'realName', 'updatedAt', 'userId',
] as const
const CATALOG_KEYS = [
  'cityAdcode', 'cityCode', 'cityName', 'latitude', 'longitude', 'provinceAdcode', 'provinceName',
] as const
const AGGREGATION_KEYS = [
  ...CATALOG_KEYS, 'coffeeCount', 'openToMeetCount', 'visibleMemberCount',
] as const
const CONTACT_TYPES = [
  'WECHAT', 'QQ', 'PHONE', 'EMAIL', 'WEIBO', 'XIAOHONGSHU', 'DOUYIN', 'OTHER',
] as const satisfies readonly ContactType[]
const CURRENT_STATUSES = [
  'WORKING', 'POSTGRADUATE', 'POSTGRADUATE_PREP', 'OVERSEAS', 'FREELANCE', 'JOB_SEEKING', 'OTHER',
] as const satisfies readonly CurrentStatus[]
const CARD_BACKGROUNDS = ['GRAIN', 'FILMSTRIP', 'CONTOUR', 'BLUEPRINT', 'CAMPUS', 'WARM', 'CUSTOM'] as const
const CARD_ACCENTS = ['DEFAULT', 'FILM', 'BLUE', 'GREEN'] as const
const CARD_AVATAR_SHAPES = ['CIRCLE', 'SQUIRCLE'] as const
const FOOD_TAGS = [
  'COFFEE', 'MILK_TEA', 'HOT_POT', 'BBQ', 'CANTEEN_MEMORY', 'CITY_WALK', 'WEEKEND_MEAL', 'OTHER',
] as const satisfies readonly FoodTag[]
const AVAILABILITY_STATUSES = ['OPEN_TO_MEET', 'LIMITED_AVAILABILITY', 'PASSING_BY'] as const
const CONTROLLED_CITY_CODE = /^\d{6}$/u
const GENERIC_SECRET = /bearer\s|access[_-]?token|password|verification[_-]?code|invite[_-]?(?:code|plaintext)|encrypted[_-]?value|encryption[_-]?key|object[_-]?key|bucket[_-]?name|secret[_-]?key|x-amz|https?:\/\//i

function record(value: unknown): UnknownRecord | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as UnknownRecord
    : null
}

/** 严格读取浏览器会话中的隐私哨兵，任一必需秘密缺失或类型错误即拒绝继续验收。 */
export function parseRuntimePrivacySecrets(raw: string | null): RuntimePrivacySecrets | null {
  if (typeof raw !== 'string' || raw.length === 0) return null
  try {
    const value = record(JSON.parse(raw) as unknown)
    const email = value?.email
    const realName = value?.realName
    const hiddenContact = value?.hiddenContact
    if (typeof email !== 'string' || email.trim().length === 0
      || typeof realName !== 'string' || realName.trim().length === 0
      || typeof hiddenContact !== 'string' || hiddenContact.trim().length === 0) return null
    return { email, realName, hiddenContact }
  } catch {
    return null
  }
}

/**
 * 只对明确缺失的真实高德外部前置给出 NOT_RUN；一旦配置启用，后续 SDK、
 * 插件、网络与返回契约都必须进入用例主体并以异常或断言失败结束。
 */
export function classifyAmapExternalPrerequisites(value: {
  enabled: string | undefined
  webKeyFile: string | undefined
  securityCodeFile: string | undefined
}): { result: 'run' | 'skip'; reason: string } {
  if (value.enabled !== 'true') {
    return { result: 'skip', reason: '候选未明确启用真实高德配置' }
  }
  if (!value.webKeyFile?.trim() || !value.securityCodeFile?.trim()) {
    return { result: 'skip', reason: '候选未提供成对的高德凭据文件' }
  }
  return { result: 'run', reason: '' }
}

/** 脏状态需要清理但必需浏览器资源已关闭时，返回单个明确的 fail-closed 错误。 */
export function createClosedDirtyCleanupError(
  scope: string,
  dirtyState: CleanupDirtyState,
  closedResources: readonly string[],
): Error | null {
  const dirtyKeys = Object.entries(dirtyState).filter(([, dirty]) => dirty).map(([key]) => key)
  if (dirtyKeys.length === 0 || closedResources.length === 0) return null
  return new Error(
    `${scope}仍有脏状态 ${dirtyKeys.join(', ')}，但清理资源已关闭：${closedResources.join(', ')}`,
  )
}

/** 确保清理后的全部显式状态均已恢复，防止 cleanup 分支假绿。 */
export function assertCleanupStateClean(scope: string, dirtyState: CleanupDirtyState): void {
  const dirtyKeys = Object.entries(dirtyState).filter(([, dirty]) => dirty).map(([key]) => key)
  if (dirtyKeys.length > 0) throw new Error(`${scope}清理终态仍有脏状态：${dirtyKeys.join(', ')}`)
}

/** 主流程与 finally 清理都失败时，保留两个错误而不是让 close 覆盖主失败证据。 */
export function throwWithPrimaryAndCleanupErrors(
  primaryError: unknown,
  cleanupErrors: readonly unknown[],
  aggregateMessage: string,
): never {
  if (cleanupErrors.length > 0) {
    throw new AggregateError([primaryError, ...cleanupErrors], aggregateMessage)
  }
  throw primaryError
}

/** 只在对应服务端写请求成功后标记脏状态，本地草稿不影响清理判定。 */
export function markDirtyOnSuccessfulCommit(status: number, onCommitted: () => void): void {
  if (status >= 200 && status < 300) onCommitted()
}

/** 响应到达时先记录已提交写操作，再把响应交给后续证据校验。 */
export async function observeSuccessfulCommit<T extends { status: () => number }>(
  responsePromise: Promise<T>,
  onCommitted: () => void,
): Promise<T> {
  const response = await responsePromise
  markDirtyOnSuccessfulCommit(response.status(), onCommitted)
  return response
}

function hasExactKeys(value: UnknownRecord, keys: readonly string[]): boolean {
  const actual = Object.keys(value).sort()
  const expected = [...keys].sort()
  return actual.length === expected.length && actual.every((key, index) => key === expected[index])
}

function hasSafeEnvelopeShape(value: unknown): value is UnknownRecord {
  const envelope = record(value)
  return Boolean(
    envelope
    && hasExactKeys(envelope, ENVELOPE_KEYS)
    && typeof envelope.code === 'number'
    && typeof envelope.message === 'string'
    && typeof envelope.timestamp === 'string'
    && envelope.timestamp.length > 0,
  )
}

function containsNoSecrets(value: unknown, runtimeSecrets: readonly string[]): boolean {
  const serialized = JSON.stringify(value)
  return !GENERIC_SECRET.test(serialized)
    && runtimeSecrets.every(secret => !secret || !serialized.includes(secret))
}

function isNonNegativeInteger(value: unknown): boolean {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0
}

function isUuid(value: unknown): boolean {
  return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
}

function isNullableString(value: unknown): boolean {
  return value === null || typeof value === 'string'
}

function isAllowedValue<T extends string>(value: unknown, allowed: readonly T[]): value is T {
  return typeof value === 'string' && allowed.some(candidate => candidate === value)
}

function isNullableAllowedValue<T extends string>(value: unknown, allowed: readonly T[]): value is T | null {
  return value === null || isAllowedValue(value, allowed)
}

function isCoordinate(value: unknown, min: number, max: number): boolean {
  return value === null
    || (typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max)
}

function isContact(value: unknown): boolean {
  const contact = record(value)
  return Boolean(
    contact
    && hasExactKeys(contact, CONTACT_KEYS)
    && isAllowedValue(contact.type, CONTACT_TYPES)
    && typeof contact.maskedValue === 'string'
    && contact.maskedValue.trim().length > 0
    && contact.visibleToActiveUsers === true,
  )
}

function isCardStyle(value: unknown): value is UnknownRecord {
  const style = record(value)
  if (!style || !hasExactKeys(style, CARD_STYLE_KEYS)) return false
  const background = isAllowedValue(style.background, CARD_BACKGROUNDS) ? style.background : null
  const backgroundAssetId = style.backgroundAssetId
  return Boolean(
    background
    && (background === 'CUSTOM'
      ? isUuid(backgroundAssetId)
      : backgroundAssetId === null)
    && isAllowedValue(style.accent, CARD_ACCENTS)
    && isAllowedValue(style.avatarShape, CARD_AVATAR_SHAPES)
    && typeof style.showAvatar === 'boolean'
    && typeof style.showRealNameBadge === 'boolean'
    && typeof style.showBio === 'boolean'
    && typeof style.showCity === 'boolean'
    && typeof style.showGraduationYear === 'boolean'
    && typeof style.showClassName === 'boolean'
    && typeof style.showCurrentStatus === 'boolean',
  )
}

function isDirectoryItem(value: unknown, mode: DirectoryEvidenceMode): value is UnknownRecord {
  const item = record(value)
  return Boolean(
    item
    && hasExactKeys(item, mode === 'detail' ? PUBLIC_PROFILE_KEYS : DIRECTORY_KEYS)
    && isUuid(item.userId)
    && typeof item.nickname === 'string'
    && isNullableString(item.realName)
    && isNullableString(item.className)
    && isNullableString(item.major)
    && (item.graduationYear === null || isNonNegativeInteger(item.graduationYear))
    && isNullableString(item.currentCityCode)
    && isNullableAllowedValue(item.currentStatus, CURRENT_STATUSES)
    && isNullableString(item.bio)
    && (item.avatarAssetId === null || isUuid(item.avatarAssetId))
    && Array.isArray(item.contacts)
    && item.contacts.every(isContact)
    && (mode !== 'detail' || isCardStyle(item.cardStyle))
  )
}

function isFoodMapMember(value: unknown): value is UnknownRecord {
  const item = record(value)
  return Boolean(
    item
    && hasExactKeys(item, FOOD_MAP_MEMBER_KEYS)
    && isUuid(item.userId)
    && isNullableString(item.nickname)
    && isNullableString(item.realName)
    && (item.avatarAssetId === null || isUuid(item.avatarAssetId))
    && typeof item.cityCode === 'string'
    && CONTROLLED_CITY_CODE.test(item.cityCode)
    && (item.districtCode === null
      || (typeof item.districtCode === 'string' && CONTROLLED_CITY_CODE.test(item.districtCode)))
    && isCoordinate(item.locationLat, -90, 90)
    && isCoordinate(item.locationLng, -180, 180)
    && isNullableString(item.locationText)
    && isAllowedValue(item.availabilityStatus, AVAILABILITY_STATUSES)
    && Array.isArray(item.foodTags)
    && item.foodTags.length <= 5
    && new Set(item.foodTags).size === item.foodTags.length
    && item.foodTags.every(tag => isAllowedValue(tag, FOOD_TAGS))
    && isNullableString(item.message)
    && Array.isArray(item.contacts)
    && item.contacts.every(isContact)
    && typeof item.updatedAt === 'string'
    && item.updatedAt.length > 0,
  )
}

function isCityItem(value: unknown, keys: readonly string[]): value is UnknownRecord {
  const item = record(value)
  return Boolean(
    item
    && hasExactKeys(item, keys)
    && typeof item.cityCode === 'string'
    && typeof item.cityName === 'string'
    && typeof item.provinceName === 'string'
    && typeof item.provinceAdcode === 'string'
    && typeof item.cityAdcode === 'string'
    && typeof item.longitude === 'number'
    && Number.isFinite(item.longitude)
    && typeof item.latitude === 'number'
    && Number.isFinite(item.latitude),
  )
}

/** 检查 PENDING 请求只得到通用、无数据、无秘密的账号状态错误信封。 */
export function inspectPendingForbiddenEnvelope(
  value: unknown,
  runtimeIdentities: readonly string[] = [],
): boolean {
  if (!hasSafeEnvelopeShape(value)) return false
  return value.code === 40301
    && value.message === '账号不可用'
    && value.data === null
    && containsNoSecrets(value, runtimeIdentities)
}

/** 将真实受控城市目录与聚合结果按 cityCode 一一对应，并逐值比较其中心点。 */
export function inspectCityCenterEvidence(
  catalogEnvelope: unknown,
  aggregationEnvelope: unknown,
  cityCode: string,
): CityCenterEvidence {
  if (!hasSafeEnvelopeShape(catalogEnvelope) || !hasSafeEnvelopeShape(aggregationEnvelope)
    || catalogEnvelope.code !== 0 || aggregationEnvelope.code !== 0
    || !Array.isArray(catalogEnvelope.data) || !Array.isArray(aggregationEnvelope.data)) {
    return { safe: false, catalogCount: 0, aggregationCount: 0, centerMatchesExactly: false }
  }
  const catalogSafe = catalogEnvelope.data.every(item => isCityItem(item, CATALOG_KEYS))
  const aggregationSafe = aggregationEnvelope.data.every(item => (
    isCityItem(item, AGGREGATION_KEYS)
    && isNonNegativeInteger(record(item)?.visibleMemberCount)
    && isNonNegativeInteger(record(item)?.openToMeetCount)
    && isNonNegativeInteger(record(item)?.coffeeCount)
  ))
  const catalog = catalogEnvelope.data.filter(item => record(item)?.cityCode === cityCode)
  const aggregation = aggregationEnvelope.data.filter(item => record(item)?.cityCode === cityCode)
  const controlled = record(catalog[0])
  const aggregate = record(aggregation[0])
  return {
    safe: catalogSafe && aggregationSafe && containsNoSecrets(catalogEnvelope, [])
      && containsNoSecrets(aggregationEnvelope, []),
    catalogCount: catalog.length,
    aggregationCount: aggregation.length,
    centerMatchesExactly: catalog.length === 1
      && aggregation.length === 1
      && controlled?.longitude === aggregate?.longitude
      && controlled?.latitude === aggregate?.latitude,
  }
}

/** 检查未公开同学录资料的直接详情请求只返回通用 404。 */
export function inspectDirectoryDetailRejection(
  value: unknown,
  runtimeSecrets: readonly string[],
): boolean {
  return hasSafeEnvelopeShape(value)
    && value.code === 40400
    && value.data === null
    && containsNoSecrets(value, runtimeSecrets)
}

/** 检查同学录列表或详情的精确 DTO 白名单及目标用户的隐藏字段。 */
export function inspectDirectoryPrivacyEnvelope(
  value: unknown,
  mode: DirectoryEvidenceMode,
  targetId: string,
  runtimeSecrets: readonly string[],
  expected: DirectoryPrivacyExpectation = {},
): DirectoryPrivacyEvidence {
  if (!hasSafeEnvelopeShape(value) || value.code !== 0 || !containsNoSecrets(value, runtimeSecrets)) {
    return { safe: false, targetCount: 0 }
  }

  let items: unknown[]
  if (mode === 'detail') {
    items = [value.data]
  } else {
    const page = record(value.data)
    if (!page || !hasExactKeys(page, PAGE_KEYS) || !Array.isArray(page.items)
      || !(typeof page.page === 'number' && isNonNegativeInteger(page.page) && page.page >= 1)
      || !(typeof page.pageSize === 'number' && isNonNegativeInteger(page.pageSize) && page.pageSize >= 1)
      || !(typeof page.total === 'number' && isNonNegativeInteger(page.total) && page.total >= page.items.length)) {
      return { safe: false, targetCount: 0 }
    }
    items = page.items
  }

  if (!items.every(item => isDirectoryItem(item, mode))) return { safe: false, targetCount: 0 }
  const targets = items.filter(item => record(item)?.userId === targetId)
  const targetFieldsExpected = targets.every((item) => {
    const target = record(item)
    return target?.realName === (expected.realName ?? null)
      && target.avatarAssetId === (expected.avatarAssetId ?? null)
      && Array.isArray(target.contacts)
      && target.contacts.length === (expected.contactCount ?? 0)
  })
  return {
    safe: targetFieldsExpected,
    targetCount: targets.length,
  }
}

/** 检查地图成员分页的精确 DTO 白名单，以及目标成员按开关和精度过滤后的字段。 */
export function inspectFoodMapMemberEnvelope(
  value: unknown,
  targetId: string,
  runtimeSecrets: readonly string[],
  expected: FoodMapMemberPrivacyExpectation,
): DirectoryPrivacyEvidence {
  if (!hasSafeEnvelopeShape(value) || value.code !== 0 || !containsNoSecrets(value, runtimeSecrets)) {
    return { safe: false, targetCount: 0 }
  }
  const page = record(value.data)
  if (!page || !hasExactKeys(page, PAGE_KEYS) || !Array.isArray(page.items)
    || !isNonNegativeInteger(page.page) || Number(page.page) < 1
    || !isNonNegativeInteger(page.pageSize) || Number(page.pageSize) < 1
    || !isNonNegativeInteger(page.total) || Number(page.total) < page.items.length
    || !page.items.every(isFoodMapMember)) return { safe: false, targetCount: 0 }

  const targets = page.items.filter(item => record(item)?.userId === targetId)
  const target = record(targets[0])
  if (targets.length !== 1 || !target) return { safe: false, targetCount: targets.length }
  const locationSafe = expected.precision === 'CITY'
    ? expected.locationLat === null && expected.locationLng === null && expected.locationText === null
      && target.locationLat === expected.locationLat
      && target.locationLng === expected.locationLng
      && target.locationText === expected.locationText
    : expected.precision === 'DISTRICT'
      ? expected.locationLat === null && expected.locationLng === null
        && target.locationLat === expected.locationLat
        && target.locationLng === expected.locationLng
        && target.locationText === expected.locationText
      : typeof expected.locationLat === 'number' && Number.isFinite(expected.locationLat)
        && typeof expected.locationLng === 'number' && Number.isFinite(expected.locationLng)
        && target.locationLat === expected.locationLat
        && target.locationLng === expected.locationLng
        && target.locationText === expected.locationText
  return {
    safe: target.cityCode === expected.cityCode
      && target.districtCode === (expected.districtCode ?? null)
      && locationSafe
      && target.realName === (expected.realName ?? null)
      && target.avatarAssetId === (expected.avatarAssetId ?? null)
      && Array.isArray(target.contacts)
      && target.contacts.length === (expected.contactCount ?? 0),
    targetCount: targets.length,
  }
}

/**
 * 检查关闭展示后的真实成员分页：完整响应仍须满足严格白名单，且目标成员
 * 必须按稳定 userId 精确为零。调用方只消费布尔值和计数，避免输出响应正文。
 */
export function inspectFoodMapMemberAbsenceEnvelope(
  value: unknown,
  targetId: string,
  runtimeSecrets: readonly string[],
): DirectoryPrivacyEvidence {
  if (!hasSafeEnvelopeShape(value) || value.code !== 0 || !containsNoSecrets(value, runtimeSecrets)) {
    return { safe: false, targetCount: 0 }
  }
  const page = record(value.data)
  if (!page || !hasExactKeys(page, PAGE_KEYS) || !Array.isArray(page.items)
    || !isNonNegativeInteger(page.page) || Number(page.page) < 1
    || !isNonNegativeInteger(page.pageSize) || Number(page.pageSize) < 1
    || !isNonNegativeInteger(page.total) || Number(page.total) < page.items.length
    || !page.items.every(isFoodMapMember)) return { safe: false, targetCount: 0 }

  const targetCount = page.items.filter(item => record(item)?.userId === targetId).length
  return { safe: targetCount === 0, targetCount }
}
