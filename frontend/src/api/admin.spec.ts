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

  it('accepts and forwards the dedicated profile-card background purpose', async () => {
    vi.mocked(http.get).mockResolvedValue(page([{
      id: UUID,
      ownerId: UUID_2,
      purpose: 'PROFILE_CARD_BACKGROUND',
      status: 'ACTIVE',
      contentType: 'image/webp',
      sizeBytes: 2048,
      width: 1200,
      height: 800,
      createdAt: '2026-07-15T00:00:00Z',
      updatedAt: '2026-07-15T00:00:00Z',
    }]))

    const result = await adminApi.listMediaAssets({ purpose: 'PROFILE_CARD_BACKGROUND' })

    expect(http.get).toHaveBeenCalledWith('/admin/media-assets', {
      purpose: 'PROFILE_CARD_BACKGROUND', page: 1, pageSize: 20,
    })
    expect(result.items[0]?.purpose).toBe('PROFILE_CARD_BACKGROUND')
  })

  it('accepts an empty optional map message returned by the backend contract', async () => {
    vi.mocked(http.get).mockResolvedValue(page([{
      profileId: UUID,
      userId: UUID_2,
      nickname: '林同学',
      cityCode: '110100',
      cityName: '北京市',
      availabilityStatus: 'OPEN_TO_MEET',
      message: '',
      visible: true,
      moderationStatus: 'NORMAL',
      hiddenAt: null,
      updatedAt: '2026-07-15T00:00:00Z',
    }]))

    await expect(adminApi.listFoodMapProfiles({})).resolves.toMatchObject({
      items: [{ message: '' }],
    })
  })

  it('still rejects non-string optional text and empty required map text', async () => {
    const validProfile = {
      profileId: UUID,
      userId: UUID_2,
      nickname: '林同学',
      cityCode: '110100',
      cityName: '北京市',
      availabilityStatus: 'OPEN_TO_MEET',
      message: null,
      visible: true,
      moderationStatus: 'NORMAL',
      hiddenAt: null,
      updatedAt: '2026-07-15T00:00:00Z',
    }
    vi.mocked(http.get)
      .mockResolvedValueOnce(page([{ ...validProfile, message: 42 }]))
      .mockResolvedValueOnce(page([{ ...validProfile, cityName: '' }]))

    await expect(adminApi.listFoodMapProfiles({})).rejects.toThrow('响应异常')
    await expect(adminApi.listFoodMapProfiles({})).rejects.toThrow('响应异常')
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

  it.each([
    ['user.createdAt', 'get', {
      userId: UUID, realName: '林同学', nickname: null, emailMasked: 'l***@***.com',
      role: 'USER', accountStatus: 'ACTIVE', graduationYear: null, className: null,
      major: null, rejectionReason: null, createdAt: 'not-a-time', updatedAt: '2026-07-15T00:00:00Z',
    }, () => adminApi.getUser(UUID)],
    ['user.updatedAt', 'get', {
      userId: UUID, realName: '林同学', nickname: null, emailMasked: 'l***@***.com',
      role: 'USER', accountStatus: 'ACTIVE', graduationYear: null, className: null,
      major: null, rejectionReason: null, createdAt: '2026-07-15T00:00:00Z', updatedAt: '2026-02-30T00:00:00Z',
    }, () => adminApi.getUser(UUID)],
    ...(['expiresAt', 'disabledAt', 'createdAt'] as const).map((field) => [
      `invite.${field}`, 'get', page([{
        id: UUID, maxUses: 1, usedCount: 0, expiresAt: null, disabled: false,
        disabledAt: null, note: null, createdAt: '2026-07-15T00:00:00Z', [field]: 'not-a-time',
      }]), () => adminApi.listInviteCodes({}),
    ]),
    ...(['hiddenAt', 'updatedAt'] as const).map((field) => [
      `food.${field}`, 'get', page([{
        profileId: UUID, userId: UUID_2, nickname: null, cityCode: '110100', cityName: '北京市',
        availabilityStatus: 'OPEN_TO_MEET', message: null, visible: true, moderationStatus: 'NORMAL',
        hiddenAt: null, updatedAt: '2026-07-15T00:00:00Z', [field]: 'not-a-time',
      }]), () => adminApi.listFoodMapProfiles({}),
    ]),
    ...(['createdAt', 'updatedAt'] as const).map((field) => [
      `media.${field}`, 'get', page([{
        id: UUID, ownerId: UUID_2, purpose: 'AVATAR', status: 'ACTIVE', contentType: 'image/png',
        sizeBytes: null, width: null, height: null, createdAt: '2026-07-15T00:00:00Z',
        updatedAt: '2026-07-15T00:00:00Z', [field]: 'not-a-time',
      }]), () => adminApi.listMediaAssets({}),
    ]),
    ['audit.createdAt', 'get', page([{
      id: UUID, actorId: UUID_2, actorIp: null, targetType: 'USER', targetId: UUID,
      action: 'DISABLE', reasonSummary: null, createdAt: 'not-a-time',
    }]), () => adminApi.listAuditLogs({})],
    ...(['expiresAt', 'createdAt'] as const).map((field) => [
      `create.${field}`, 'post', {
        id: UUID, plaintext: 'one-time-code', maxUses: 1, expiresAt: null,
        createdAt: '2026-07-15T00:00:00Z', [field]: 'not-a-time',
      }, () => adminApi.createInviteCode({ maxUses: 1 }),
    ]),
  ] as Array<[string, 'get' | 'post', unknown, () => Promise<unknown>]>)('rejects malformed %s OffsetDateTime', async (
    _label, transport, response, request,
  ) => {
    vi.mocked(http[transport]).mockResolvedValueOnce(response as never)
    await expect(request()).rejects.toThrow('响应异常')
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
