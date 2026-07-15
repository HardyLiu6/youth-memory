import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/api', () => ({
  userApi: { getDetail: vi.fn(), revealContact: vi.fn() },
  mediaApi: { getAccessUrl: vi.fn() },
}))

import { mediaApi, userApi } from '@/api'
import { usePublicProfile } from './use-public-profile'

const profile = (userId: string) => ({
  userId,
  nickname: null,
  realName: null,
  className: null,
  major: null,
  graduationYear: null,
  currentCityCode: null,
  currentStatus: null,
  bio: null,
  avatarAssetId: 'avatar-1',
  contacts: [{ type: 'WECHAT' as const, maskedValue: 'wx_****', visibleToActiveUsers: true }],
})

describe('usePublicProfile', () => {
  beforeEach(() => vi.clearAllMocks())

  it('loads the exact route user and resolves its private avatar', async () => {
    vi.mocked(userApi.getDetail).mockResolvedValue(profile('user/1'))
    vi.mocked(mediaApi.getAccessUrl).mockResolvedValue({ url: 'https://signed/avatar', expiresInSeconds: 300 })
    const state = usePublicProfile()

    await state.load('user/1')

    expect(userApi.getDetail).toHaveBeenCalledWith('user/1')
    expect(state.profile.value?.userId).toBe('user/1')
    expect(state.avatarUrl.value).toBe('https://signed/avatar')
  })

  it('is null-safe and exposes retryable load errors without fallback data', async () => {
    vi.mocked(userApi.getDetail).mockRejectedValueOnce(new Error('network')).mockResolvedValueOnce(profile('u1'))
    const state = usePublicProfile()

    await state.load('u1')
    expect(state.profile.value).toBeNull()
    expect(state.error.value).toBe('个人资料加载失败，请稍后重试')
    await state.retry()
    expect(state.profile.value?.userId).toBe('u1')
  })

  it('rejects an empty route id without calling the API', async () => {
    const state = usePublicProfile()
    await state.load('   ')
    expect(userApi.getDetail).not.toHaveBeenCalled()
    expect(state.error.value).toBe('缺少有效的同学标识')
  })

  it('shows only the API reveal value and ignores an older response', async () => {
    vi.mocked(userApi.getDetail).mockResolvedValue(profile('u1'))
    let finishOld!: (value: { contactType: 'WECHAT'; value: string; displaySeconds: number }) => void
    vi.mocked(userApi.revealContact)
      .mockImplementationOnce(() => new Promise((resolve) => { finishOld = resolve }))
      .mockResolvedValueOnce({ contactType: 'WECHAT', value: 'api-new', displaySeconds: 5 })
    const state = usePublicProfile()
    await state.load('u1')
    const old = state.reveal('WECHAT')
    await state.reveal('WECHAT')
    finishOld({ contactType: 'WECHAT', value: 'api-old', displaySeconds: 5 })
    await old
    expect(state.revealedValue('WECHAT')).toBe('api-new')

    vi.mocked(userApi.revealContact).mockRejectedValueOnce(new Error('network'))
    await state.reveal('WECHAT')
    expect(state.revealedValue('WECHAT')).toBe('api-new')
    expect(state.revealError('WECHAT')).toBe('暂时无法查看，请稍后重试')
  })
})
