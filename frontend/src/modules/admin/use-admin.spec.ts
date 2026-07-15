import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/api', () => ({
  ApiError: class ApiError extends Error {
    constructor(public code: string, message: string, public statusCode: number) {
      super(message)
    }
  },
  adminApi: {
    listUsers: vi.fn(),
    getUser: vi.fn(),
    patchUser: vi.fn(),
    listInviteCodes: vi.fn(),
    createInviteCode: vi.fn(),
    disableInviteCode: vi.fn(),
    listFoodMapProfiles: vi.fn(),
    patchFoodMapProfile: vi.fn(),
    listMediaAssets: vi.fn(),
    patchMediaAsset: vi.fn(),
    listAuditLogs: vi.fn(),
  },
}))

import { adminApi, ApiError } from '@/api'
import { AdminValidationError, useAdmin } from './use-admin'

const UUID = '11111111-1111-4111-8111-111111111111'
const emptyPage = { items: [], page: 1, pageSize: 20, total: 0 }

describe('useAdmin', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(adminApi.listUsers).mockResolvedValue(emptyPage)
    vi.mocked(adminApi.listInviteCodes).mockResolvedValue(emptyPage)
    vi.mocked(adminApi.listFoodMapProfiles).mockResolvedValue(emptyPage)
    vi.mocked(adminApi.listMediaAssets).mockResolvedValue(emptyPage)
    vi.mocked(adminApi.listAuditLogs).mockResolvedValue(emptyPage)
  })

  it('keeps filters, pagination, loading, error, and data independent per tab', async () => {
    const admin = useAdmin()
    admin.tabs.users.filters.status = 'PENDING'
    admin.tabs.media.filters.status = 'ACTIVE'
    admin.tabs.users.pageSize = 10
    admin.tabs.media.pageSize = 50

    await admin.loadUsers()
    admin.activeTab.value = 'media'
    await admin.loadMediaAssets()

    expect(admin.tabs.users.filters.status).toBe('PENDING')
    expect(admin.tabs.media.filters.status).toBe('ACTIVE')
    expect(admin.tabs.users.pageSize).toBe(10)
    expect(admin.tabs.media.pageSize).toBe(50)
    expect(admin.tabs.users.loaded).toBe(true)
    expect(admin.tabs.media.loaded).toBe(true)
    expect(admin.tabs['invite-codes'].loaded).toBe(false)
  })

  it('ignores a stale load after filters change', async () => {
    let finishOld!: (page: typeof emptyPage) => void
    vi.mocked(adminApi.listUsers)
      .mockImplementationOnce(() => new Promise((resolve) => { finishOld = resolve }))
      .mockResolvedValueOnce({ items: [{ userId: 'new' } as never], page: 1, pageSize: 20, total: 1 })
    const admin = useAdmin()
    const old = admin.loadUsers()
    admin.tabs.users.filters.status = 'ACTIVE'
    await admin.loadUsers()
    finishOld({ items: [{ userId: 'old' } as never], page: 1, pageSize: 20, total: 1 })
    await old

    expect(admin.tabs.users.items.map((item) => item.userId)).toEqual(['new'])
  })

  it('deduplicates loadMore and does not advance the page when it fails', async () => {
    const admin = useAdmin()
    admin.tabs.users.items = [{ userId: UUID } as never]
    admin.tabs.users.total = 2
    let rejectRequest!: (reason: Error) => void
    vi.mocked(adminApi.listUsers).mockImplementation(
      () => new Promise((_, reject) => { rejectRequest = reject }),
    )

    const first = admin.loadMore('users')
    const second = admin.loadMore('users')
    expect(adminApi.listUsers).toHaveBeenCalledTimes(1)
    rejectRequest(new Error('network'))
    await Promise.all([first, second])

    expect(admin.tabs.users.page).toBe(1)
    expect(admin.tabs.users.items).toHaveLength(1)
    expect(admin.tabs.users.error).toBeTruthy()
  })

  it('retains a loaded list, filters, and page when a refresh fails', async () => {
    const admin = useAdmin()
    admin.tabs.users.items = [{ userId: UUID } as never]
    admin.tabs.users.total = 1
    admin.tabs.users.page = 3
    admin.tabs.users.filters.status = 'ACTIVE'
    vi.mocked(adminApi.listUsers).mockRejectedValue(new ApiError(50000, '服务暂不可用', 500))

    await admin.loadUsers()

    expect(admin.tabs.users.items).toHaveLength(1)
    expect(admin.tabs.users.page).toBe(3)
    expect(admin.tabs.users.filters.status).toBe('ACTIVE')
    expect(admin.tabs.users.error).toBe('服务暂不可用')
  })

  it('trims mutation reasons, refreshes the relevant tab, and deduplicates repeats', async () => {
    let finish!: () => void
    vi.mocked(adminApi.patchUser).mockImplementation(
      () => new Promise<null>((resolve) => { finish = () => resolve(null) }),
    )
    const admin = useAdmin()

    const first = admin.reviewUser(UUID, 'DISABLE', '  账号异常  ')
    const second = admin.reviewUser(UUID, 'DISABLE', '  账号异常  ')
    expect(adminApi.patchUser).toHaveBeenCalledTimes(1)
    expect(admin.mutation.loading).toBe(true)
    finish()
    await Promise.all([first, second])

    expect(adminApi.patchUser).toHaveBeenCalledWith(UUID, {
      action: 'DISABLE', reason: '账号异常',
    })
    expect(adminApi.listUsers).toHaveBeenCalledTimes(1)
    expect(admin.mutation.loading).toBe(false)
  })

  it.each([
    ['REJECT', 'reviewUser'],
    ['DISABLE', 'reviewUser'],
    ['DISABLE', 'disableInviteCode'],
    ['HIDE', 'governFoodMapProfile'],
    ['DELETE', 'deleteMediaAsset'],
  ] as const)('requires a non-blank reason for %s', async (action, method) => {
    const admin = useAdmin()
    const invoke = method === 'reviewUser'
      ? () => admin.reviewUser(UUID, action as 'REJECT' | 'DISABLE', '   ')
      : method === 'disableInviteCode'
        ? () => admin.disableInviteCode(UUID, '   ')
        : method === 'governFoodMapProfile'
          ? () => admin.governFoodMapProfile(UUID, 'HIDE', '   ')
          : () => admin.deleteMediaAsset(UUID, '   ')

    await expect(invoke()).rejects.toBeInstanceOf(AdminValidationError)
    expect(admin.mutation.error).toBe('请填写操作原因')
  })

  it('rejects reasons over the backend 200-character limit but permits reasonless restore actions', async () => {
    const admin = useAdmin()
    await expect(admin.reviewUser(UUID, 'REJECT', 'x'.repeat(201))).rejects.toThrow('200')
    vi.mocked(adminApi.patchFoodMapProfile).mockResolvedValue(null)

    await admin.governFoodMapProfile(UUID, 'RESTORE')

    expect(adminApi.patchFoodMapProfile).toHaveBeenCalledWith(UUID, { action: 'RESTORE' })
  })

  it('preserves state and exposes a clear mutation error when a mutation fails', async () => {
    vi.mocked(adminApi.patchUser).mockRejectedValue(new ApiError(40900, '状态已变化', 409))
    const admin = useAdmin()
    admin.tabs.users.items = [{ userId: UUID } as never]
    admin.tabs.users.filters.status = 'PENDING'

    await expect(admin.reviewUser(UUID, 'APPROVE')).resolves.toBe(false)

    expect(admin.tabs.users.items).toHaveLength(1)
    expect(admin.tabs.users.filters.status).toBe('PENDING')
    expect(admin.mutation.error).toBe('状态已变化')
    expect(adminApi.listUsers).not.toHaveBeenCalled()
  })

  it('holds invite plaintext only in memory, deduplicates create, and clears it explicitly', async () => {
    let finish!: (value: never) => void
    vi.mocked(adminApi.createInviteCode).mockImplementation(
      () => new Promise((resolve) => { finish = resolve }),
    )
    const admin = useAdmin()
    const payload = { maxUses: 1, note: null }

    const first = admin.createInviteCode(payload)
    const second = admin.createInviteCode(payload)
    expect(adminApi.createInviteCode).toHaveBeenCalledTimes(1)
    finish({
      id: UUID,
      plaintext: 'one-time-only',
      maxUses: 1,
      expiresAt: null,
      createdAt: '2026-07-15T00:00:00Z',
    } as never)
    await Promise.all([first, second])

    expect(admin.lastCreatedInviteCode.value).toBe('one-time-only')
    admin.clearLastCreatedInviteCode()
    expect(admin.lastCreatedInviteCode.value).toBe('')
  })

  it('cleanup clears plaintext and prevents late list/create responses from writing state', async () => {
    let finishList!: (value: never) => void
    let finishCreate!: (value: never) => void
    vi.mocked(adminApi.listInviteCodes).mockImplementation(
      () => new Promise((resolve) => { finishList = resolve }),
    )
    vi.mocked(adminApi.createInviteCode).mockImplementation(
      () => new Promise((resolve) => { finishCreate = resolve }),
    )
    const admin = useAdmin()
    admin.lastCreatedInviteCode.value = 'old-code'
    const list = admin.loadInviteCodes()
    const create = admin.createInviteCode({ maxUses: 1 })
    admin.cleanup()
    finishList({ items: [{ id: UUID }], page: 1, pageSize: 20, total: 1 } as never)
    finishCreate({
      id: UUID,
      plaintext: 'late-secret',
      maxUses: 1,
      expiresAt: null,
      createdAt: '2026-07-15T00:00:00Z',
    } as never)
    await Promise.all([list, create])

    expect(admin.lastCreatedInviteCode.value).toBe('')
    expect(admin.tabs['invite-codes'].items).toEqual([])
  })
})
