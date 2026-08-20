import { computed, onMounted, onUnmounted, reactive, ref, watch } from 'vue'
import type {
  AccountStatus,
  AdminFoodMapAction,
  AdminInviteCodeCreatePayload,
  AdminUserAction,
  MediaAssetStatus,
  MediaPurpose,
} from '@/types'
import type { AdminTabKey } from '@/modules/admin/config'
import type { useAdmin } from '@/modules/admin/use-admin'

type AdminState = ReturnType<typeof useAdmin>
export type GovernanceKind = 'user' | 'invite' | 'food-map' | 'media'
export type GovernanceAction = AdminUserAction | AdminFoodMapAction | 'DELETE'
type AuthorizationState = 'checking' | 'allowed' | 'forbidden'

interface AdminPageActionsDependencies {
  admin: AdminState
  isAdmin: () => boolean
  initializePageAccess: (loader: () => void | Promise<void>) => Promise<boolean>
  showToast: (options: { title: string; icon: 'none' | 'success' }) => void
  copyText: (text: string) => Promise<void>
}

const DIALOG_COPY: Record<GovernanceAction, { title: string; content: string }> = {
  APPROVE: { title: '确认通过审核', content: '通过后，该账号将获得成员访问权限。' },
  REJECT: { title: '确认拒绝申请', content: '请填写明确原因，便于申请人补充资料。' },
  DISABLE: { title: '确认停用', content: '停用后，对应账号或邀请码将无法继续使用，请填写停用原因。' },
  ENABLE: { title: '确认恢复账号', content: '恢复后，该账号可重新访问成员功能。' },
  HIDE: { title: '确认隐藏地图资料', content: '隐藏后，该资料不再出现在城市聚合与成员列表，请填写隐藏原因。' },
  RESTORE: { title: '确认恢复地图资料', content: '恢复治理状态不会替用户开启个人展示。' },
  DELETE: { title: '确认删除媒体', content: '删除后，媒体文件将不可继续使用，请填写删除原因。' },
}

/** 后台用户状态唯一允许的治理动作。 */
export function getAdminUserActions(status: AccountStatus): AdminUserAction[] {
  switch (status) {
    case 'PENDING': return ['APPROVE', 'REJECT']
    case 'ACTIVE': return ['DISABLE']
    case 'DISABLED': return ['ENABLE']
    default: return []
  }
}

/** 仅使用中的媒体允许执行最终删除。 */
export function canDeleteAdminMedia(status: MediaAssetStatus): boolean {
  return status === 'ACTIVE'
}

/** 管理端媒体用途独立标签，避免把私有名片背景误标为站点图片。 */
export function mediaPurposeLabel(purpose: MediaPurpose): string {
  switch (purpose) {
    case 'AVATAR': return '头像媒体'
    case 'SITE_IMAGE': return '站点图片'
    case 'PROFILE_CARD_BACKGROUND': return '名片背景'
  }
}

/** 管理页真实生命周期与交互接线；业务查询和写操作仍由 useAdmin 统一处理。 */
export function useAdminPageActions(dependencies: AdminPageActionsDependencies) {
  const authorization = ref<AuthorizationState>('checking')
  const inviteCodeDialogOpen = ref(false)
  const dialog = reactive({
    open: false,
    kind: 'user' as GovernanceKind,
    targetId: '',
    action: 'APPROVE' as GovernanceAction,
    title: '',
    content: '',
    reason: '',
  })
  let generation = 0
  let disposed = false

  const currentState = computed(() => dependencies.admin.tabs[dependencies.admin.activeTab.value])
  const isCurrentEmpty = computed(() => {
    const state = currentState.value
    return state.loaded && !state.loading && !state.error && state.items.length === 0
  })
  const reasonRequired = computed(() => ['REJECT', 'DISABLE', 'HIDE', 'DELETE'].includes(dialog.action))

  function isActive(expected: number): boolean {
    return !disposed && generation === expected
  }

  function enterForbidden() {
    if (disposed) return
    generation += 1
    authorization.value = 'forbidden'
    closeGovernanceDialog()
    closeCreatedInviteCode()
  }

  watch(
    () => dependencies.admin.accessDenied.value,
    (denied) => { if (denied) enterForbidden() },
    { flush: 'sync' },
  )

  async function initialize() {
    const expected = generation
    await dependencies.initializePageAccess(async () => {
      if (!isActive(expected)) return
      if (!dependencies.isAdmin()) {
        authorization.value = 'forbidden'
        return
      }
      authorization.value = 'allowed'
      await dependencies.admin.loadTab('users')
      if (dependencies.admin.accessDenied.value) enterForbidden()
    })
  }

  onMounted(initialize)

  function closeGovernanceDialog() {
    dialog.open = false
    dialog.targetId = ''
    dialog.reason = ''
    dialog.title = ''
    dialog.content = ''
  }

  function closeCreatedInviteCode() {
    inviteCodeDialogOpen.value = false
    dependencies.admin.clearLastCreatedInviteCode()
  }

  function dispose() {
    if (disposed) return
    disposed = true
    generation += 1
    closeGovernanceDialog()
    closeCreatedInviteCode()
    dependencies.admin.cleanup()
  }

  onUnmounted(dispose)

  async function selectTab(key: AdminTabKey) {
    if (disposed || authorization.value !== 'allowed' || dependencies.admin.mutation.loading) return
    const previous = dependencies.admin.activeTab.value
    if (previous === 'invite-codes' && key !== previous) closeCreatedInviteCode()
    closeGovernanceDialog()
    dependencies.admin.activeTab.value = key
    const state = dependencies.admin.tabs[key]
    if (!state.loaded && !state.loading) await dependencies.admin.loadTab(key)
  }

  function applyFilters() {
    if (disposed || authorization.value !== 'allowed' || dependencies.admin.mutation.loading) {
      return Promise.resolve()
    }
    return dependencies.admin.loadTab()
  }

  function resetFilters() {
    if (disposed || authorization.value !== 'allowed' || dependencies.admin.mutation.loading) {
      return Promise.resolve()
    }
    switch (dependencies.admin.activeTab.value) {
      case 'users': Object.assign(dependencies.admin.tabs.users.filters, { status: '' }); break
      case 'invite-codes':
        closeCreatedInviteCode()
        Object.assign(dependencies.admin.tabs['invite-codes'].filters, { disabled: '' })
        break
      case 'food-map':
        Object.assign(dependencies.admin.tabs['food-map'].filters, { moderationStatus: '' })
        break
      case 'media': Object.assign(dependencies.admin.tabs.media.filters, { status: '', purpose: '' }); break
      case 'audit-logs':
        Object.assign(dependencies.admin.tabs['audit-logs'].filters, {
          targetType: '', targetId: '', action: '',
        })
        break
    }
    return dependencies.admin.loadTab()
  }

  function retry() {
    if (disposed || authorization.value !== 'allowed') return Promise.resolve()
    return dependencies.admin.loadTab()
  }

  function refresh() {
    if (disposed || authorization.value !== 'allowed') return Promise.resolve()
    return dependencies.admin.loadTab()
  }

  function loadMore() {
    if (disposed || authorization.value !== 'allowed') return Promise.resolve()
    return dependencies.admin.loadMore(dependencies.admin.activeTab.value)
  }

  function openGovernanceDialog(
    kind: GovernanceKind,
    targetId: string,
    action: GovernanceAction,
  ) {
    if (
      disposed
      || authorization.value !== 'allowed'
      || dependencies.admin.accessDenied.value
      || dependencies.admin.mutation.loading
    ) return
    const copy = DIALOG_COPY[action]
    dialog.open = true
    dialog.kind = kind
    dialog.targetId = targetId
    dialog.action = action
    dialog.title = copy.title
    dialog.content = copy.content
    dialog.reason = ''
  }

  async function runDialogMutation(): Promise<boolean> {
    switch (dialog.kind) {
      case 'user':
        return await dependencies.admin.reviewUser(
          dialog.targetId,
          dialog.action as AdminUserAction,
          dialog.reason,
        )
      case 'invite':
        return await dependencies.admin.disableInviteCode(dialog.targetId, dialog.reason)
      case 'food-map':
        return await dependencies.admin.governFoodMapProfile(
          dialog.targetId,
          dialog.action as AdminFoodMapAction,
          dialog.reason,
        )
      case 'media':
        return await dependencies.admin.deleteMediaAsset(dialog.targetId, dialog.reason)
    }
  }

  async function confirmGovernance() {
    if (disposed || !dialog.open || dependencies.admin.mutation.loading) return
    const expected = generation
    try {
      const succeeded = await runDialogMutation()
      if (!isActive(expected) || !succeeded) return
      const refreshedWithError = Boolean(currentState.value.error)
      closeGovernanceDialog()
      dependencies.showToast({
        title: refreshedWithError ? '操作已生效，列表刷新失败' : '操作成功',
        icon: refreshedWithError ? 'none' : 'success',
      })
    } catch {
      // 输入校验错误由 useAdmin 写入可访问的页面状态，不重复弹出瞬时提示。
    }
  }

  async function createInvite(payload: AdminInviteCodeCreatePayload) {
    if (disposed || authorization.value !== 'allowed' || dependencies.admin.mutation.loading) return
    const expected = generation
    try {
      const succeeded = await dependencies.admin.createInviteCode(payload)
      if (!isActive(expected) || !succeeded) return
      inviteCodeDialogOpen.value = Boolean(dependencies.admin.lastCreatedInviteCode.value)
      if (dependencies.admin.tabs['invite-codes'].error) {
        dependencies.showToast({ title: '操作已生效，列表刷新失败', icon: 'none' })
      }
    } catch {
      // 输入校验错误由 useAdmin 写入表单状态。
    }
  }

  async function copyCreatedInviteCode() {
    const plaintext = dependencies.admin.lastCreatedInviteCode.value
    if (disposed || !plaintext) return
    const expected = generation
    try {
      await dependencies.copyText(plaintext)
      if (isActive(expected)) {
        dependencies.showToast({ title: '邀请码已复制', icon: 'success' })
      }
    } catch {
      if (isActive(expected)) {
        dependencies.showToast({ title: '复制失败，请手动复制', icon: 'none' })
      }
    }
  }

  return {
    authorization,
    currentState,
    isCurrentEmpty,
    reasonRequired,
    inviteCodeDialogOpen,
    dialog,
    initialize,
    selectTab,
    applyFilters,
    resetFilters,
    retry,
    refresh,
    loadMore,
    openGovernanceDialog,
    closeGovernanceDialog,
    confirmGovernance,
    createInvite,
    copyCreatedInviteCode,
    closeCreatedInviteCode,
    dispose,
  }
}
