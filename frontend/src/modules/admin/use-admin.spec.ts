import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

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
const createdInvite = {
  id: UUID,
  plaintext: 'one-time-only',
  maxUses: 1,
  expiresAt: null,
  createdAt: '2026-07-15T00:00:00Z',
}

function changeTabFilter(admin: ReturnType<typeof useAdmin>, key: keyof ReturnType<typeof useAdmin>['tabs']) {
  switch (key) {
    case 'users': admin.tabs.users.filters.status = 'ACTIVE'; break
    case 'invite-codes': admin.tabs['invite-codes'].filters.disabled = true; break
    case 'food-map': admin.tabs['food-map'].filters.moderationStatus = 'HIDDEN'; break
    case 'media': admin.tabs.media.filters.status = 'DELETED'; break
    case 'audit-logs': admin.tabs['audit-logs'].filters.action = 'DISABLE'; break
  }
}

describe('useAdmin', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-07-15T00:00:00Z'))
    vi.mocked(adminApi.listUsers).mockResolvedValue(emptyPage)
    vi.mocked(adminApi.listInviteCodes).mockResolvedValue(emptyPage)
    vi.mocked(adminApi.listFoodMapProfiles).mockResolvedValue(emptyPage)
    vi.mocked(adminApi.listMediaAssets).mockResolvedValue(emptyPage)
    vi.mocked(adminApi.listAuditLogs).mockResolvedValue(emptyPage)
    vi.mocked(adminApi.patchUser).mockResolvedValue(null)
    vi.mocked(adminApi.disableInviteCode).mockResolvedValue(null)
    vi.mocked(adminApi.patchFoodMapProfile).mockResolvedValue(null)
    vi.mocked(adminApi.patchMediaAsset).mockResolvedValue(null)
    vi.mocked(adminApi.createInviteCode).mockResolvedValue(createdInvite)
  })

  afterEach(() => vi.useRealTimers())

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
    vi.mocked(adminApi.listUsers).mockResolvedValueOnce({
      items: [{ userId: UUID } as never], page: 1, pageSize: 1, total: 2,
    })
    await admin.loadUsers()
    let rejectRequest!: (reason: Error) => void
    vi.mocked(adminApi.listUsers).mockImplementation(
      () => new Promise((_, reject) => { rejectRequest = reject }),
    )

    const first = admin.loadMore('users')
    const second = admin.loadMore('users')
    expect(adminApi.listUsers).toHaveBeenCalledTimes(2)
    rejectRequest(new Error('network'))
    await Promise.all([first, second])

    expect(admin.tabs.users.page).toBe(1)
    expect(admin.tabs.users.items).toHaveLength(1)
    expect(admin.tabs.users.hasMore).toBe(true)
    expect(admin.tabs.users.error).toBeTruthy()

    vi.mocked(adminApi.listUsers).mockResolvedValueOnce({
      items: [{ userId: '22222222-2222-4222-8222-222222222222' } as never],
      page: 2, pageSize: 1, total: 2,
    })
    await admin.loadMore('users')
    expect(adminApi.listUsers).toHaveBeenCalledTimes(3)
    expect(adminApi.listUsers).toHaveBeenNthCalledWith(2, expect.objectContaining({ page: 2 }))
    expect(adminApi.listUsers).toHaveBeenNthCalledWith(3, expect.objectContaining({ page: 2 }))
    expect(admin.tabs.users.page).toBe(2)
    expect(admin.tabs.users.hasMore).toBe(false)
  })

  it.each([
    ['users', 'loadUsers', 'listUsers'],
    ['invite-codes', 'loadInviteCodes', 'listInviteCodes'],
    ['food-map', 'loadFoodMapProfiles', 'listFoodMapProfiles'],
    ['media', 'loadMediaAssets', 'listMediaAssets'],
    ['audit-logs', 'loadAuditLogs', 'listAuditLogs'],
  ] as const)('does not start page 2 while a %s reset is pending', async (key, loadMethod, apiMethod) => {
    let finishReset!: (value: typeof emptyPage) => void
    const listMock = adminApi[apiMethod] as unknown as ReturnType<typeof vi.fn>
    listMock.mockImplementationOnce(() => new Promise((resolve) => { finishReset = resolve }))
    const admin = useAdmin()
    const state = admin.tabs[key] as { items: unknown[]; total: number; page: number }
    state.items = [{ id: 'old-item' }]
    state.total = 2

    const reset = (admin[loadMethod] as () => Promise<void>)()
    const loadMore = admin.loadMore(key)

    expect(listMock).toHaveBeenCalledTimes(1)
    expect(listMock).toHaveBeenCalledWith(expect.objectContaining({ page: 1 }))
    finishReset({ items: [], page: 1, pageSize: 20, total: 0 })
    await Promise.all([reset, loadMore])
    expect(state.page).toBe(1)
    expect(state.items).toEqual([])
  })

  it.each([
    ['users', 'loadUsers', 'listUsers'],
    ['invite-codes', 'loadInviteCodes', 'listInviteCodes'],
    ['food-map', 'loadFoodMapProfiles', 'listFoodMapProfiles'],
    ['media', 'loadMediaAssets', 'listMediaAssets'],
    ['audit-logs', 'loadAuditLogs', 'listAuditLogs'],
  ] as const)('clears stale %s data immediately and blocks loadMore after a changed query fails', async (
    key, loadMethod, apiMethod,
  ) => {
    const listMock = adminApi[apiMethod] as unknown as ReturnType<typeof vi.fn>
    listMock.mockResolvedValueOnce({ items: [{ id: 'old' }], page: 1, pageSize: 20, total: 1 })
    const admin = useAdmin()
    await (admin[loadMethod] as () => Promise<void>)()
    const state = admin.tabs[key] as {
      items: unknown[]; total: number; page: number; loaded: boolean; hasMore: boolean
    }
    state.page = 3
    state.total = 10
    changeTabFilter(admin, key)

    let rejectChanged!: (reason: Error) => void
    listMock.mockImplementationOnce(() => new Promise((_, reject) => { rejectChanged = reject }))
    const changed = (admin[loadMethod] as () => Promise<void>)()

    expect(state.items).toEqual([])
    expect(state.total).toBe(0)
    expect(state.page).toBe(1)
    expect(state.loaded).toBe(false)
    expect(state.hasMore).toBe(false)
    rejectChanged(new Error('changed query failed'))
    await changed
    await admin.loadMore(key)

    expect(listMock).toHaveBeenCalledTimes(2)
    expect(state.items).toEqual([])
    expect(state.page).toBe(1)
  })

  it.each([
    ['users', 'loadUsers', 'listUsers', 'userId'],
    ['invite-codes', 'loadInviteCodes', 'listInviteCodes', 'id'],
    ['food-map', 'loadFoodMapProfiles', 'listFoodMapProfiles', 'profileId'],
    ['media', 'loadMediaAssets', 'listMediaAssets', 'id'],
    ['audit-logs', 'loadAuditLogs', 'listAuditLogs', 'id'],
  ] as const)('uses the server page boundary for %s even when append contains only a duplicate', async (
    key, loadMethod, apiMethod, idField,
  ) => {
    const listMock = adminApi[apiMethod] as unknown as ReturnType<typeof vi.fn>
    listMock
      .mockResolvedValueOnce({
        items: [{ [idField]: 'a' }, { [idField]: 'b' }], page: 1, pageSize: 2, total: 3,
      })
      .mockResolvedValueOnce({
        items: [{ [idField]: 'b', marker: 'new' }], page: 2, pageSize: 2, total: 3,
      })
    const admin = useAdmin()

    await (admin[loadMethod] as () => Promise<void>)()
    expect(admin.tabs[key].hasMore).toBe(true)
    await admin.loadMore(key)
    expect(admin.tabs[key].hasMore).toBe(false)
    await admin.loadMore(key)

    expect(listMock).toHaveBeenCalledTimes(2)
  })

  it('marks normal partial pages as having more and empty pages as terminal', async () => {
    vi.mocked(adminApi.listUsers)
      .mockResolvedValueOnce({ items: [{ userId: UUID } as never], page: 1, pageSize: 1, total: 3 })
      .mockResolvedValueOnce({ items: [], page: 2, pageSize: 1, total: 3 })
    const admin = useAdmin()

    await admin.loadUsers()
    expect(admin.tabs.users.hasMore).toBe(true)
    await admin.loadMore('users')
    expect(admin.tabs.users.hasMore).toBe(false)
    await admin.loadMore('users')
    expect(adminApi.listUsers).toHaveBeenCalledTimes(2)
  })

  it.each([
    ['users', 'loadUsers', 'listUsers', 'userId'],
    ['invite-codes', 'loadInviteCodes', 'listInviteCodes', 'id'],
    ['food-map', 'loadFoodMapProfiles', 'listFoodMapProfiles', 'profileId'],
    ['media', 'loadMediaAssets', 'listMediaAssets', 'id'],
    ['audit-logs', 'loadAuditLogs', 'listAuditLogs', 'id'],
  ] as const)('deduplicates %s append results by resource id and keeps the newer record', async (
    key, loadMethod, apiMethod, idField,
  ) => {
    const listMock = adminApi[apiMethod] as unknown as ReturnType<typeof vi.fn>
    listMock
      .mockResolvedValueOnce({
        items: [{ [idField]: 'a', marker: 'old-a' }, { [idField]: 'b', marker: 'old-b' }],
        page: 1, pageSize: 2, total: 3,
      })
      .mockResolvedValueOnce({
        items: [{ [idField]: 'b', marker: 'new-b' }, { [idField]: 'c', marker: 'new-c' }],
        page: 2, pageSize: 2, total: 3,
      })
    const admin = useAdmin()

    await (admin[loadMethod] as () => Promise<void>)()
    await admin.loadMore(key)

    const state = admin.tabs[key] as { items: Array<Record<string, unknown>>; page: number; total: number }
    expect(state.items.map((item) => item[idField])).toEqual(['a', 'b', 'c'])
    expect(state.items[1]?.marker).toBe('new-b')
    expect(state.page).toBe(2)
    expect(state.total).toBe(3)
  })

  it('retains a loaded list, filters, and page when a refresh fails', async () => {
    const admin = useAdmin()
    admin.tabs.users.filters.status = 'ACTIVE'
    vi.mocked(adminApi.listUsers).mockResolvedValueOnce({
      items: [{ userId: UUID } as never], page: 3, pageSize: 20, total: 1,
    })
    await admin.loadUsers()
    admin.tabs.users.total = 1
    admin.tabs.users.page = 3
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

  it('requires a non-blank reason when rejecting a user', async () => {
    const admin = useAdmin()
    await expect(admin.reviewUser(UUID, 'REJECT', '   ')).rejects.toBeInstanceOf(AdminValidationError)
    expect(admin.mutation.error).toBe('请填写操作原因')
  })

  it.each([
    ['DISABLE', (admin: ReturnType<typeof useAdmin>) => admin.reviewUser(UUID, 'DISABLE', '   ')],
    ['invite disable', (admin: ReturnType<typeof useAdmin>) => admin.disableInviteCode(UUID, '   ')],
    ['map hide', (admin: ReturnType<typeof useAdmin>) => admin.governFoodMapProfile(UUID, 'HIDE', '   ')],
    ['media delete', (admin: ReturnType<typeof useAdmin>) => admin.deleteMediaAsset(UUID, '   ')],
  ] as const)('requires a non-blank reason for destructive %s governance actions', async (_label, operation) => {
    const admin = useAdmin()
    await expect(operation(admin)).rejects.toBeInstanceOf(AdminValidationError)
    expect(admin.mutation.error).toBe('请填写操作原因')
  })

  it('omits blank optional reasons for reversible governance actions', async () => {
    const admin = useAdmin()

    await admin.reviewUser(UUID, 'ENABLE', '   ')
    await admin.governFoodMapProfile(UUID, 'RESTORE', '   ')

    expect(adminApi.patchUser).toHaveBeenCalledWith(UUID, { action: 'ENABLE' })
    expect(adminApi.patchFoodMapProfile).toHaveBeenCalledWith(UUID, { action: 'RESTORE' })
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

  it('lets only the latest network mutation own the global error while loading tracks both', async () => {
    let rejectOlder!: (reason: Error) => void
    let rejectLatest!: (reason: Error) => void
    vi.mocked(adminApi.patchUser).mockImplementationOnce(
      () => new Promise((_, reject) => { rejectOlder = reject }),
    )
    vi.mocked(adminApi.patchMediaAsset).mockImplementationOnce(
      () => new Promise((_, reject) => { rejectLatest = reject }),
    )
    const admin = useAdmin()
    const older = admin.reviewUser(UUID, 'APPROVE')
    const latest = admin.deleteMediaAsset('22222222-2222-4222-8222-222222222222', '媒体违规')

    rejectLatest(new ApiError(40900, '最新操作失败', 409))
    await latest
    expect(admin.mutation.error).toBe('最新操作失败')
    expect(admin.mutation.loading).toBe(true)

    rejectOlder(new ApiError(50000, '旧操作失败', 500))
    await older
    expect(admin.mutation.error).toBe('最新操作失败')
    expect(admin.mutation.loading).toBe(false)
  })

  it('does not let an older failed mutation overwrite a newer successful operation', async () => {
    let rejectOlder!: (reason: Error) => void
    vi.mocked(adminApi.patchUser).mockImplementationOnce(
      () => new Promise((_, reject) => { rejectOlder = reject }),
    )
    const admin = useAdmin()
    const older = admin.reviewUser(UUID, 'APPROVE')

    await expect(admin.deleteMediaAsset('22222222-2222-4222-8222-222222222222', '媒体违规')).resolves.toBe(true)
    rejectOlder(new ApiError(50000, '旧操作失败', 500))
    await older

    expect(admin.mutation.error).toBe('')
    expect(admin.mutation.loading).toBe(false)
  })

  it('does not let a duplicate older request clear the latest mutation error', async () => {
    let rejectOlder!: (reason: Error) => void
    vi.mocked(adminApi.patchUser).mockImplementationOnce(
      () => new Promise((_, reject) => { rejectOlder = reject }),
    )
    vi.mocked(adminApi.patchMediaAsset).mockRejectedValueOnce(
      new ApiError(40900, '最新操作失败', 409),
    )
    const admin = useAdmin()
    const older = admin.reviewUser(UUID, 'APPROVE')
    await admin.deleteMediaAsset('22222222-2222-4222-8222-222222222222', '媒体违规')

    const duplicate = admin.reviewUser(UUID, 'APPROVE')
    expect(admin.mutation.error).toBe('最新操作失败')
    rejectOlder(new ApiError(50000, '旧操作失败', 500))
    await Promise.all([older, duplicate])
    expect(admin.mutation.error).toBe('最新操作失败')
  })

  it('checks duplicate create before clearing plaintext, validating, or claiming error ownership', async () => {
    let finishCreate!: (value: typeof createdInvite) => void
    vi.mocked(adminApi.createInviteCode).mockImplementationOnce(
      () => new Promise((resolve) => { finishCreate = resolve }),
    )
    vi.mocked(adminApi.patchUser).mockRejectedValueOnce(
      new ApiError(40900, '最新操作失败', 409),
    )
    const admin = useAdmin()
    const olderCreate = admin.createInviteCode({ maxUses: 1 })
    await admin.reviewUser(UUID, 'APPROVE')

    const duplicate = admin.createInviteCode({ maxUses: 0 })
    expect(adminApi.createInviteCode).toHaveBeenCalledTimes(1)
    expect(admin.mutation.error).toBe('最新操作失败')
    finishCreate(createdInvite)
    await Promise.all([olderCreate, duplicate])
    expect(admin.mutation.error).toBe('最新操作失败')
  })

  it.each([
    ['reason', (admin: ReturnType<typeof useAdmin>) => admin.reviewUser(
      '22222222-2222-4222-8222-222222222222', 'REJECT', '   ',
    )],
    ['invite create', (admin: ReturnType<typeof useAdmin>) => admin.createInviteCode({ maxUses: 0 })],
  ] as const)('makes a later %s validation error own mutation.error over an older network failure', async (
    _label, invalidOperation,
  ) => {
    let rejectOlder!: (reason: Error) => void
    vi.mocked(adminApi.patchUser).mockImplementationOnce(
      () => new Promise((_, reject) => { rejectOlder = reject }),
    )
    const admin = useAdmin()
    const older = admin.reviewUser(UUID, 'APPROVE')

    await expect(invalidOperation(admin)).rejects.toBeInstanceOf(AdminValidationError)
    const validationError = admin.mutation.error
    rejectOlder(new ApiError(50000, '旧操作失败', 500))
    await older

    expect(admin.mutation.error).toBe(validationError)
    expect(admin.mutation.error).not.toBe('旧操作失败')
  })

  it('clears an old global error only when a distinct valid network mutation starts', async () => {
    vi.mocked(adminApi.patchMediaAsset).mockRejectedValueOnce(
      new ApiError(40900, '上一次操作失败', 409),
    )
    let finishNew!: () => void
    vi.mocked(adminApi.patchUser).mockImplementationOnce(
      () => new Promise<null>((resolve) => { finishNew = () => resolve(null) }),
    )
    const admin = useAdmin()
    await admin.deleteMediaAsset(UUID, '媒体违规')
    expect(admin.mutation.error).toBe('上一次操作失败')

    const next = admin.reviewUser(UUID, 'APPROVE')
    expect(admin.mutation.error).toBe('')
    finishNew()
    await next
  })

  it('reports mutation success when the write succeeds but records a refresh failure on its tab', async () => {
    vi.mocked(adminApi.listUsers).mockRejectedValueOnce(new ApiError(50000, '刷新失败', 500))
    const admin = useAdmin()

    await expect(admin.reviewUser(UUID, 'APPROVE')).resolves.toBe(true)

    expect(admin.mutation.error).toBe('')
    expect(admin.tabs.users.error).toBe('刷新失败')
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
    finish(createdInvite as never)
    await Promise.all([first, second])

    expect(admin.lastCreatedInviteCode.value).toBe('one-time-only')
    admin.clearLastCreatedInviteCode()
    expect(admin.lastCreatedInviteCode.value).toBe('')
  })

  it.each([1, 1000])('normalizes and accepts maxUses boundary %s', async (maxUses) => {
    const admin = useAdmin()
    await admin.createInviteCode({ maxUses, expiresAt: null, note: '  校友活动  ' })
    expect(adminApi.createInviteCode).toHaveBeenCalledWith({
      maxUses,
      expiresAt: null,
      note: '校友活动',
    })
  })

  it.each([undefined, null])('defaults maxUses %s to one and normalizes a blank note', async (maxUses) => {
    const admin = useAdmin()
    await admin.createInviteCode({ maxUses, note: '   ' })
    expect(adminApi.createInviteCode).toHaveBeenCalledWith({
      maxUses: 1,
      expiresAt: null,
      note: null,
    })
  })

  it.each([0, 1001, 1.5])('rejects invalid maxUses %s before calling the API', async (maxUses) => {
    const admin = useAdmin()
    await expect(admin.createInviteCode({ maxUses })).rejects.toBeInstanceOf(AdminValidationError)
    expect(adminApi.createInviteCode).not.toHaveBeenCalled()
    expect(admin.mutation.error).toContain('使用次数')
  })

  it.each([
    'not-a-date',
    '2026-07-15',
    '2027-02-30T00:00:00Z',
    '2027-04-31T00:00:00Z',
    '2027-02-29T00:00:00Z',
    '2027-01-01T24:00:00Z',
    '2027-01-01T23:60:00Z',
    '2027-01-01T23:59:60Z',
    '2027-01-01T00:00:00+18:01',
    '2027-01-01T00:00:00+18:00:01',
    '2027-01-01T00:00:00+19:00',
    '2027-01-01T00:00:00+08:60',
    '0000-01-01T00:00:00Z',
    '+10000-01-01T00:00:00Z',
    '2026-07-14T23:59:59Z',
    '2026-07-15T00:00:00Z',
  ])('rejects an invalid or non-future expiry %s', async (expiresAt) => {
    const admin = useAdmin()
    await expect(admin.createInviteCode({ expiresAt })).rejects.toBeInstanceOf(AdminValidationError)
    expect(adminApi.createInviteCode).not.toHaveBeenCalled()
    expect(admin.mutation.error).toContain('过期时间')
  })

  it.each([
    '2027-01-01T00:00Z',
    '2027-01-01T00:00:00+01',
    '2027-01-01T00:00:00+01:30:15',
    '2027-01-01T00:00:00+18:00:00',
    '2028-02-29T00:00:00Z',
    '2027-12-31T23:59:59.123456789+18:00',
    '2027-12-31T23:59:59.1-18:00',
  ])('accepts a valid Java OffsetDateTime-compatible expiry %s', async (expiresAt) => {
    const admin = useAdmin()
    await admin.createInviteCode({ expiresAt })
    expect(adminApi.createInviteCode).toHaveBeenCalledWith({
      maxUses: 1,
      expiresAt,
      note: null,
    })
  })

  it('accepts a valid future ISO expiry and a 128-character trimmed note', async () => {
    const admin = useAdmin()
    const note = ` ${'x'.repeat(128)} `
    await admin.createInviteCode({ expiresAt: '2026-07-15T00:00:01+00:00', note })
    expect(adminApi.createInviteCode).toHaveBeenCalledWith({
      maxUses: 1,
      expiresAt: '2026-07-15T00:00:01+00:00',
      note: 'x'.repeat(128),
    })
  })

  it('rejects a trimmed note over 128 characters', async () => {
    const admin = useAdmin()
    await expect(admin.createInviteCode({ note: ` ${'x'.repeat(129)} ` }))
      .rejects.toBeInstanceOf(AdminValidationError)
    expect(adminApi.createInviteCode).not.toHaveBeenCalled()
    expect(admin.mutation.error).toContain('128')
  })

  it.each([
    [{ maxUses: 0 }, '使用次数'],
    [{ note: 'x'.repeat(129) }, '128'],
    [{ expiresAt: 'invalid-date' }, '过期时间'],
  ] as const)('clears old plaintext before rejecting invalid create payload %#', async (payload, errorText) => {
    const admin = useAdmin()
    admin.lastCreatedInviteCode.value = 'old-code'

    await expect(admin.createInviteCode(payload)).rejects.toBeInstanceOf(AdminValidationError)

    expect(admin.lastCreatedInviteCode.value).toBe('')
    expect(admin.mutation.error).toContain(errorText)
    expect(adminApi.createInviteCode).not.toHaveBeenCalled()
  })

  it('clears an old plaintext before a real create, keeps it empty on failure, and does not clear on duplicate', async () => {
    let finishCreate!: (value: typeof createdInvite) => void
    let finishRefresh!: (value: typeof emptyPage) => void
    vi.mocked(adminApi.createInviteCode).mockImplementationOnce(
      () => new Promise((resolve) => { finishCreate = resolve }),
    )
    vi.mocked(adminApi.listInviteCodes).mockImplementationOnce(
      () => new Promise((resolve) => { finishRefresh = resolve }),
    )
    const admin = useAdmin()
    admin.lastCreatedInviteCode.value = 'old-code'

    const first = admin.createInviteCode({ maxUses: 1 })
    expect(admin.lastCreatedInviteCode.value).toBe('')
    finishCreate(createdInvite)
    await Promise.resolve()
    expect(admin.lastCreatedInviteCode.value).toBe('one-time-only')

    const duplicate = admin.createInviteCode({ maxUses: 999 })
    expect(adminApi.createInviteCode).toHaveBeenCalledTimes(1)
    expect(admin.lastCreatedInviteCode.value).toBe('one-time-only')
    finishRefresh(emptyPage)
    await Promise.all([first, duplicate])

    vi.mocked(adminApi.createInviteCode).mockRejectedValueOnce(new Error('network'))
    const failed = admin.createInviteCode({ maxUses: 1 })
    expect(admin.lastCreatedInviteCode.value).toBe('')
    await expect(failed).resolves.toBe(false)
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

  it('enters an authoritative denied state on a 403 list and blocks every later admin request', async () => {
    vi.mocked(adminApi.listUsers).mockRejectedValueOnce(new ApiError(40300, '无权限', 403))
    const admin = useAdmin()
    admin.lastCreatedInviteCode.value = 'secret'
    admin.mutation.error = 'old error'
    admin.tabs.users.items = [{ userId: UUID } as never]

    await admin.loadUsers()
    await admin.loadInviteCodes()
    await admin.reviewUser(UUID, 'APPROVE')
    await admin.createInviteCode({ maxUses: 1 })

    expect(admin.accessDenied.value).toBe(true)
    expect(admin.lastCreatedInviteCode.value).toBe('')
    expect(admin.mutation).toMatchObject({ loading: false, error: '' })
    expect(admin.tabs.users.items).toEqual([])
    expect(adminApi.listInviteCodes).not.toHaveBeenCalled()
    expect(adminApi.patchUser).not.toHaveBeenCalled()
    expect(adminApi.createInviteCode).not.toHaveBeenCalled()
  })

  it.each([
    ['mutation', (admin: ReturnType<typeof useAdmin>) => {
      vi.mocked(adminApi.patchUser).mockRejectedValueOnce(new ApiError(40300, '无权限', 403))
      return admin.reviewUser(UUID, 'APPROVE')
    }],
    ['invite create', (admin: ReturnType<typeof useAdmin>) => {
      vi.mocked(adminApi.createInviteCode).mockRejectedValueOnce(new ApiError(40300, '无权限', 403))
      return admin.createInviteCode({ maxUses: 1 })
    }],
  ] as const)('enters denied state when a %s receives 403', async (_label, operation) => {
    const admin = useAdmin()
    admin.lastCreatedInviteCode.value = 'secret'

    await operation(admin)

    expect(admin.accessDenied.value).toBe(true)
    expect(admin.lastCreatedInviteCode.value).toBe('')
    expect(admin.mutation).toMatchObject({ loading: false, error: '' })
  })

  it('does not treat an ordinary 500 as an authorization denial', async () => {
    vi.mocked(adminApi.listUsers).mockRejectedValueOnce(new ApiError(50000, '服务异常', 500))
    const admin = useAdmin()

    await admin.loadUsers()

    expect(admin.accessDenied.value).toBe(false)
    expect(admin.tabs.users.error).toBe('服务异常')
  })

  it('invalidates older in-flight responses after any request receives 403', async () => {
    let finishOlder!: (value: typeof emptyPage) => void
    vi.mocked(adminApi.listUsers).mockImplementationOnce(
      () => new Promise((resolve) => { finishOlder = resolve }),
    )
    vi.mocked(adminApi.listInviteCodes).mockRejectedValueOnce(new ApiError(40300, '无权限', 403))
    const admin = useAdmin()
    const older = admin.loadUsers()

    await admin.loadInviteCodes()
    finishOlder({ items: [{ userId: UUID } as never], page: 1, pageSize: 20, total: 1 })
    await older

    expect(admin.accessDenied.value).toBe(true)
    expect(admin.tabs.users.items).toEqual([])
    expect(admin.tabs.users.loading).toBe(false)
  })

})
