import { computed, defineComponent, h, nextTick } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { adminApi, ApiError } from '@/api'
import { useAdmin } from '@/modules/admin/use-admin'
import type {
  AdminAuditLog,
  AdminFoodMapProfile,
  AdminInviteCode,
  AdminMediaAsset,
  AdminUser,
  PageData,
} from '@/types'
import {
  canDeleteAdminMedia,
  getAdminUserActions,
  mediaPurposeLabel,
  useAdminPageActions,
} from './admin-page-actions'

const UUID = '11111111-1111-4111-8111-111111111111'
const UUID_2 = '22222222-2222-4222-8222-222222222222'
const NOW = '2026-07-15T08:00:00+08:00'

const pendingUser: AdminUser = {
  userId: UUID,
  realName: '林晓',
  nickname: null,
  emailMasked: 'li****@example.com',
  role: 'USER',
  accountStatus: 'PENDING',
  graduationYear: 2026,
  className: null,
  major: '计算机科学',
  rejectionReason: null,
  createdAt: NOW,
  updatedAt: NOW,
}

const invite: AdminInviteCode = {
  id: UUID,
  maxUses: 3,
  usedCount: 1,
  expiresAt: null,
  disabled: false,
  disabledAt: null,
  note: null,
  createdAt: NOW,
}

const foodMapProfile: AdminFoodMapProfile = {
  profileId: UUID,
  userId: UUID_2,
  nickname: '阿林',
  cityCode: '310100',
  cityName: '上海',
  availabilityStatus: 'OPEN_TO_MEET',
  message: null,
  visible: false,
  moderationStatus: 'HIDDEN',
  hiddenAt: NOW,
  updatedAt: NOW,
}

const media: AdminMediaAsset = {
  id: UUID,
  ownerId: UUID_2,
  purpose: 'AVATAR',
  status: 'PENDING_DELETE',
  contentType: 'image/jpeg',
  sizeBytes: 2048,
  width: 800,
  height: 800,
  createdAt: NOW,
  updatedAt: NOW,
}

const audit: AdminAuditLog = {
  id: UUID,
  actorId: UUID_2,
  actorIp: '192.0.*.*',
  targetType: 'USER',
  targetId: UUID,
  action: 'APPROVE',
  reasonSummary: '资料核验完成',
  createdAt: NOW,
}

function page<T>(items: T[], pageNumber = 1, total = items.length): PageData<T> {
  return { items, page: pageNumber, pageSize: 20, total }
}

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej })
  return { promise, resolve, reject }
}

function mountAdminActions({ admin = true, access = true } = {}) {
  const showToast = vi.fn()
  const copyText = vi.fn(async () => undefined)
  const initializePageAccess = vi.fn(async (loader: () => void | Promise<void>) => {
    if (!access) return false
    await loader()
    return true
  })
  let state!: ReturnType<typeof useAdmin>
  let actions!: ReturnType<typeof useAdminPageActions>
  const wrapper = mount(defineComponent({
    setup() {
      state = useAdmin()
      actions = useAdminPageActions({
        admin: state,
        isAdmin: () => admin,
        initializePageAccess,
        showToast,
        copyText,
      })
      return () => h('main', [
        h('button', { onClick: () => actions.selectTab('invite-codes') }, '邀请码'),
        h('button', { onClick: actions.applyFilters }, '筛选'),
        h('button', { onClick: actions.retry }, '重试'),
        h('button', { onClick: actions.loadMore }, '加载更多'),
        h('button', {
          onClick: () => actions.openGovernanceDialog('user', UUID, 'APPROVE'),
        }, '通过'),
        h('button', { onClick: actions.confirmGovernance }, '确认'),
        h('output', { 'aria-live': 'polite' }, computed(() => state.mutation.error).value),
      ])
    },
  }))
  return { wrapper, state, actions, showToast, copyText, initializePageAccess }
}

beforeEach(() => {
  vi.spyOn(adminApi, 'listUsers').mockResolvedValue(page([pendingUser]))
  vi.spyOn(adminApi, 'listInviteCodes').mockResolvedValue(page([invite]))
  vi.spyOn(adminApi, 'listFoodMapProfiles').mockResolvedValue(page([foodMapProfile]))
  vi.spyOn(adminApi, 'listMediaAssets').mockResolvedValue(page([media]))
  vi.spyOn(adminApi, 'listAuditLogs').mockResolvedValue(page([audit]))
  vi.spyOn(adminApi, 'patchUser').mockResolvedValue(null)
  vi.spyOn(adminApi, 'disableInviteCode').mockResolvedValue(null)
  vi.spyOn(adminApi, 'patchFoodMapProfile').mockResolvedValue(null)
  vi.spyOn(adminApi, 'patchMediaAsset').mockResolvedValue(null)
  vi.spyOn(adminApi, 'createInviteCode').mockResolvedValue({
    id: UUID,
    plaintext: 'ONLY-ONCE-2026',
    maxUses: 1,
    expiresAt: null,
    createdAt: NOW,
  })
})

afterEach(() => vi.restoreAllMocks())

describe('admin mounted page actions', () => {
  it('does not make governance requests when ACTIVE access is denied', async () => {
    mountAdminActions({ access: false })
    await flushPromises()

    expect(adminApi.listUsers).not.toHaveBeenCalled()
  })

  it('renders a forbidden state for a non-admin without making governance requests', async () => {
    const mounted = mountAdminActions({ admin: false })
    await flushPromises()

    expect(mounted.actions.authorization.value).toBe('forbidden')
    expect(adminApi.listUsers).not.toHaveBeenCalled()
  })

  it('loads pending users initially for an ACTIVE administrator', async () => {
    const mounted = mountAdminActions()
    await flushPromises()

    expect(mounted.actions.authorization.value).toBe('allowed')
    expect(adminApi.listUsers).toHaveBeenCalledOnce()
    expect(mounted.state.tabs.users.items).toEqual([pendingUser])
  })

  it('treats an initial authoritative users 403 as forbidden and blocks every later action', async () => {
    vi.mocked(adminApi.listUsers).mockRejectedValueOnce(new ApiError(40300, '无权限', 403))
    const mounted = mountAdminActions()
    await flushPromises()

    expect(mounted.actions.authorization.value).toBe('forbidden')
    await mounted.actions.selectTab('invite-codes')
    mounted.actions.openGovernanceDialog('user', UUID, 'APPROVE')

    expect(adminApi.listInviteCodes).not.toHaveBeenCalled()
    expect(mounted.actions.dialog.open).toBe(false)
  })

  it('loads each tab lazily and does not reload an already loaded tab', async () => {
    const mounted = mountAdminActions()
    await flushPromises()

    await mounted.actions.selectTab('invite-codes')
    await mounted.actions.selectTab('users')
    await mounted.actions.selectTab('invite-codes')

    expect(adminApi.listUsers).toHaveBeenCalledOnce()
    expect(adminApi.listInviteCodes).toHaveBeenCalledOnce()
  })

  it('resets a changed filter to page one, exposes retry, empty and load-more state', async () => {
    vi.mocked(adminApi.listUsers)
      .mockResolvedValueOnce(page([pendingUser], 1, 21))
      .mockResolvedValueOnce(page([], 1, 0))
      .mockRejectedValueOnce(new ApiError(50000, '筛选失败', 500))
      .mockResolvedValueOnce(page([pendingUser], 1, 21))
      .mockResolvedValueOnce(page([{ ...pendingUser, userId: UUID_2 }], 2, 21))
    const mounted = mountAdminActions()
    await flushPromises()

    mounted.state.tabs.users.filters.status = 'REJECTED'
    await mounted.actions.applyFilters()
    expect(mounted.state.tabs.users.page).toBe(1)
    expect(mounted.state.tabs.users.items).toEqual([])
    expect(mounted.actions.isCurrentEmpty.value).toBe(true)

    mounted.state.tabs.users.filters.status = 'PENDING'
    await mounted.actions.applyFilters()
    expect(mounted.state.tabs.users.error).toBe('筛选失败')
    await mounted.actions.retry()
    expect(mounted.state.tabs.users.error).toBe('')
    await mounted.actions.loadMore()
    expect(mounted.state.tabs.users.items).toHaveLength(2)
  })

  it.each([
    ['users', { status: '' }],
    ['invite-codes', { disabled: '' }],
    ['food-map', { moderationStatus: '' }],
    ['media', { status: '', purpose: '' }],
    ['audit-logs', { targetType: '', targetId: '', action: '' }],
  ] as const)('resets only %s filters to defaults and reloads page one', async (key, expected) => {
    const mounted = mountAdminActions()
    await flushPromises()
    await mounted.actions.selectTab(key)
    mounted.state.tabs.users.filters.status = 'ACTIVE'
    mounted.state.tabs['invite-codes'].filters.disabled = true
    mounted.state.tabs['food-map'].filters.moderationStatus = 'HIDDEN'
    mounted.state.tabs.media.filters.status = 'DELETED'
    mounted.state.tabs.media.filters.purpose = 'AVATAR'
    mounted.state.tabs['audit-logs'].filters.targetType = 'USER'
    mounted.state.tabs['audit-logs'].filters.targetId = UUID
    mounted.state.tabs['audit-logs'].filters.action = 'APPROVE'

    const otherUsersFilter = key === 'users' ? null : mounted.state.tabs.users.filters.status
    await mounted.actions.resetFilters()

    expect(mounted.state.tabs[key].filters).toEqual(expected)
    expect(mounted.state.tabs[key].page).toBe(1)
    if (key !== 'users') expect(mounted.state.tabs.users.filters.status).toBe(otherUsersFilter)
  })

  it('confirms approval and validates the required rejection reason', async () => {
    const mounted = mountAdminActions()
    await flushPromises()

    mounted.actions.openGovernanceDialog('user', UUID, 'APPROVE')
    await mounted.actions.confirmGovernance()
    expect(adminApi.patchUser).toHaveBeenCalledWith(UUID, { action: 'APPROVE' })

    mounted.actions.openGovernanceDialog('user', UUID, 'REJECT')
    mounted.actions.dialog.reason = '   '
    await mounted.actions.confirmGovernance()
    expect(adminApi.patchUser).not.toHaveBeenCalledWith(UUID, expect.objectContaining({ action: 'REJECT' }))
    expect(mounted.state.mutation.error).toBe('请填写操作原因')

    mounted.actions.dialog.reason = '资料无法核验'
    await mounted.actions.confirmGovernance()
    expect(adminApi.patchUser).toHaveBeenCalledWith(UUID, {
      action: 'REJECT', reason: '资料无法核验',
    })
  })

  it.each([
    ['user', 'DISABLE'],
    ['invite', 'DISABLE'],
    ['food-map', 'HIDE'],
    ['media', 'DELETE'],
  ] as const)('marks destructive %s %s dialogs as requiring a reason', async (kind, action) => {
    const mounted = mountAdminActions()
    await flushPromises()

    mounted.actions.openGovernanceDialog(kind, UUID, action)
    expect(mounted.actions.reasonRequired.value).toBe(true)
    mounted.actions.dialog.reason = '   '
    await mounted.actions.confirmGovernance()
    expect(mounted.state.mutation.error).toBe('请填写操作原因')
  })

  it.each([
    ['invite', 'DISABLE', 'disableInviteCode'],
    ['food-map', 'RESTORE', 'patchFoodMapProfile'],
    ['media', 'DELETE', 'patchMediaAsset'],
  ] as const)('connects %s governance confirmation to %s', async (kind, action, method) => {
    const mounted = mountAdminActions()
    await flushPromises()

    mounted.actions.openGovernanceDialog(kind, UUID, action)
    mounted.actions.dialog.reason = '例行治理'
    await mounted.actions.confirmGovernance()

    expect(adminApi[method]).toHaveBeenCalled()
  })

  it('shows invite plaintext once, copies explicitly, and clears it on close or tab switch', async () => {
    const mounted = mountAdminActions()
    await flushPromises()
    await mounted.actions.selectTab('invite-codes')

    await mounted.actions.createInvite({ maxUses: 1, expiresAt: null, note: null })
    expect(mounted.state.lastCreatedInviteCode.value).toBe('ONLY-ONCE-2026')
    expect(mounted.actions.inviteCodeDialogOpen.value).toBe(true)
    await mounted.actions.copyCreatedInviteCode()
    expect(mounted.copyText).toHaveBeenCalledWith('ONLY-ONCE-2026')
    expect(mounted.showToast).toHaveBeenCalledWith({ title: '邀请码已复制', icon: 'success' })

    mounted.actions.closeCreatedInviteCode()
    expect(mounted.state.lastCreatedInviteCode.value).toBe('')
    await mounted.actions.createInvite({ maxUses: 1 })
    await mounted.actions.selectTab('users')
    expect(mounted.state.lastCreatedInviteCode.value).toBe('')
  })

  it('reports copy failure without clearing or persisting the plaintext', async () => {
    const mounted = mountAdminActions()
    mounted.copyText.mockRejectedValueOnce(new Error('permission denied'))
    await flushPromises()
    await mounted.actions.selectTab('invite-codes')
    await mounted.actions.createInvite({ maxUses: 1 })

    await mounted.actions.copyCreatedInviteCode()

    expect(mounted.showToast).toHaveBeenCalledWith({ title: '复制失败，请手动复制', icon: 'none' })
    expect(mounted.state.lastCreatedInviteCode.value).toBe('ONLY-ONCE-2026')
  })

  it('distinguishes a successful mutation whose list refresh fails', async () => {
    vi.mocked(adminApi.listUsers)
      .mockResolvedValueOnce(page([pendingUser]))
      .mockRejectedValueOnce(new ApiError(50000, '刷新失败', 500))
    const mounted = mountAdminActions()
    await flushPromises()

    mounted.actions.openGovernanceDialog('user', UUID, 'APPROVE')
    await mounted.actions.confirmGovernance()

    expect(mounted.showToast).toHaveBeenCalledWith({
      title: '操作已生效，列表刷新失败', icon: 'none',
    })
    expect(mounted.showToast).not.toHaveBeenCalledWith({ title: '操作失败', icon: 'none' })
  })

  it('uses the same partial-success wording when invite creation succeeds before refresh fails', async () => {
    const mounted = mountAdminActions()
    await flushPromises()
    await mounted.actions.selectTab('invite-codes')
    vi.mocked(adminApi.listInviteCodes).mockRejectedValueOnce(
      new ApiError(50000, '刷新失败', 500),
    )

    await mounted.actions.createInvite({ maxUses: 1 })

    expect(mounted.state.lastCreatedInviteCode.value).toBe('ONLY-ONCE-2026')
    expect(mounted.showToast).toHaveBeenCalledWith({
      title: '操作已生效，列表刷新失败', icon: 'none',
    })
  })

  it('clears plaintext, dialogs, errors and ignores late toasts after unmount', async () => {
    const pending = deferred<null>()
    vi.mocked(adminApi.patchUser).mockReturnValueOnce(pending.promise)
    const mounted = mountAdminActions()
    await flushPromises()
    mounted.state.lastCreatedInviteCode.value = 'SECRET'
    mounted.actions.openGovernanceDialog('user', UUID, 'APPROVE')
    const operation = mounted.actions.confirmGovernance()

    mounted.wrapper.unmount()
    pending.resolve(null)
    await operation
    await flushPromises()

    expect(mounted.state.lastCreatedInviteCode.value).toBe('')
    expect(mounted.actions.dialog.open).toBe(false)
    expect(mounted.state.mutation.error).toBe('')
    expect(mounted.showToast).not.toHaveBeenCalled()
  })

  it('keeps the active ledger stable while a governance write is pending', async () => {
    const pending = deferred<null>()
    vi.mocked(adminApi.patchUser).mockReturnValueOnce(pending.promise)
    const mounted = mountAdminActions()
    await flushPromises()
    mounted.actions.openGovernanceDialog('user', UUID, 'APPROVE')
    const operation = mounted.actions.confirmGovernance()

    await mounted.actions.selectTab('invite-codes')

    expect(mounted.state.activeTab.value).toBe('users')
    expect(adminApi.listInviteCodes).not.toHaveBeenCalled()
    pending.resolve(null)
    await operation
  })

  it('clears transient dialogs and forbids the page when a mutation receives 403', async () => {
    vi.mocked(adminApi.patchUser).mockRejectedValueOnce(new ApiError(40300, '无权限', 403))
    const mounted = mountAdminActions()
    await flushPromises()
    mounted.state.lastCreatedInviteCode.value = 'SECRET'
    mounted.actions.openGovernanceDialog('user', UUID, 'APPROVE')

    await mounted.actions.confirmGovernance()
    await nextTick()

    expect(mounted.actions.authorization.value).toBe('forbidden')
    expect(mounted.actions.dialog.open).toBe(false)
    expect(mounted.actions.inviteCodeDialogOpen.value).toBe(false)
    expect(mounted.state.lastCreatedInviteCode.value).toBe('')
  })
})

describe('admin governance action state rules', () => {
  it.each([
    ['PENDING', ['APPROVE', 'REJECT']],
    ['ACTIVE', ['DISABLE']],
    ['REJECTED', []],
    ['DISABLED', ['ENABLE']],
    ['DELETED', []],
  ] as const)('allows only valid user actions for %s', (status, expected) => {
    expect(getAdminUserActions(status)).toEqual(expected)
  })

  it.each([
    ['TEMPORARY', false],
    ['ACTIVE', true],
    ['PENDING_DELETE', false],
    ['DELETED', false],
  ] as const)('allows media DELETE only for %s', (status, expected) => {
    expect(canDeleteAdminMedia(status)).toBe(expected)
  })

  it.each([
    ['AVATAR', '头像媒体'],
    ['SITE_IMAGE', '站点图片'],
    ['PROFILE_CARD_BACKGROUND', '名片背景'],
  ] as const)('labels media purpose %s independently', (purpose, expected) => {
    expect(mediaPurposeLabel(purpose)).toBe(expected)
  })
})

describe('admin production page structure', () => {
  const source = readFileSync(resolve(__dirname, 'index.vue'), 'utf8')

  it('has one heading, tab semantics, live status and labeled controls', () => {
    expect(source.match(/<h1\b/g)).toHaveLength(1)
    expect(source).toContain('role="tablist"')
    expect(source).toContain('role="tab"')
    expect(source).toContain('role="tabpanel"')
    expect(source).toContain('aria-live="polite"')
    expect(source).toContain('aria-label=')
  })

  it('uses the mounted production actions and contains all five governance ledgers', () => {
    expect(source).toContain('useAdminPageActions')
    expect(source).toContain('用户审核')
    expect(source).toContain('邀请码')
    expect(source).toContain('地图治理')
    expect(source).toContain('媒体治理')
    expect(source).toContain('审计日志')
  })

  it('supports 375 and 1440 layouts without fixed page width or unsafe overflow', () => {
    expect(source).toContain('@media (min-width: 960px)')
    expect(source).toMatch(/max-width:\s*1280px/)
    expect(source).toMatch(/overflow-x:\s*auto/)
    expect(source).toMatch(/min-width:\s*0/)
    expect(source).not.toMatch(/\.admin-page\s*\{[^}]*width:\s*\d+px/s)
  })

  it('respects reduced motion and does not expose sensitive object or engineering copy', () => {
    expect(source).toContain('@media (prefers-reduced-motion: reduce)')
    expect(source).not.toMatch(/objectUrl|coordinates|longitude|latitude|metadata/)
    const userFacingSource = source.replace(/data-focus-fallback-(?:card|panel)/g, '')
    expect(userFacingSource).not.toMatch(/待实现|mock|fallback|后端未就绪|后端接通后|调试/)
  })

  it('disables every governance trigger while a mutation is in flight', () => {
    const governanceTriggers = source.match(/class="action-button[^>]+>/g) || []
    expect(governanceTriggers).toHaveLength(8)
    governanceTriggers.forEach((trigger) => {
      expect(trigger).toContain(':disabled="admin.mutation.loading"')
    })
    const tabTrigger = source.match(/class="admin-tab"[\s\S]*?>/)?.[0] || ''
    expect(tabTrigger).toContain(':disabled="admin.mutation.loading"')
  })

  it('uses the production accessibility controller for every rendered button and dialog', () => {
    expect(source).toContain("from './admin-page-accessibility'")
    expect(source).not.toContain('@keydown="a11y.onButtonKeydown"')
    const buttons = source.match(/<button(?:[^\">]|\"[^\"]*\")*>/g) || []
    expect(buttons.length).toBeGreaterThan(10)
    buttons.forEach((button) => {
      if (!button.includes('role="tab"')) expect(button).toContain('v-bind="adminButtonA11y(')
      expect(button).toContain('@keydown.enter.prevent.stop="activateAdminControl(')
      expect(button).toContain('@keydown.space.prevent.stop="activateAdminControl(')
    })
    expect(source).toContain('id="governance-dialog"')
    expect(source).toContain('data-dialog-panel')
    expect(source).toContain('id="governance-confirm"')
    expect(source).toContain('id="invite-dialog"')
    expect(source).toContain('@keydown="onGovernanceDialogKeydown"')
    expect(source).toContain('@keydown="onInviteDialogKeydown"')
    expect(source).toContain("'#governance-reason textarea'")
    expect(source).toContain("actions.reasonRequired.value ? '#governance-reason textarea'")
    expect(source).toContain('@click="onGovernanceOverlayClick"')
    expect(source).toContain('@click="onInviteOverlayClick"')
  })

  it('provides stable focus targets when a successful governance refresh replaces records', () => {
    expect(source).toContain('id="admin-page-heading"')
    expect(source).toContain(':id="adminResourceCardId(')
    expect(source).toContain(':id="adminActionTriggerId(')
    expect(source).toContain(':data-focus-trigger="adminActionTriggerSelectorValue(')
    expect(source).toContain(':data-focus-fallback-card="adminResourceCardId(')
    expect(source).toContain(':data-focus-fallback-panel="`admin-panel-${admin.activeTab.value}`"')
    expect(source).toContain('tabindex="-1"')
    const actionTriggers = source.match(/<button(?:[^\">]|\"[^\"]*\")*class=\"action-button[^\"]*\"(?:[^\">]|\"[^\"]*\")*>/g) || []
    expect(actionTriggers).toHaveLength(8)
    actionTriggers.forEach((trigger) => {
      expect(trigger).toContain(':id="adminActionTriggerId(')
      expect(trigger).toContain(':data-focus-trigger="adminActionTriggerSelectorValue(')
      expect(trigger).toContain(':data-focus-fallback-card="adminResourceCardId(')
      expect(trigger).toContain(':data-focus-fallback-panel="`admin-panel-${admin.activeTab.value}`"')
    })
  })

  it('renders only state-valid user and media actions and provides a reset in every active tab', () => {
    expect(source).toContain('getAdminUserActions(user.accountStatus).includes(\'APPROVE\')')
    expect(source).toContain('getAdminUserActions(user.accountStatus).includes(\'REJECT\')')
    expect(source).toContain('canDeleteAdminMedia(asset.status)')
    expect(source).not.toContain("user.accountStatus === 'REJECTED'")
    expect(source).toContain('@click="actions.resetFilters"')
    expect(source).toContain('重置筛选')
  })
})
