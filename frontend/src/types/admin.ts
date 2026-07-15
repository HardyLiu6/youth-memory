import type { AccountStatus, Role } from './auth'
import type { AvailabilityStatus, ModerationStatus } from './food-map'
import type { MediaPurpose } from './media'
import type { PageParams } from './api'

export type AdminUserAction = 'APPROVE' | 'REJECT' | 'DISABLE' | 'ENABLE'
export type AdminFoodMapAction = 'HIDE' | 'RESTORE'
export type AdminMediaAction = 'DELETE'
export type AdminInviteCodeAction = 'DISABLE'

export interface AdminUser {
  userId: string
  realName: string
  nickname: string | null
  emailMasked: string
  role: Role
  accountStatus: AccountStatus
  graduationYear: number | null
  className: string | null
  major: string | null
  rejectionReason: string | null
  createdAt: string
  updatedAt: string
}

export interface AdminUserQuery extends PageParams {
  status?: AccountStatus | ''
}

export interface AdminUserActionPayload {
  action: AdminUserAction
  reason?: string | null
}

export interface AdminInviteCode {
  id: string
  maxUses: number
  usedCount: number
  expiresAt: string | null
  disabled: boolean
  disabledAt: string | null
  note: string | null
  createdAt: string
}

export interface AdminInviteCodeQuery extends PageParams {
  disabled?: boolean
}

export interface AdminInviteCodeCreatePayload {
  maxUses?: number | null
  /** Java OffsetDateTime 文本；前端契约仅接受 0001 到 9999 的四位年份。 */
  expiresAt?: string | null
  note?: string | null
}

export interface AdminInviteCodeCreateResult {
  id: string
  plaintext: string
  maxUses: number
  expiresAt: string | null
  createdAt: string
}

export interface AdminInviteCodeDisablePayload {
  action: AdminInviteCodeAction
  reason?: string | null
}

export interface AdminFoodMapProfile {
  profileId: string
  userId: string
  nickname: string | null
  cityCode: string
  cityName: string
  availabilityStatus: AvailabilityStatus
  message: string | null
  visible: boolean
  moderationStatus: ModerationStatus
  hiddenAt: string | null
  updatedAt: string
}

export interface AdminFoodMapQuery extends PageParams {
  moderationStatus?: ModerationStatus | ''
}

export interface AdminFoodMapActionPayload {
  action: AdminFoodMapAction
  reason?: string | null
}

export type MediaAssetStatus = 'TEMPORARY' | 'ACTIVE' | 'PENDING_DELETE' | 'DELETED'

export interface AdminMediaAsset {
  id: string
  ownerId: string
  purpose: MediaPurpose
  status: MediaAssetStatus
  contentType: string
  sizeBytes: number | null
  width: number | null
  height: number | null
  createdAt: string
  updatedAt: string
}

export interface AdminMediaQuery extends PageParams {
  status?: MediaAssetStatus | ''
  purpose?: MediaPurpose | ''
}

export interface AdminMediaActionPayload {
  action: AdminMediaAction
  reason?: string | null
}

export type AdminAuditTargetType = 'USER' | 'FOOD_MAP_PROFILE' | 'INVITE_CODE' | 'MEDIA_ASSET'
export type AdminAuditAction =
  | AdminUserAction
  | AdminFoodMapAction
  | 'INVITE_CREATE'
  | 'INVITE_DISABLE'
  | 'DELETE_REQUEST'
  | 'MEDIA_DELETE'

export interface AdminAuditLog {
  id: string
  actorId: string
  actorIp: string | null
  targetType: AdminAuditTargetType
  targetId: string
  action: AdminAuditAction
  reasonSummary: string | null
  createdAt: string
}

export interface AdminAuditLogQuery extends PageParams {
  targetType?: AdminAuditTargetType | ''
  targetId?: string
  action?: AdminAuditAction | ''
}
