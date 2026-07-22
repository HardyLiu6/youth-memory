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
import { parseOffsetDateTimeMillis } from '@/utils/offset-date-time'

const DEFAULT_PAGE_SIZE = 20
const MAX_REASON_LENGTH = 200
const MAX_INVITE_USES = 1000
const MAX_INVITE_NOTE_LENGTH = 128
const REASON_REQUIRED_ACTIONS = new Set(['REJECT', 'DISABLE', 'HIDE', 'DELETE'])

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
  hasMore: boolean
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
    hasMore: false,
  }) as AdminListState<T, F>
}

function message(error: unknown, fallback: string) {
  return error instanceof ApiError ? error.message : fallback
}

function mergeById<T>(existing: T[], incoming: T[], idOf: (item: T) => string): T[] {
  const merged = [...existing]
  const indexes = new Map(merged.map((item, index) => [idOf(item), index]))
  incoming.forEach((item) => {
    const id = idOf(item)
    const index = indexes.get(id)
    if (index === undefined) {
      indexes.set(id, merged.length)
      merged.push(item)
    } else {
      merged[index] = item
    }
  })
  return merged
}

function normalizeReason(reason: string | undefined, required: boolean): string | undefined {
  const normalized = reason?.trim() || ''
  if (required && !normalized) throw new AdminValidationError('请填写操作原因')
  if (normalized.length > MAX_REASON_LENGTH) {
    throw new AdminValidationError(`操作原因不能超过 ${MAX_REASON_LENGTH} 个字符`)
  }
  return normalized || undefined
}

function isReasonRequired(action: string): boolean {
  return REASON_REQUIRED_ACTIONS.has(action)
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
      throw new AdminValidationError('过期时间必须是 0001 到 9999 四位年份、有效且晚于当前时间的 ISO 时间')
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
  const accessDenied = ref(false)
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
  const appliedQueryKeys: Partial<Record<AdminTabKey, string>> = {}
  const loadMoreRequests = new Map<AdminTabKey, Promise<void>>()
  const mutationRequests = new Map<string, Promise<boolean>>()
  let mutationCount = 0
  let mutationSequence = 0
  let latestMutationOwner = 0
  let lifecycleGeneration = 0
  let disposed = false

  function isAccessDeniedError(error: unknown): boolean {
    return error instanceof ApiError && error.statusCode === 403
  }

  function denyAccess() {
    if (disposed || accessDenied.value) return
    accessDenied.value = true
    lifecycleGeneration += 1
    ;(Object.keys(generations) as AdminTabKey[]).forEach((key) => {
      generations[key] += 1
      const state = tabs[key]
      state.items = []
      state.page = 1
      state.total = 0
      state.loading = false
      state.error = ''
      state.loaded = false
      state.hasMore = false
      delete loadingIdentities[key]
      delete appliedQueryKeys[key]
    })
    loadMoreRequests.clear()
    mutationRequests.clear()
    mutationCount = 0
    mutation.loading = false
    mutation.error = ''
    clearLastCreatedInviteCode()
  }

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
    queryKey: string,
    idOf: (item: T) => string,
  ): Promise<void> {
    if (disposed || accessDenied.value) return
    const generation = append ? generations[key] : ++generations[key]
    const queryChanged = appliedQueryKeys[key] !== queryKey
    if (!append) {
      loadMoreRequests.delete(key)
      if (queryChanged) {
        state.items = []
        state.total = 0
        state.page = 1
        state.loaded = false
        state.hasMore = false
      }
    }
    const requestPageNumber = append ? state.page + 1 : 1
    const identity = {}
    startLoading(key, identity)
    state.error = ''
    try {
      const result = await fetchPage(requestPageNumber)
      if (disposed || generation !== generations[key]) return
      state.items = mergeById(append ? state.items : [], result.items, idOf)
      state.page = result.page
      state.total = result.total
      state.loaded = true
      state.hasMore = result.items.length > 0 && result.page * result.pageSize < result.total
      appliedQueryKeys[key] = queryKey
    } catch (error) {
      if (isAccessDeniedError(error)) {
        denyAccess()
        return
      }
      if (disposed || generation !== generations[key]) return
      state.error = message(error, append ? '加载更多失败，请稍后重试' : '加载失败，请稍后重试')
      if (!queryChanged) state.loaded = true
    } finally {
      finishLoading(key, identity)
    }
  }

  function loadUsers(append = false) {
    const state = tabs.users
    const queryKey = JSON.stringify({ status: state.filters.status || null, pageSize: state.pageSize })
    return requestPage('users', state, (page) => adminApi.listUsers({
      status: state.filters.status || undefined,
      page,
      pageSize: state.pageSize,
    }), append, queryKey, (item) => item.userId)
  }

  function loadInviteCodes(append = false) {
    const state = tabs['invite-codes']
    const queryKey = JSON.stringify({
      disabled: typeof state.filters.disabled === 'boolean' ? state.filters.disabled : null,
      pageSize: state.pageSize,
    })
    return requestPage('invite-codes', state, (page) => adminApi.listInviteCodes({
      disabled: typeof state.filters.disabled === 'boolean' ? state.filters.disabled : undefined,
      page,
      pageSize: state.pageSize,
    }), append, queryKey, (item) => item.id)
  }

  function loadFoodMapProfiles(append = false) {
    const state = tabs['food-map']
    const queryKey = JSON.stringify({
      moderationStatus: state.filters.moderationStatus || null,
      pageSize: state.pageSize,
    })
    return requestPage('food-map', state, (page) => adminApi.listFoodMapProfiles({
      moderationStatus: state.filters.moderationStatus || undefined,
      page,
      pageSize: state.pageSize,
    }), append, queryKey, (item) => item.profileId)
  }

  function loadMediaAssets(append = false) {
    const state = tabs.media
    const queryKey = JSON.stringify({
      status: state.filters.status || null,
      purpose: state.filters.purpose || null,
      pageSize: state.pageSize,
    })
    return requestPage('media', state, (page) => adminApi.listMediaAssets({
      status: state.filters.status || undefined,
      purpose: state.filters.purpose || undefined,
      page,
      pageSize: state.pageSize,
    }), append, queryKey, (item) => item.id)
  }

  function loadAuditLogs(append = false) {
    const state = tabs['audit-logs']
    const queryKey = JSON.stringify({
      targetType: state.filters.targetType || null,
      targetId: state.filters.targetId.trim() || null,
      action: state.filters.action || null,
      pageSize: state.pageSize,
    })
    return requestPage('audit-logs', state, (page) => adminApi.listAuditLogs({
      targetType: state.filters.targetType || undefined,
      targetId: state.filters.targetId.trim() || undefined,
      action: state.filters.action || undefined,
      page,
      pageSize: state.pageSize,
    }), append, queryKey, (item) => item.id)
  }

  function currentQueryKey(key: AdminTabKey): string {
    switch (key) {
      case 'users': return JSON.stringify({
        status: tabs.users.filters.status || null, pageSize: tabs.users.pageSize,
      })
      case 'invite-codes': return JSON.stringify({
        disabled: typeof tabs['invite-codes'].filters.disabled === 'boolean'
          ? tabs['invite-codes'].filters.disabled
          : null,
        pageSize: tabs['invite-codes'].pageSize,
      })
      case 'food-map': return JSON.stringify({
        moderationStatus: tabs['food-map'].filters.moderationStatus || null,
        pageSize: tabs['food-map'].pageSize,
      })
      case 'media': return JSON.stringify({
        status: tabs.media.filters.status || null,
        purpose: tabs.media.filters.purpose || null,
        pageSize: tabs.media.pageSize,
      })
      case 'audit-logs': return JSON.stringify({
        targetType: tabs['audit-logs'].filters.targetType || null,
        targetId: tabs['audit-logs'].filters.targetId.trim() || null,
        action: tabs['audit-logs'].filters.action || null,
        pageSize: tabs['audit-logs'].pageSize,
      })
    }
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
    if (disposed || accessDenied.value) return Promise.resolve()
    const state = tabs[key]
    if (appliedQueryKeys[key] !== currentQueryKey(key)) return Promise.resolve()
    if (!state.hasMore) return Promise.resolve()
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

  function claimMutationOwner() {
    const owner = ++mutationSequence
    latestMutationOwner = owner
    mutation.error = ''
    return owner
  }

  function ownValidationError(error: unknown, fallback: string) {
    claimMutationOwner()
    mutation.error = error instanceof AdminValidationError ? error.message : fallback
  }

  function runMutation(
    key: string,
    prepare: () => () => Promise<unknown>,
    refresh: () => Promise<void>,
  ) {
    if (disposed || accessDenied.value) return Promise.resolve(false)
    const duplicate = mutationRequests.get(key)
    if (duplicate) return duplicate
    let operation: () => Promise<unknown>
    try {
      operation = prepare()
    } catch (error) {
      ownValidationError(error, '操作参数不符合要求')
      return Promise.reject(error)
    }
    const expectedLifecycle = lifecycleGeneration
    const owner = claimMutationOwner()
    mutationCount += 1
    mutation.loading = true
    let request: Promise<boolean>
    request = operation()
      .then(async () => {
        if (disposed || expectedLifecycle !== lifecycleGeneration) return false
        await refresh()
        if (accessDenied.value) return false
        return true
      })
      .catch((error) => {
        if (isAccessDeniedError(error)) {
          denyAccess()
          return false
        }
        if (!disposed && expectedLifecycle === lifecycleGeneration && owner === latestMutationOwner) {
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

  async function reviewUser(userId: string, action: AdminUserAction, reason?: string) {
    return runMutation(
      `user:${userId}:${action}`,
      () => {
        const normalizedReason = normalizeReason(reason, isReasonRequired(action))
        return () => adminApi.patchUser(userId, {
          action,
          ...(normalizedReason ? { reason: normalizedReason } : {}),
        })
      },
      loadUsers,
    )
  }

  async function disableInviteCode(inviteId: string, reason?: string) {
    return runMutation(
      `invite:${inviteId}:DISABLE`,
      () => {
        const normalizedReason = normalizeReason(reason, isReasonRequired('DISABLE'))
        return () => adminApi.disableInviteCode(inviteId, {
          action: 'DISABLE',
          ...(normalizedReason ? { reason: normalizedReason } : {}),
        })
      },
      loadInviteCodes,
    )
  }

  async function governFoodMapProfile(profileId: string, action: AdminFoodMapAction, reason?: string) {
    return runMutation(
      `food-map:${profileId}:${action}`,
      () => {
        const normalizedReason = normalizeReason(reason, isReasonRequired(action))
        return () => adminApi.patchFoodMapProfile(profileId, {
          action,
          ...(normalizedReason ? { reason: normalizedReason } : {}),
        })
      },
      loadFoodMapProfiles,
    )
  }

  async function deleteMediaAsset(assetId: string, reason?: string) {
    return runMutation(
      `media:${assetId}:DELETE`,
      () => {
        const normalizedReason = normalizeReason(reason, isReasonRequired('DELETE'))
        return () => adminApi.patchMediaAsset(assetId, {
          action: 'DELETE',
          ...(normalizedReason ? { reason: normalizedReason } : {}),
        })
      },
      loadMediaAssets,
    )
  }

  async function createInviteCode(payload: AdminInviteCodeCreatePayload) {
    if (disposed || accessDenied.value) return false
    const duplicate = mutationRequests.get('invite:create')
    if (duplicate) return duplicate
    clearLastCreatedInviteCode()
    let normalizedPayload: Required<AdminInviteCodeCreatePayload>
    try {
      normalizedPayload = normalizeInviteCreatePayload(payload)
    } catch (error) {
      ownValidationError(error, '邀请码参数不符合要求')
      throw error
    }
    const expectedLifecycle = lifecycleGeneration
    const owner = claimMutationOwner()
    mutationCount += 1
    mutation.loading = true
    let request: Promise<boolean>
    request = adminApi.createInviteCode(normalizedPayload)
      .then((created) => {
        if (disposed || expectedLifecycle !== lifecycleGeneration) return false
        const plaintext = created.plaintext
        lastCreatedInviteCode.value = plaintext
        return loadInviteCodes().then(() => !accessDenied.value)
      })
      .catch((error) => {
        if (isAccessDeniedError(error)) {
          denyAccess()
          return false
        }
        if (!disposed && expectedLifecycle === lifecycleGeneration && owner === latestMutationOwner) {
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
    ;(Object.keys(appliedQueryKeys) as AdminTabKey[]).forEach((key) => delete appliedQueryKeys[key])
    mutationRequests.clear()
    mutationCount = 0
    mutation.loading = false
    mutation.error = ''
    clearLastCreatedInviteCode()
  }

  if (getCurrentScope()) onScopeDispose(cleanup)

  return {
    activeTab,
    accessDenied,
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
