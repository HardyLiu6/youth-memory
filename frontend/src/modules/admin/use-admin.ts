import { getCurrentScope, onScopeDispose, reactive, ref } from 'vue'
import { adminApi, ApiError } from '@/api'
import type {
  AccountStatus,
  AdminAuditAction,
  AdminAuditLog,
  AdminAuditTargetType,
  AdminFoodMapAction,
  AdminFoodMapProfile,
  AdminInviteCode,
  AdminInviteCodeCreatePayload,
  AdminMediaAsset,
  AdminUser,
  AdminUserAction,
  MediaAssetStatus,
  MediaPurpose,
  ModerationStatus,
  PageData,
} from '@/types'
import type { AdminTabKey } from './config'

const DEFAULT_PAGE_SIZE = 20
const MAX_REASON_LENGTH = 200
const MAX_INVITE_USES = 1000
const MAX_INVITE_NOTE_LENGTH = 128
const ISO_OFFSET_DATE_TIME = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,9}))?)?(Z|([+-])(\d{2})(?::(\d{2})(?::(\d{2}))?)?)$/

type UserFilters = { status: AccountStatus | '' }
type InviteCodeFilters = { disabled: boolean | '' }
type FoodMapFilters = { moderationStatus: ModerationStatus | '' }
type MediaFilters = { status: MediaAssetStatus | ''; purpose: MediaPurpose | '' }
type AuditLogFilters = {
  targetType: AdminAuditTargetType | ''
  targetId: string
  action: AdminAuditAction | ''
}

interface AdminListState<T, F> {
  filters: F
  page: number
  pageSize: number
  items: T[]
  total: number
  loading: boolean
  error: string
  loaded: boolean
}

type AdminTabs = {
  users: AdminListState<AdminUser, UserFilters>
  'invite-codes': AdminListState<AdminInviteCode, InviteCodeFilters>
  'food-map': AdminListState<AdminFoodMapProfile, FoodMapFilters>
  media: AdminListState<AdminMediaAsset, MediaFilters>
  'audit-logs': AdminListState<AdminAuditLog, AuditLogFilters>
}

/** 可在调用 API 前直接展示给用户的后台治理输入错误。 */
export class AdminValidationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'AdminValidationError'
  }
}

function listState<T, F>(filters: F): AdminListState<T, F> {
  return reactive({
    filters,
    page: 1,
    pageSize: DEFAULT_PAGE_SIZE,
    items: [] as T[],
    total: 0,
    loading: false,
    error: '',
    loaded: false,
  }) as AdminListState<T, F>
}

function message(error: unknown, fallback: string) {
  return error instanceof ApiError ? error.message : fallback
}

function normalizeReason(reason: string | undefined, required: boolean): string | undefined {
  const normalized = reason?.trim() || ''
  if (required && !normalized) throw new AdminValidationError('请填写操作原因')
  if (normalized.length > MAX_REASON_LENGTH) {
    throw new AdminValidationError(`操作原因不能超过 ${MAX_REASON_LENGTH} 个字符`)
  }
  return normalized || undefined
}

function isLeapYear(year: number) {
  return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0)
}

function parseOffsetDateTimeMillis(value: string): number | null {
  const match = ISO_OFFSET_DATE_TIME.exec(value)
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const hour = Number(match[4])
  const minute = Number(match[5])
  const second = match[6] ? Number(match[6]) : 0
  const millisecond = match[7] ? Number(match[7].padEnd(3, '0').slice(0, 3)) : 0
  const offsetHour = match[8] === 'Z' ? 0 : Number(match[10])
  const offsetMinute = match[8] === 'Z' || !match[11] ? 0 : Number(match[11])
  const offsetSecond = match[8] === 'Z' || !match[12] ? 0 : Number(match[12])
  const daysPerMonth = [31, isLeapYear(year) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
  const validComponents = month >= 1
    && month <= 12
    && day >= 1
    && day <= daysPerMonth[month - 1]
    && hour >= 0
    && hour <= 23
    && minute >= 0
    && minute <= 59
    && second >= 0
    && second <= 59
    && offsetHour >= 0
    && offsetHour <= 18
    && offsetMinute >= 0
    && offsetMinute <= 59
    && offsetSecond >= 0
    && offsetSecond <= 59
  if (!validComponents) return null

  const absoluteOffsetSeconds = offsetHour * 3600 + offsetMinute * 60 + offsetSecond
  if (absoluteOffsetSeconds > 18 * 3600) return null
  const localDateTime = new Date(0)
  localDateTime.setUTCFullYear(year, month - 1, day)
  localDateTime.setUTCHours(hour, minute, second, millisecond)
  const offsetSign = match[9] === '-' ? -1 : 1
  const epochMillis = localDateTime.getTime() - offsetSign * absoluteOffsetSeconds * 1000
  return Number.isFinite(epochMillis) ? epochMillis : null
}

function normalizeInviteCreatePayload(
  payload: AdminInviteCodeCreatePayload,
  now = Date.now(),
): Required<AdminInviteCodeCreatePayload> {
  const maxUses = payload.maxUses ?? 1
  if (!Number.isInteger(maxUses) || maxUses < 1 || maxUses > MAX_INVITE_USES) {
    throw new AdminValidationError(`最大使用次数必须是 1 到 ${MAX_INVITE_USES} 的整数`)
  }

  const expiresAt = payload.expiresAt ?? null
  if (expiresAt !== null) {
    const expiresAtMillis = parseOffsetDateTimeMillis(expiresAt)
    if (expiresAtMillis === null || expiresAtMillis <= now) {
      throw new AdminValidationError('过期时间必须是有效且晚于当前时间的 ISO 时间')
    }
  }

  const note = payload.note?.trim() || null
  if (note && note.length > MAX_INVITE_NOTE_LENGTH) {
    throw new AdminValidationError(`备注不能超过 ${MAX_INVITE_NOTE_LENGTH} 个字符`)
  }
  return { maxUses, expiresAt, note }
}

/** 后台治理状态：每个标签拥有互不影响的查询、分页和竞态控制。 */
export function useAdmin() {
  const activeTab = ref<AdminTabKey>('users')
  const tabs = reactive<AdminTabs>({
    users: listState<AdminUser, UserFilters>({ status: '' }),
    'invite-codes': listState<AdminInviteCode, InviteCodeFilters>({ disabled: '' }),
    'food-map': listState<AdminFoodMapProfile, FoodMapFilters>({ moderationStatus: '' }),
    media: listState<AdminMediaAsset, MediaFilters>({ status: '', purpose: '' }),
    'audit-logs': listState<AdminAuditLog, AuditLogFilters>({
      targetType: '', targetId: '', action: '',
    }),
  })
  const mutation = reactive({ loading: false, error: '' })
  const lastCreatedInviteCode = ref('')
  const generations: Record<AdminTabKey, number> = {
    users: 0,
    'invite-codes': 0,
    'food-map': 0,
    media: 0,
    'audit-logs': 0,
  }
  const loadingIdentities: Partial<Record<AdminTabKey, object>> = {}
  const loadMoreRequests = new Map<AdminTabKey, Promise<void>>()
  const mutationRequests = new Map<string, Promise<boolean>>()
  let mutationCount = 0
  let lifecycleGeneration = 0
  let disposed = false

  function startLoading(key: AdminTabKey, identity: object) {
    loadingIdentities[key] = identity
    tabs[key].loading = true
  }

  function finishLoading(key: AdminTabKey, identity: object) {
    if (loadingIdentities[key] !== identity) return
    delete loadingIdentities[key]
    tabs[key].loading = false
  }

  async function requestPage<T, F>(
    key: AdminTabKey,
    state: AdminListState<T, F>,
    fetchPage: (page: number) => Promise<PageData<T>>,
    append: boolean,
  ): Promise<void> {
    const generation = append ? generations[key] : ++generations[key]
    if (!append) loadMoreRequests.delete(key)
    const requestPageNumber = append ? state.page + 1 : 1
    const identity = {}
    startLoading(key, identity)
    state.error = ''
    try {
      const result = await fetchPage(requestPageNumber)
      if (disposed || generation !== generations[key]) return
      state.items = append ? [...state.items, ...result.items] : result.items
      state.page = result.page
      state.total = result.total
      state.loaded = true
    } catch (error) {
      if (disposed || generation !== generations[key]) return
      state.error = message(error, append ? '加载更多失败，请稍后重试' : '加载失败，请稍后重试')
      state.loaded = true
    } finally {
      finishLoading(key, identity)
    }
  }

  function loadUsers(append = false) {
    const state = tabs.users
    return requestPage('users', state, (page) => adminApi.listUsers({
      status: state.filters.status || undefined,
      page,
      pageSize: state.pageSize,
    }), append)
  }

  function loadInviteCodes(append = false) {
    const state = tabs['invite-codes']
    return requestPage('invite-codes', state, (page) => adminApi.listInviteCodes({
      disabled: typeof state.filters.disabled === 'boolean' ? state.filters.disabled : undefined,
      page,
      pageSize: state.pageSize,
    }), append)
  }

  function loadFoodMapProfiles(append = false) {
    const state = tabs['food-map']
    return requestPage('food-map', state, (page) => adminApi.listFoodMapProfiles({
      moderationStatus: state.filters.moderationStatus || undefined,
      page,
      pageSize: state.pageSize,
    }), append)
  }

  function loadMediaAssets(append = false) {
    const state = tabs.media
    return requestPage('media', state, (page) => adminApi.listMediaAssets({
      status: state.filters.status || undefined,
      purpose: state.filters.purpose || undefined,
      page,
      pageSize: state.pageSize,
    }), append)
  }

  function loadAuditLogs(append = false) {
    const state = tabs['audit-logs']
    return requestPage('audit-logs', state, (page) => adminApi.listAuditLogs({
      targetType: state.filters.targetType || undefined,
      targetId: state.filters.targetId.trim() || undefined,
      action: state.filters.action || undefined,
      page,
      pageSize: state.pageSize,
    }), append)
  }

  function appendPage(key: AdminTabKey): Promise<void> {
    switch (key) {
      case 'users': return loadUsers(true)
      case 'invite-codes': return loadInviteCodes(true)
      case 'food-map': return loadFoodMapProfiles(true)
      case 'media': return loadMediaAssets(true)
      case 'audit-logs': return loadAuditLogs(true)
    }
  }

  function loadMore(key: AdminTabKey): Promise<void> {
    const state = tabs[key]
    if (state.items.length >= state.total) return Promise.resolve()
    const existing = loadMoreRequests.get(key)
    if (existing) return existing
    if (state.loading) return Promise.resolve()
    const operation = appendPage(key).finally(() => {
      if (loadMoreRequests.get(key) === operation) loadMoreRequests.delete(key)
    })
    loadMoreRequests.set(key, operation)
    return operation
  }

  function loadTab(key: AdminTabKey = activeTab.value) {
    switch (key) {
      case 'users': return loadUsers()
      case 'invite-codes': return loadInviteCodes()
      case 'food-map': return loadFoodMapProfiles()
      case 'media': return loadMediaAssets()
      case 'audit-logs': return loadAuditLogs()
    }
  }

  function runMutation(key: string, operation: () => Promise<unknown>, refresh: () => Promise<void>) {
    const duplicate = mutationRequests.get(key)
    if (duplicate) return duplicate
    const expectedLifecycle = lifecycleGeneration
    mutation.error = ''
    mutationCount += 1
    mutation.loading = true
    let request: Promise<boolean>
    request = operation()
      .then(async () => {
        if (disposed || expectedLifecycle !== lifecycleGeneration) return false
        await refresh()
        return true
      })
      .catch((error) => {
        if (!disposed && expectedLifecycle === lifecycleGeneration) {
          mutation.error = message(error, '操作失败，请稍后重试')
        }
        return false
      })
      .finally(() => {
        if (mutationRequests.get(key) === request) mutationRequests.delete(key)
        if (!disposed && expectedLifecycle === lifecycleGeneration) {
          mutationCount = Math.max(0, mutationCount - 1)
          mutation.loading = mutationCount > 0
        }
      })
    mutationRequests.set(key, request)
    return request
  }

  function mutationReason(reason: string | undefined, required: boolean) {
    mutation.error = ''
    try {
      return normalizeReason(reason, required)
    } catch (error) {
      mutation.error = error instanceof AdminValidationError ? error.message : '操作参数不符合要求'
      throw error
    }
  }

  async function reviewUser(userId: string, action: AdminUserAction, reason?: string) {
    const normalizedReason = mutationReason(reason, action === 'REJECT')
    return runMutation(
      `user:${userId}:${action}`,
      () => adminApi.patchUser(userId, {
        action,
        ...(normalizedReason ? { reason: normalizedReason } : {}),
      }),
      loadUsers,
    )
  }

  async function disableInviteCode(inviteId: string, reason?: string) {
    const normalizedReason = mutationReason(reason, false)
    return runMutation(
      `invite:${inviteId}:DISABLE`,
      () => adminApi.disableInviteCode(inviteId, {
        action: 'DISABLE',
        ...(normalizedReason ? { reason: normalizedReason } : {}),
      }),
      loadInviteCodes,
    )
  }

  async function governFoodMapProfile(profileId: string, action: AdminFoodMapAction, reason?: string) {
    const normalizedReason = mutationReason(reason, false)
    return runMutation(
      `food-map:${profileId}:${action}`,
      () => adminApi.patchFoodMapProfile(profileId, {
        action,
        ...(normalizedReason ? { reason: normalizedReason } : {}),
      }),
      loadFoodMapProfiles,
    )
  }

  async function deleteMediaAsset(assetId: string, reason?: string) {
    const normalizedReason = mutationReason(reason, false)
    return runMutation(
      `media:${assetId}:DELETE`,
      () => adminApi.patchMediaAsset(assetId, {
        action: 'DELETE',
        ...(normalizedReason ? { reason: normalizedReason } : {}),
      }),
      loadMediaAssets,
    )
  }

  async function createInviteCode(payload: AdminInviteCodeCreatePayload) {
    const duplicate = mutationRequests.get('invite:create')
    if (duplicate) return duplicate
    clearLastCreatedInviteCode()
    mutation.error = ''
    let normalizedPayload: Required<AdminInviteCodeCreatePayload>
    try {
      normalizedPayload = normalizeInviteCreatePayload(payload)
    } catch (error) {
      mutation.error = error instanceof AdminValidationError ? error.message : '邀请码参数不符合要求'
      throw error
    }
    const expectedLifecycle = lifecycleGeneration
    mutationCount += 1
    mutation.loading = true
    let request: Promise<boolean>
    request = adminApi.createInviteCode(normalizedPayload)
      .then(async (created) => {
        if (disposed || expectedLifecycle !== lifecycleGeneration) return false
        lastCreatedInviteCode.value = created.plaintext
        await loadInviteCodes()
        return true
      })
      .catch((error) => {
        if (!disposed && expectedLifecycle === lifecycleGeneration) {
          mutation.error = message(error, '邀请码创建失败，请稍后重试')
        }
        return false
      })
      .finally(() => {
        if (mutationRequests.get('invite:create') === request) mutationRequests.delete('invite:create')
        if (!disposed && expectedLifecycle === lifecycleGeneration) {
          mutationCount = Math.max(0, mutationCount - 1)
          mutation.loading = mutationCount > 0
        }
      })
    mutationRequests.set('invite:create', request)
    return request
  }

  function clearLastCreatedInviteCode() {
    lastCreatedInviteCode.value = ''
  }

  function cleanup() {
    if (disposed) return
    disposed = true
    lifecycleGeneration += 1
    ;(Object.keys(generations) as AdminTabKey[]).forEach((key) => {
      generations[key] += 1
      tabs[key].loading = false
    })
    loadMoreRequests.clear()
    mutationRequests.clear()
    mutationCount = 0
    mutation.loading = false
    mutation.error = ''
    clearLastCreatedInviteCode()
  }

  if (getCurrentScope()) onScopeDispose(cleanup)

  return {
    activeTab,
    tabs,
    mutation,
    lastCreatedInviteCode,
    loadTab,
    loadUsers,
    loadInviteCodes,
    loadFoodMapProfiles,
    loadMediaAssets,
    loadAuditLogs,
    loadMore,
    reviewUser,
    disableInviteCode,
    governFoodMapProfile,
    deleteMediaAsset,
    createInviteCode,
    clearLastCreatedInviteCode,
    cleanup,
  }
}
