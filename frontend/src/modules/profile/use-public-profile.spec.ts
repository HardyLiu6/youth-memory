import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/api', () => ({
  userApi: { getDetail: vi.fn(), revealContact: vi.fn() },
  mediaApi: { getAccessUrl: vi.fn() },
  foodMapApi: { listCities: vi.fn() },
}))

import { foodMapApi, mediaApi, userApi } from '@/api'
import { usePublicProfile } from './use-public-profile'

const USER_ID = '123e4567-e89b-42d3-a456-426614174000'
const OTHER_ID = '123e4567-e89b-42d3-a456-426614174001'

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
  cardStyle: {
    background: 'GRAIN' as const,
    backgroundAssetId: null,
    accent: 'DEFAULT' as const,
    avatarShape: 'CIRCLE' as const,
    showAvatar: true,
    showRealNameBadge: true,
    showBio: true,
    showCity: true,
    showGraduationYear: true,
    showClassName: true,
    showCurrentStatus: true,
  },
})

describe('usePublicProfile', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(foodMapApi.listCities).mockResolvedValue([])
  })

  it('loads the exact route user and resolves its private avatar', async () => {
    vi.mocked(userApi.getDetail).mockResolvedValue(profile(USER_ID))
    vi.mocked(mediaApi.getAccessUrl).mockResolvedValue({ url: 'https://signed/avatar', expiresInSeconds: 300 })
    const state = usePublicProfile()

    await state.load(USER_ID.toUpperCase())

    expect(userApi.getDetail).toHaveBeenCalledWith(USER_ID)
    expect(state.profile.value?.userId).toBe(USER_ID)
    expect(state.avatarUrl.value).toBe('https://signed/avatar')
  })

  it('is null-safe and exposes retryable load errors without fallback data', async () => {
    vi.mocked(userApi.getDetail).mockRejectedValueOnce(new Error('network')).mockResolvedValueOnce(profile(USER_ID))
    const state = usePublicProfile()

    await state.load(USER_ID)
    expect(state.profile.value).toBeNull()
    expect(state.error.value).toBe('个人资料加载失败，请稍后重试')
    await state.retry()
    expect(state.profile.value?.userId).toBe(USER_ID)
  })

  it.each(['   ', 'not-a-uuid', '123e4567-e89b-12d3-a456-42661417400'])(
    'rejects malformed or non-canonical UUID %s without calling the API',
    async (invalidId) => {
    const state = usePublicProfile()
    await state.load(invalidId)
    expect(userApi.getDetail).not.toHaveBeenCalled()
    expect(state.error.value).toBe('缺少有效的同学标识')
    },
  )

  it('rejects a detail response for another user and cannot reveal it', async () => {
    vi.mocked(userApi.getDetail).mockResolvedValue(profile(OTHER_ID))
    const state = usePublicProfile()
    await state.load(USER_ID)
    expect(state.profile.value).toBeNull()
    expect(state.error.value).toBe('个人资料身份校验失败，请稍后重试')
    await state.reveal('WECHAT')
    expect(userApi.revealContact).not.toHaveBeenCalled()
  })

  it('shows only the API reveal value and deduplicates concurrent requests', async () => {
    vi.mocked(userApi.getDetail).mockResolvedValue(profile(USER_ID))
    let finishOld!: (value: { contactType: 'WECHAT'; value: string; displaySeconds: number }) => void
    vi.mocked(userApi.revealContact)
      .mockImplementationOnce(() => new Promise((resolve) => { finishOld = resolve }))
    const state = usePublicProfile()
    await state.load(USER_ID)
    const old = state.reveal('WECHAT')
    const duplicate = state.reveal('WECHAT')
    expect(userApi.revealContact).toHaveBeenCalledTimes(1)
    finishOld({ contactType: 'WECHAT', value: 'api-old', displaySeconds: 5 })
    await Promise.all([old, duplicate])
    expect(state.revealedValue('WECHAT')).toBe('api-old')

    vi.mocked(userApi.revealContact).mockRejectedValueOnce(new Error('network'))
    await state.reveal('WECHAT')
    expect(state.revealedValue('WECHAT')).toBe('api-old')
    expect(state.revealError('WECHAT')).toBe('暂时无法查看，请稍后重试')
  })

  it('loads controlled city names independently and exposes a retry after catalog failure', async () => {
    vi.mocked(userApi.getDetail).mockResolvedValue({ ...profile(USER_ID), currentCityCode: '310100' })
    vi.mocked(foodMapApi.listCities)
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValueOnce([{ cityCode: '310100', cityName: '上海市' } as never])
    const state = usePublicProfile()
    await state.load(USER_ID)
    expect(state.cityName.value).toBe('')
    expect(state.cityError.value).toBe('城市信息暂不可用')
    await state.retryCities()
    expect(state.cityName.value).toBe('上海市')
  })

  it('finishes a successful profile load while the city catalog is still pending', async () => {
    let finishCities!: (value: never[]) => void
    vi.mocked(userApi.getDetail).mockResolvedValue({ ...profile(USER_ID), currentCityCode: '310100' })
    vi.mocked(foodMapApi.listCities).mockImplementation(() => new Promise((resolve) => { finishCities = resolve }))
    const state = usePublicProfile()
    let settled = false
    const loadingProfile = state.load(USER_ID).then(() => { settled = true })

    await Promise.resolve()
    await Promise.resolve()
    expect(state.profile.value?.userId).toBe(USER_ID)
    expect(state.loading.value).toBe(false)
    expect(settled).toBe(true)
    expect(state.cityName.value).toBe('')

    finishCities([{ cityCode: '310100', cityName: '上海市' } as never])
    await loadingProfile
    await Promise.resolve()
    expect(state.cityName.value).toBe('上海市')
  })

  it('shows a detail error without waiting for a pending city catalog', async () => {
    let finishCities!: (value: never[]) => void
    vi.mocked(userApi.getDetail).mockRejectedValue(new Error('profile down'))
    vi.mocked(foodMapApi.listCities).mockImplementation(() => new Promise((resolve) => { finishCities = resolve }))
    const state = usePublicProfile()
    let settled = false
    const loadingProfile = state.load(USER_ID).then(() => { settled = true })

    await Promise.resolve()
    await Promise.resolve()
    expect(state.error.value).toBe('个人资料加载失败，请稍后重试')
    expect(state.loading.value).toBe(false)
    expect(settled).toBe(true)

    state.cleanup()
    finishCities([{ cityCode: '310100', cityName: '不应写入' } as never])
    await loadingProfile
    await Promise.resolve()
    expect(state.cityName.value).toBe('')
  })
})
