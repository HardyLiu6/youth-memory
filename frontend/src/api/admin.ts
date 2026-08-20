import { ApiError, http } from './request'
import { isOffsetDateTime } from '@/utils/offset-date-time'
import type {
  AccountStatus,
  AdminAuditAction,
  AdminAuditLog,
  AdminAuditLogQuery,
  AdminAuditTargetType,
  AdminFoodMapActionPayload,
  AdminFoodMapProfile,
  AdminFoodMapQuery,
  AdminInviteCode,
  AdminInviteCodeCreatePayload,
  AdminInviteCodeCreateResult,
  AdminInviteCodeDisablePayload,
  AdminInviteCodeQuery,
  AdminMediaActionPayload,
  AdminMediaAsset,
  AdminMediaQuery,
  AdminUser,
  AdminUserActionPayload,
  AdminUserQuery,
  AvailabilityStatus,
  MediaAssetStatus,
  MediaPurpose,
  ModerationStatus,
  PageData,
  Role,
} from '@/types'

const RESPONSE_ERROR = '响应异常，请稍后重试'
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const ACCOUNT_STATUSES: readonly AccountStatus[] = ['PENDING', 'ACTIVE', 'REJECTED', 'DISABLED', 'DELETED']
const ROLES: readonly Role[] = ['USER', 'ADMIN']
const AVAILABILITY_STATUSES: readonly AvailabilityStatus[] = [
  'OPEN_TO_MEET', 'LIMITED_AVAILABILITY', 'PASSING_BY',
]
const MODERATION_STATUSES: readonly ModerationStatus[] = ['NORMAL', 'HIDDEN']
const MEDIA_STATUSES: readonly MediaAssetStatus[] = ['TEMPORARY', 'ACTIVE', 'PENDING_DELETE', 'DELETED']
const MEDIA_PURPOSES: readonly MediaPurpose[] = ['AVATAR', 'SITE_IMAGE', 'PROFILE_CARD_BACKGROUND']
const AUDIT_TARGET_TYPES: readonly AdminAuditTargetType[] = [
  'USER', 'FOOD_MAP_PROFILE', 'INVITE_CODE', 'MEDIA_ASSET',
]
const AUDIT_ACTIONS: readonly AdminAuditAction[] = [
  'APPROVE', 'REJECT', 'DISABLE', 'ENABLE', 'HIDE', 'RESTORE',
  'INVITE_CREATE', 'INVITE_DISABLE', 'DELETE_REQUEST', 'MEDIA_DELETE',
]

type UnknownRecord = Record<string, unknown>

function invalidResponse(): never {
  throw new ApiError(50000, RESPONSE_ERROR, 200)
}

function record(value: unknown): UnknownRecord {
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalidResponse()
  return value as UnknownRecord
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

function offsetDateTime(value: unknown): string {
  const parsed = string(value)
  if (!isOffsetDateTime(parsed)) invalidResponse()
  return parsed
}

function nullableOffsetDateTime(value: unknown): string | null {
  if (value === null) return null
  return offsetDateTime(value)
}

function uuid(value: unknown): string {
  const parsed = string(value)
  if (!UUID_PATTERN.test(parsed)) invalidResponse()
  return parsed
}

function integer(value: unknown, min = 0): number {
  if (!Number.isInteger(value) || (value as number) < min) invalidResponse()
  return value as number
}

function nullableInteger(value: unknown): number | null {
  if (value === null) return null
  return integer(value)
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

function parsePage<T>(value: unknown, parseItem: (item: unknown) => T): PageData<T> {
  const candidate = record(value)
  if (!Array.isArray(candidate.items)) invalidResponse()
  const page = integer(candidate.page, 1)
  const pageSize = integer(candidate.pageSize, 1)
  if (pageSize > 50) invalidResponse()
  return {
    items: candidate.items.map(parseItem),
    page,
    pageSize,
    total: integer(candidate.total),
  }
}

function parseAdminUser(value: unknown): AdminUser {
  const item = record(value)
  return {
    userId: uuid(item.userId),
    realName: string(item.realName),
    nickname: nullableString(item.nickname),
    emailMasked: string(item.emailMasked),
    role: enumeration(item.role, ROLES),
    accountStatus: enumeration(item.accountStatus, ACCOUNT_STATUSES),
    graduationYear: nullableInteger(item.graduationYear),
    className: nullableString(item.className),
    major: nullableString(item.major),
    rejectionReason: nullableString(item.rejectionReason),
    createdAt: offsetDateTime(item.createdAt),
    updatedAt: offsetDateTime(item.updatedAt),
  }
}

function parseInviteCode(value: unknown): AdminInviteCode {
  const item = record(value)
  return {
    id: uuid(item.id),
    maxUses: integer(item.maxUses, 1),
    usedCount: integer(item.usedCount),
    expiresAt: nullableOffsetDateTime(item.expiresAt),
    disabled: boolean(item.disabled),
    disabledAt: nullableOffsetDateTime(item.disabledAt),
    note: nullableString(item.note),
    createdAt: offsetDateTime(item.createdAt),
  }
}

function parseInviteCodeCreateResult(value: unknown): AdminInviteCodeCreateResult {
  const item = record(value)
  return {
    id: uuid(item.id),
    plaintext: string(item.plaintext),
    maxUses: integer(item.maxUses, 1),
    expiresAt: nullableOffsetDateTime(item.expiresAt),
    createdAt: offsetDateTime(item.createdAt),
  }
}

function parseFoodMapProfile(value: unknown): AdminFoodMapProfile {
  const item = record(value)
  return {
    profileId: uuid(item.profileId),
    userId: uuid(item.userId),
    nickname: nullableString(item.nickname),
    cityCode: string(item.cityCode),
    cityName: string(item.cityName),
    availabilityStatus: enumeration(item.availabilityStatus, AVAILABILITY_STATUSES),
    message: nullableString(item.message),
    visible: boolean(item.visible),
    moderationStatus: enumeration(item.moderationStatus, MODERATION_STATUSES),
    hiddenAt: nullableOffsetDateTime(item.hiddenAt),
    updatedAt: offsetDateTime(item.updatedAt),
  }
}

function parseMediaAsset(value: unknown): AdminMediaAsset {
  const item = record(value)
  return {
    id: uuid(item.id),
    ownerId: uuid(item.ownerId),
    purpose: enumeration(item.purpose, MEDIA_PURPOSES),
    status: enumeration(item.status, MEDIA_STATUSES),
    contentType: string(item.contentType),
    sizeBytes: nullableInteger(item.sizeBytes),
    width: nullableInteger(item.width),
    height: nullableInteger(item.height),
    createdAt: offsetDateTime(item.createdAt),
    updatedAt: offsetDateTime(item.updatedAt),
  }
}

function parseAuditLog(value: unknown): AdminAuditLog {
  const item = record(value)
  return {
    id: uuid(item.id),
    actorId: uuid(item.actorId),
    actorIp: nullableString(item.actorIp),
    targetType: enumeration(item.targetType, AUDIT_TARGET_TYPES),
    targetId: uuid(item.targetId),
    action: enumeration(item.action, AUDIT_ACTIONS),
    reasonSummary: nullableString(item.reasonSummary),
    createdAt: offsetDateTime(item.createdAt),
  }
}

function pageParams(params: { page?: number; pageSize?: number }) {
  const page = Number.isInteger(params.page) && (params.page as number) >= 1 ? params.page as number : 1
  const requestedSize = Number.isInteger(params.pageSize) ? params.pageSize as number : 20
  const pageSize = requestedSize < 1 ? 20 : Math.min(requestedSize, 50)
  return { page, pageSize }
}

function optionalText(value: string | undefined) {
  const normalized = value?.trim()
  return normalized || undefined
}

function actionPayload<T extends { action: string; reason?: string | null }>(payload: T) {
  const reason = payload.reason?.trim()
  return reason ? { action: payload.action, reason } : { action: payload.action }
}

export const adminApi = {
  async listUsers(params: AdminUserQuery) {
    const result = await http.get<unknown>('/admin/users', {
      ...(optionalText(params.status) ? { status: optionalText(params.status) } : {}),
      ...pageParams(params),
    })
    return parsePage(result, parseAdminUser)
  },
  async getUser(userId: string) {
    return parseAdminUser(await http.get<unknown>(`/admin/users/${encodeURIComponent(userId)}`))
  },
  patchUser(userId: string, payload: AdminUserActionPayload) {
    return http.patch<void>(`/admin/users/${encodeURIComponent(userId)}`, actionPayload(payload))
  },
  async listInviteCodes(params: AdminInviteCodeQuery) {
    const result = await http.get<unknown>('/admin/invite-codes', {
      ...(typeof params.disabled === 'boolean' ? { disabled: params.disabled } : {}),
      ...pageParams(params),
    })
    return parsePage(result, parseInviteCode)
  },
  async createInviteCode(payload: AdminInviteCodeCreatePayload) {
    return parseInviteCodeCreateResult(await http.post<unknown>('/admin/invite-codes', payload))
  },
  disableInviteCode(inviteId: string, payload: AdminInviteCodeDisablePayload) {
    return http.patch<void>(`/admin/invite-codes/${encodeURIComponent(inviteId)}`, actionPayload(payload))
  },
  async listFoodMapProfiles(params: AdminFoodMapQuery) {
    const result = await http.get<unknown>('/admin/food-map-profiles', {
      ...(optionalText(params.moderationStatus) ? {
        moderationStatus: optionalText(params.moderationStatus),
      } : {}),
      ...pageParams(params),
    })
    return parsePage(result, parseFoodMapProfile)
  },
  patchFoodMapProfile(profileId: string, payload: AdminFoodMapActionPayload) {
    return http.patch<void>(`/admin/food-map-profiles/${encodeURIComponent(profileId)}`, actionPayload(payload))
  },
  async listMediaAssets(params: AdminMediaQuery) {
    const result = await http.get<unknown>('/admin/media-assets', {
      ...(optionalText(params.status) ? { status: optionalText(params.status) } : {}),
      ...(optionalText(params.purpose) ? { purpose: optionalText(params.purpose) } : {}),
      ...pageParams(params),
    })
    return parsePage(result, parseMediaAsset)
  },
  patchMediaAsset(assetId: string, payload: AdminMediaActionPayload) {
    return http.patch<void>(`/admin/media-assets/${encodeURIComponent(assetId)}`, actionPayload(payload))
  },
  async listAuditLogs(params: AdminAuditLogQuery) {
    const result = await http.get<unknown>('/admin/audit-logs', {
      ...(optionalText(params.targetType) ? { targetType: optionalText(params.targetType) } : {}),
      ...(optionalText(params.targetId) ? { targetId: optionalText(params.targetId) } : {}),
      ...(optionalText(params.action) ? { action: optionalText(params.action) } : {}),
      ...pageParams(params),
    })
    return parsePage(result, parseAuditLog)
  },
}
