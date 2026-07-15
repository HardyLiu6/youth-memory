import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('./request', () => ({
  ApiError: class ApiError extends Error {
    constructor(public code: number, message: string, public statusCode: number) {
      super(message)
    }
  },
  http: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
  },
}))

import { adminApi } from './admin'
import { http } from './request'

const UUID = '11111111-1111-4111-8111-111111111111'
const UUID_2 = '22222222-2222-4222-8222-222222222222'

const page = <T>(items: T[]) => ({ items, page: 1, pageSize: 20, total: items.length })

describe('adminApi', () => {
  beforeEach(() => vi.clearAllMocks())

  it('calls every user governance endpoint with exact params and encoded ids', async () => {
    vi.mocked(http.get)
      .mockResolvedValueOnce(page([]))
      .mockResolvedValueOnce({
        userId: UUID,
        realName: '林同学',
        nickname: null,
        emailMasked: 'l***@***.com',
        role: 'USER',
        accountStatus: 'PENDING',
        graduationYear: null,
        className: null,
        major: null,
        rejectionReason: null,
        createdAt: '2026-07-15T00:00:00Z',
        updatedAt: '2026-07-15T00:00:00Z',
      })
    vi.mocked(http.patch).mockResolvedValue(null)

    await adminApi.listUsers({ status: 'PENDING', page: 2, pageSize: 50 })
    await adminApi.getUser('user/1')
    await adminApi.patchUser('user/1', { action: 'APPROVE', reason: ' 资料核验通过 ' })

    expect(http.get).toHaveBeenNthCalledWith(1, '/admin/users', {
      status: 'PENDING', page: 2, pageSize: 50,
    })
    expect(http.get).toHaveBeenNthCalledWith(2, '/admin/users/user%2F1')
    expect(http.patch).toHaveBeenCalledWith('/admin/users/user%2F1', {
      action: 'APPROVE', reason: '资料核验通过',
    })
  })

  it('calls invite-code list/create/disable without leaking plaintext into list models', async () => {
    vi.mocked(http.get).mockResolvedValue(page([{
      id: UUID,
      maxUses: 3,
      usedCount: 0,
      expiresAt: null,
      disabled: false,
      disabledAt: null,
      note: null,
      createdAt: '2026-07-15T00:00:00Z',
    }]))
    vi.mocked(http.post).mockResolvedValue({
      id: UUID,
      plaintext: 'one-time-code',
      maxUses: 3,
      expiresAt: null,
      createdAt: '2026-07-15T00:00:00Z',
    })
    vi.mocked(http.patch).mockResolvedValue(null)

    const listed = await adminApi.listInviteCodes({ disabled: false, page: 1, pageSize: 20 })
    const created = await adminApi.createInviteCode({ maxUses: 3, expiresAt: null, note: null })
    await adminApi.disableInviteCode('invite/1', { action: 'DISABLE', reason: ' 已失效 ' })

    expect(http.get).toHaveBeenCalledWith('/admin/invite-codes', {
      disabled: false, page: 1, pageSize: 20,
    })
    expect(http.post).toHaveBeenCalledWith('/admin/invite-codes', {
      maxUses: 3, expiresAt: null, note: null,
    })
    expect(http.patch).toHaveBeenCalledWith('/admin/invite-codes/invite%2F1', {
      action: 'DISABLE', reason: '已失效',
    })
    expect(listed.items[0]).not.toHaveProperty('plaintext')
    expect(created.plaintext).toBe('one-time-code')
  })

  it('calls map, media, and audit governance endpoints with exact filters', async () => {
    vi.mocked(http.get).mockResolvedValue(page([]))
    vi.mocked(http.patch).mockResolvedValue(null)

    await adminApi.listFoodMapProfiles({ moderationStatus: 'HIDDEN', page: 1, pageSize: 20 })
    await adminApi.patchFoodMapProfile('profile/1', { action: 'RESTORE' })
    await adminApi.listMediaAssets({ status: 'ACTIVE', purpose: 'AVATAR', page: 3, pageSize: 10 })
    await adminApi.patchMediaAsset('asset/1', { action: 'DELETE', reason: '违规图片' })
    await adminApi.listAuditLogs({
      targetType: 'USER', targetId: UUID_2, action: 'DISABLE', page: 1, pageSize: 20,
    })

    expect(http.get).toHaveBeenNthCalledWith(1, '/admin/food-map-profiles', {
      moderationStatus: 'HIDDEN', page: 1, pageSize: 20,
    })
    expect(http.patch).toHaveBeenNthCalledWith(1, '/admin/food-map-profiles/profile%2F1', {
      action: 'RESTORE',
    })
    expect(http.get).toHaveBeenNthCalledWith(2, '/admin/media-assets', {
      status: 'ACTIVE', purpose: 'AVATAR', page: 3, pageSize: 10,
    })
    expect(http.patch).toHaveBeenNthCalledWith(2, '/admin/media-assets/asset%2F1', {
      action: 'DELETE', reason: '违规图片',
    })
    expect(http.get).toHaveBeenNthCalledWith(3, '/admin/audit-logs', {
      targetType: 'USER', targetId: UUID_2, action: 'DISABLE', page: 1, pageSize: 20,
    })
  })

  it('omits blank optional query filters and clamps pagination before transport', async () => {
    vi.mocked(http.get).mockResolvedValue(page([]))

    await adminApi.listUsers({ status: '', page: 0, pageSize: 999 })
    await adminApi.listMediaAssets({ status: '', purpose: '', page: -2, pageSize: 0 })

    expect(http.get).toHaveBeenNthCalledWith(1, '/admin/users', { page: 1, pageSize: 50 })
    expect(http.get).toHaveBeenNthCalledWith(2, '/admin/media-assets', { page: 1, pageSize: 20 })
  })

  it('rejects malformed successful pages and critical enum/id fields', async () => {
    vi.mocked(http.get)
      .mockResolvedValueOnce({ items: [], page: 0, pageSize: 20, total: 0 })
      .mockResolvedValueOnce(page([{
        userId: 'not-a-uuid',
        realName: '林同学',
        nickname: null,
        emailMasked: 'l***@***.com',
        role: 'ROOT',
        accountStatus: 'PENDING',
        graduationYear: null,
        className: null,
        major: null,
        rejectionReason: null,
        createdAt: '2026-07-15T00:00:00Z',
        updatedAt: '2026-07-15T00:00:00Z',
      }]))

    await expect(adminApi.listUsers({})).rejects.toThrow('响应异常')
    await expect(adminApi.listUsers({})).rejects.toThrow('响应异常')
  })

  it('rejects a malformed one-time invite response without returning partial plaintext', async () => {
    vi.mocked(http.post).mockResolvedValue({
      id: UUID,
      plaintext: '',
      maxUses: 1,
      expiresAt: null,
      createdAt: '2026-07-15T00:00:00Z',
    })

    await expect(adminApi.createInviteCode({ maxUses: 1 })).rejects.toThrow('响应异常')
  })
})
