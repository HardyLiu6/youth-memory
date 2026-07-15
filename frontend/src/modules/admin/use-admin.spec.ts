import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'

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
const useAdminSource = readFileSync('src/modules/admin/use-admin.ts', 'utf8')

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
      items: [{ userId: UUID } as never], page: 1, pageSize: 20, total: 2,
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
    expect(admin.tabs.users.error).toBeTruthy()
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
    const state = admin.tabs[key] as { items: unknown[]; total: number; page: number; loaded: boolean }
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

  it('requires a non-blank reason only when rejecting a user', async () => {
    const admin = useAdmin()
    await expect(admin.reviewUser(UUID, 'REJECT', '   ')).rejects.toBeInstanceOf(AdminValidationError)
    expect(admin.mutation.error).toBe('请填写操作原因')
  })

  it('omits blank optional reasons for disable, map governance, and media delete', async () => {
    const admin = useAdmin()

    await admin.reviewUser(UUID, 'DISABLE', '   ')
    await admin.disableInviteCode(UUID, '   ')
    await admin.governFoodMapProfile(UUID, 'HIDE', '   ')
    await admin.governFoodMapProfile(UUID, 'RESTORE', '   ')
    await admin.deleteMediaAsset(UUID, '   ')

    expect(adminApi.patchUser).toHaveBeenCalledWith(UUID, { action: 'DISABLE' })
    expect(adminApi.disableInviteCode).toHaveBeenCalledWith(UUID, { action: 'DISABLE' })
    expect(adminApi.patchFoodMapProfile).toHaveBeenNthCalledWith(1, UUID, { action: 'HIDE' })
    expect(adminApi.patchFoodMapProfile).toHaveBeenNthCalledWith(2, UUID, { action: 'RESTORE' })
    expect(adminApi.patchMediaAsset).toHaveBeenCalledWith(UUID, { action: 'DELETE' })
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
    const latest = admin.deleteMediaAsset('22222222-2222-4222-8222-222222222222')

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

    await expect(admin.deleteMediaAsset('22222222-2222-4222-8222-222222222222')).resolves.toBe(true)
    rejectOlder(new ApiError(50000, '旧操作失败', 500))
    await older

    expect(admin.mutation.error).toBe('')
    expect(admin.mutation.loading).toBe(false)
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

  it('extracts one-time plaintext before starting refresh and never awaits with the response object in scope', () => {
    expect(useAdminSource).not.toMatch(/\.then\(async\s*\(created\)/)
    expect(useAdminSource).not.toMatch(/await\s+loadInviteCodes\(\)/)
    expect(useAdminSource).toMatch(/const\s+plaintext\s*=\s*created\.plaintext/)
  })
})
