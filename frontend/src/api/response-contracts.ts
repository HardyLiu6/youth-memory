import { ApiError } from './request'
import { isOffsetDateTime } from '@/utils/offset-date-time'
import type {
  AvailabilityStatus,
  CardAccent,
  CardAvatarShape,
  CardBackground,
  CardStyle,
  ContactType,
  CurrentStatus,
  FoodTag,
  LocationPrecision,
  MediaAccessUrlResponse,
  MyProfile,
  PublicFoodMapProfile,
  PublicUserProfile,
  UserContact,
} from '@/types'

const RESPONSE_ERROR = '响应异常，请稍后重试'
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu
const CITY_CODE_PATTERN = /^\d{6}$/u

const CARD_BACKGROUNDS: readonly CardBackground[] = [
  'GRAIN', 'FILMSTRIP', 'CONTOUR', 'BLUEPRINT', 'CAMPUS', 'WARM', 'CUSTOM',
]
const CARD_ACCENTS: readonly CardAccent[] = ['DEFAULT', 'FILM', 'BLUE', 'GREEN']
const CARD_AVATAR_SHAPES: readonly CardAvatarShape[] = ['CIRCLE', 'SQUIRCLE']
const CURRENT_STATUSES: readonly CurrentStatus[] = [
  'WORKING', 'POSTGRADUATE', 'POSTGRADUATE_PREP', 'OVERSEAS', 'FREELANCE', 'JOB_SEEKING', 'OTHER',
]
const CONTACT_TYPES: readonly ContactType[] = [
  'WECHAT', 'QQ', 'PHONE', 'EMAIL', 'WEIBO', 'XIAOHONGSHU', 'DOUYIN', 'OTHER',
]
const LOCATION_PRECISIONS: readonly LocationPrecision[] = ['CITY', 'DISTRICT', 'PRECISE']
const AVAILABILITY_STATUSES: readonly AvailabilityStatus[] = [
  'OPEN_TO_MEET', 'LIMITED_AVAILABILITY', 'PASSING_BY',
]
const FOOD_TAGS: readonly FoodTag[] = [
  'COFFEE', 'MILK_TEA', 'HOT_POT', 'BBQ', 'CANTEEN_MEMORY', 'CITY_WALK', 'WEEKEND_MEAL', 'OTHER',
]

type UnknownRecord = Record<string, unknown>

function invalidResponse(): never {
  throw new ApiError(50000, RESPONSE_ERROR, 200)
}

function record(value: unknown): UnknownRecord {
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalidResponse()
  return value as UnknownRecord
}

function rejectKeys(value: UnknownRecord, keys: readonly string[]): void {
  if (keys.some(key => Object.prototype.hasOwnProperty.call(value, key))) invalidResponse()
}

function string(value: unknown): string {
  if (typeof value !== 'string' || value.length === 0) invalidResponse()
  return value
}

function nullableString(value: unknown): string | null {
  if (value === null) return null
  if (typeof value !== 'string') invalidResponse()
  return value
}

function boolean(value: unknown): boolean {
  if (typeof value !== 'boolean') invalidResponse()
  return value
}

function enumeration<T extends string>(value: unknown, values: readonly T[]): T {
  const parsed = string(value)
  if (!values.includes(parsed as T)) invalidResponse()
  return parsed as T
}

function integerOrNull(value: unknown): number | null {
  if (value === null) return null
  if (!Number.isInteger(value)) invalidResponse()
  return value as number
}

function uuid(value: unknown): string {
  const parsed = string(value)
  if (!UUID_PATTERN.test(parsed)) invalidResponse()
  return parsed
}

function nullableUuid(value: unknown): string | null {
  if (value === null) return null
  return uuid(value)
}

function nullableCityCode(value: unknown): string | null {
  if (value === null) return null
  const parsed = string(value)
  if (!CITY_CODE_PATTERN.test(parsed)) invalidResponse()
  return parsed
}

function parseContact(value: unknown): UserContact {
  const item = record(value)
  rejectKeys(item, ['value', 'plaintext', 'ciphertext', 'encryptedValue'])
  return {
    type: enumeration(item.type, CONTACT_TYPES),
    maskedValue: string(item.maskedValue),
    visibleToActiveUsers: boolean(item.visibleToActiveUsers),
  }
}

function parseContacts(value: unknown): UserContact[] {
  if (!Array.isArray(value)) invalidResponse()
  return value.map(parseContact)
}

function finiteCoordinate(value: unknown, min: number, max: number): number | null {
  if (value === null) return null
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) invalidResponse()
  return value
}

function offsetDateTime(value: unknown): string {
  const parsed = string(value)
  if (!isOffsetDateTime(parsed)) invalidResponse()
  return parsed
}

function safeHttpUrl(value: unknown): string {
  const parsed = string(value)
  try {
    const url = new URL(parsed)
    if ((url.protocol !== 'https:' && url.protocol !== 'http:') || !url.hostname) invalidResponse()
  } catch (error) {
    if (error instanceof ApiError) throw error
    invalidResponse()
  }
  return parsed
}

/** 校验并投影服务端权威名片样式，避免响应中的私有存储字段进入状态层。 */
export function parseCardStyleResponse(value: unknown): CardStyle {
  const item = record(value)
  rejectKeys(item, ['objectKey', 'bucketName', 'storageKey', 'backgroundUrl', 'accessUrl'])
  const background = enumeration(item.background, CARD_BACKGROUNDS)
  const backgroundAssetId = nullableUuid(item.backgroundAssetId)
  if ((background === 'CUSTOM') !== (backgroundAssetId !== null)) invalidResponse()
  return {
    background,
    backgroundAssetId,
    accent: enumeration(item.accent, CARD_ACCENTS),
    avatarShape: enumeration(item.avatarShape, CARD_AVATAR_SHAPES),
    showAvatar: boolean(item.showAvatar),
    showRealNameBadge: boolean(item.showRealNameBadge),
    showBio: boolean(item.showBio),
    showCity: boolean(item.showCity),
    showGraduationYear: boolean(item.showGraduationYear),
    showClassName: boolean(item.showClassName),
    showCurrentStatus: boolean(item.showCurrentStatus),
  }
}

/** 校验当前用户资料白名单并递归校验名片样式。 */
export function parseMyProfileResponse(value: unknown): MyProfile {
  const item = record(value)
  rejectKeys(item, [
    'email', 'loginEmail', 'password', 'passwordHash', 'accessToken', 'refreshToken', 'objectKey', 'bucketName',
  ])
  return {
    nickname: nullableString(item.nickname),
    realName: string(item.realName),
    className: nullableString(item.className),
    major: nullableString(item.major),
    graduationYear: integerOrNull(item.graduationYear),
    currentCityCode: nullableCityCode(item.currentCityCode),
    currentStatus: item.currentStatus === null
      ? null
      : enumeration(item.currentStatus, CURRENT_STATUSES),
    bio: nullableString(item.bio),
    avatarAssetId: nullableUuid(item.avatarAssetId),
    directoryVisible: boolean(item.directoryVisible),
    showRealName: boolean(item.showRealName),
    showAvatar: boolean(item.showAvatar),
    contacts: parseContacts(item.contacts),
    cardStyle: parseCardStyleResponse(item.cardStyle),
  }
}

/** 校验单成员公开资料，显式拒绝不属于公开 DTO 的隐私开关和登录字段。 */
export function parsePublicUserProfileResponse(value: unknown): PublicUserProfile {
  const item = record(value)
  rejectKeys(item, [
    'email', 'loginEmail', 'password', 'passwordHash', 'directoryVisible', 'showRealName', 'showAvatar',
    'accessToken', 'refreshToken', 'objectKey', 'bucketName',
  ])
  return {
    userId: uuid(item.userId),
    nickname: nullableString(item.nickname),
    realName: nullableString(item.realName),
    className: nullableString(item.className),
    major: nullableString(item.major),
    graduationYear: integerOrNull(item.graduationYear),
    currentCityCode: nullableCityCode(item.currentCityCode),
    currentStatus: item.currentStatus === null
      ? null
      : enumeration(item.currentStatus, CURRENT_STATUSES),
    bio: nullableString(item.bio),
    avatarAssetId: nullableUuid(item.avatarAssetId),
    contacts: parseContacts(item.contacts),
    cardStyle: parseCardStyleResponse(item.cardStyle),
  }
}

/** 校验公开蹭饭资料的字段、枚举与位置精度不变量。 */
export function parsePublicFoodMapProfileResponse(value: unknown): PublicFoodMapProfile {
  const item = record(value)
  rejectKeys(item, [
    'realName', 'contacts', 'email', 'loginEmail', 'password', 'passwordHash', 'objectKey', 'bucketName',
  ])
  const locationPrecision = enumeration(item.locationPrecision, LOCATION_PRECISIONS)
  const districtCode = nullableCityCode(item.districtCode)
  const locationLat = finiteCoordinate(item.locationLat, -90, 90)
  const locationLng = finiteCoordinate(item.locationLng, -180, 180)
  const locationText = nullableString(item.locationText)
  if (locationPrecision === 'CITY' && (
    districtCode !== null || locationLat !== null || locationLng !== null || locationText !== null
  )) invalidResponse()
  if (locationPrecision === 'DISTRICT' && (
    districtCode === null || locationLat !== null || locationLng !== null || locationText === null
  )) invalidResponse()
  if (locationPrecision === 'PRECISE' && (
    districtCode === null || locationLat === null || locationLng === null || locationText === null
  )) invalidResponse()
  if (!Array.isArray(item.foodTags)) invalidResponse()
  const foodTags = item.foodTags.map(tag => enumeration(tag, FOOD_TAGS))
  if (foodTags.length > 5 || new Set(foodTags).size !== foodTags.length) invalidResponse()
  return {
    userId: uuid(item.userId),
    nickname: nullableString(item.nickname),
    avatarAssetId: nullableUuid(item.avatarAssetId),
    cityCode: nullableCityCode(item.cityCode) ?? invalidResponse(),
    districtCode,
    locationPrecision,
    locationLat,
    locationLng,
    locationText,
    availabilityStatus: enumeration(item.availabilityStatus, AVAILABILITY_STATUSES),
    foodTags,
    message: nullableString(item.message),
    updatedAt: offsetDateTime(item.updatedAt),
  }
}

/** 校验短时链接协议和后端不超过五分钟的 TTL 契约。 */
export function parseMediaAccessUrlResponse(value: unknown): MediaAccessUrlResponse {
  const item = record(value)
  rejectKeys(item, ['objectKey', 'bucketName', 'storageKey'])
  if (!Number.isInteger(item.expiresInSeconds)
    || (item.expiresInSeconds as number) < 1
    || (item.expiresInSeconds as number) > 300) invalidResponse()
  return {
    url: safeHttpUrl(item.url),
    expiresInSeconds: item.expiresInSeconds as number,
  }
}
