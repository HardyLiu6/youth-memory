import { beforeEach, describe, expect, it, vi } from 'vitest'
import { foodMapApi, mediaApi, userApi } from '@/api'
import type { PublicFoodMapProfile, PublicUserProfile } from '@/types'
import { usePublicProfile } from './use-public-profile'

vi.mock('@/api', () => ({
  userApi: { getDetail: vi.fn(), revealContact: vi.fn() },
  mediaApi: { getAccessUrl: vi.fn() },
  foodMapApi: { listCities: vi.fn(), getPublicMember: vi.fn() },
}))

const USER_ID = '123e4567-e89b-42d3-a456-426614174000'
const OTHER_ID = '123e4567-e89b-42d3-a456-426614174001'
const BACKGROUND_ID = '123e4567-e89b-42d3-a456-426614174099'

function profile(userId = USER_ID, patch: Partial<PublicUserProfile> = {}): PublicUserProfile {
  return {
    userId,
    nickname: '拾光同学',
    realName: '周同学',
    className: '计算机 2 班',
    major: '计算机科学与技术',
    graduationYear: 2026,
    currentCityCode: '110100',
    currentStatus: 'POSTGRADUATE',
    bio: '在北京继续学习，也期待和老同学再见。',
    avatarAssetId: null,
    contacts: [{ type: 'WECHAT', maskedValue: 'wx_****', visibleToActiveUsers: true }],
    cardStyle: {
      background: 'GRAIN',
      backgroundAssetId: null,
      accent: 'DEFAULT',
      avatarShape: 'CIRCLE',
      showAvatar: true,
      showRealNameBadge: true,
      showBio: true,
      showCity: true,
      showGraduationYear: true,
      showClassName: true,
      showCurrentStatus: true,
    },
    ...patch,
  }
}

function foodMap(userId = USER_ID): PublicFoodMapProfile {
  return {
    userId,
    nickname: '拾光同学',
    avatarAssetId: null,
    cityCode: '110100',
    districtCode: '110108',
    locationPrecision: 'DISTRICT',
    locationLat: null,
    locationLng: null,
    locationText: '海淀区',
    availabilityStatus: 'OPEN_TO_MEET',
    foodTags: ['COFFEE', 'CANTEEN_MEMORY'],
    message: '周末有空，一起喝杯咖啡。',
    updatedAt: '2026-08-06T12:00:00+08:00',
  }
}

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((done, fail) => {
    resolve = done
    reject = fail
  })
  return { promise, resolve, reject }
}

async function flushMicrotasks() {
  await Promise.resolve()
  await Promise.resolve()
  await Promise.resolve()
}

describe('usePublicProfile', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(foodMapApi.listCities).mockResolvedValue([
      { cityCode: '110100', cityName: '北京市' } as never,
    ])
    vi.mocked(userApi.getDetail).mockResolvedValue(profile())
    vi.mocked(foodMapApi.getPublicMember).mockResolvedValue(foodMap())
  })

  it('starts user and food requests in parallel and renders profile success while food is pending', async () => {
    const pendingProfile = deferred<PublicUserProfile>()
    const pendingFood = deferred<PublicFoodMapProfile>()
    vi.mocked(userApi.getDetail).mockReturnValue(pendingProfile.promise)
    vi.mocked(foodMapApi.getPublicMember).mockReturnValue(pendingFood.promise)
    const state = usePublicProfile()

    const loading = state.load(USER_ID.toUpperCase())

    expect(userApi.getDetail).toHaveBeenCalledWith(USER_ID)
    expect(foodMapApi.getPublicMember).toHaveBeenCalledWith(USER_ID)
    expect(state.profileLoading.value).toBe(true)
    expect(state.foodMapLoading.value).toBe(true)

    pendingProfile.resolve(profile())
    await flushMicrotasks()
    expect(state.profile.value).toEqual(profile())
    expect(state.profileLoading.value).toBe(false)
    expect(state.foodMapLoading.value).toBe(true)

    pendingFood.reject(new Error('food down'))
    await loading
    expect(state.profile.value).toEqual(profile())
    expect(state.foodMap.value).toBeNull()
    expect(state.foodMapError.value).toBe('蹭饭资料暂时无法加载')
  })

  it('keeps food success when profile fails and retries only the failed profile domain', async () => {
    vi.mocked(userApi.getDetail)
      .mockRejectedValueOnce(new Error('profile down'))
      .mockResolvedValueOnce(profile())
    const state = usePublicProfile()

    await state.load(USER_ID)
    expect(state.profileError.value).toBe('个人资料加载失败，请稍后重试')
    expect(state.foodMap.value).toEqual(foodMap())
    vi.mocked(foodMapApi.getPublicMember).mockClear()

    await state.retryProfile()
    expect(state.profile.value).toEqual(profile())
    expect(state.profileError.value).toBe('')
    expect(foodMapApi.getPublicMember).not.toHaveBeenCalled()
  })

  it('treats a food 404 as private or empty and retries it independently', async () => {
    vi.mocked(foodMapApi.getPublicMember)
      .mockRejectedValueOnce({ statusCode: 404 })
      .mockResolvedValueOnce(foodMap())
    const state = usePublicProfile()

    await state.load(USER_ID)
    expect(state.foodMap.value).toBeNull()
    expect(state.foodMapEmpty.value).toBe(true)
    expect(state.foodMapError.value).toBe('')
    vi.mocked(userApi.getDetail).mockClear()

    await state.retryFoodMap()
    expect(state.foodMap.value).toEqual(foodMap())
    expect(state.foodMapEmpty.value).toBe(false)
    expect(userApi.getDetail).not.toHaveBeenCalled()
  })

  it('keeps the server card style when its custom background link fails and can retry the link alone', async () => {
    const custom = profile(USER_ID, {
      cardStyle: { ...profile().cardStyle, background: 'CUSTOM', backgroundAssetId: BACKGROUND_ID },
    })
    vi.mocked(userApi.getDetail).mockResolvedValue(custom)
    vi.mocked(mediaApi.getAccessUrl)
      .mockRejectedValueOnce(new Error('link down'))
      .mockResolvedValueOnce({ url: 'https://media.example/card', expiresInSeconds: 300 })
    const state = usePublicProfile()

    await state.load(USER_ID)
    await flushMicrotasks()
    expect(state.profile.value?.cardStyle).toEqual(custom.cardStyle)
    expect(state.backgroundUrl.value).toBe('')
    expect(state.backgroundError.value).toBe('名片背景暂时无法加载')
    vi.mocked(userApi.getDetail).mockClear()

    await state.retryBackground()
    expect(state.backgroundUrl.value).toBe('https://media.example/card')
    expect(state.backgroundError.value).toBe('')
    expect(userApi.getDetail).not.toHaveBeenCalled()
  })

  it('finishes profile success while a custom background link remains pending', async () => {
    const pendingBackground = deferred<{ url: string; expiresInSeconds: number }>()
    vi.mocked(userApi.getDetail).mockResolvedValue(profile(USER_ID, {
      cardStyle: { ...profile().cardStyle, background: 'CUSTOM', backgroundAssetId: BACKGROUND_ID },
    }))
    vi.mocked(mediaApi.getAccessUrl).mockReturnValue(pendingBackground.promise)
    const state = usePublicProfile()

    await state.load(USER_ID)

    expect(state.profile.value?.userId).toBe(USER_ID)
    expect(state.profileLoading.value).toBe(false)
    expect(state.backgroundLoading.value).toBe(true)
    pendingBackground.resolve({ url: 'https://media.example/card', expiresInSeconds: 300 })
    await flushMicrotasks()
    expect(state.backgroundUrl.value).toBe('https://media.example/card')
    expect(state.backgroundLoading.value).toBe(false)
  })

  it('refreshes a background before expiry, clears an expired URL, and recovers without leaking timers', async () => {
    vi.useFakeTimers()
    const recovery = deferred<{ url: string; expiresInSeconds: number }>()
    vi.mocked(userApi.getDetail).mockResolvedValue(profile(USER_ID, {
      cardStyle: { ...profile().cardStyle, background: 'CUSTOM', backgroundAssetId: BACKGROUND_ID },
    }))
    vi.mocked(mediaApi.getAccessUrl)
      .mockResolvedValueOnce({ url: 'https://media.example/first', expiresInSeconds: 5 })
      .mockRejectedValueOnce(new Error('refresh down'))
      .mockReturnValueOnce(recovery.promise)
    const state = usePublicProfile()

    await state.load(USER_ID)
    await flushMicrotasks()
    expect(state.backgroundUrl.value).toBe('https://media.example/first')

    await vi.advanceTimersByTimeAsync(1_000)
    expect(mediaApi.getAccessUrl).toHaveBeenCalledTimes(2)
    expect(state.backgroundUrl.value).toBe('https://media.example/first')
    expect(state.backgroundError.value).toBe('名片背景暂时无法加载')

    await vi.advanceTimersByTimeAsync(4_000)
    expect(mediaApi.getAccessUrl).toHaveBeenCalledTimes(3)
    expect(state.backgroundUrl.value).toBe('')

    recovery.resolve({ url: 'https://media.example/recovered', expiresInSeconds: 60 })
    await flushMicrotasks()
    expect(state.backgroundUrl.value).toBe('https://media.example/recovered')
    expect(state.backgroundError.value).toBe('')

    state.cleanup()
    await vi.advanceTimersByTimeAsync(60_000)
    expect(mediaApi.getAccessUrl).toHaveBeenCalledTimes(3)
    vi.useRealTimers()
  })

  it('ignores every late resource result after a route change', async () => {
    const oldProfile = deferred<PublicUserProfile>()
    const oldFood = deferred<PublicFoodMapProfile>()
    const oldBackground = deferred<{ url: string; expiresInSeconds: number }>()
    vi.mocked(userApi.getDetail)
      .mockReturnValueOnce(oldProfile.promise)
      .mockResolvedValueOnce(profile(OTHER_ID))
    vi.mocked(foodMapApi.getPublicMember)
      .mockReturnValueOnce(oldFood.promise)
      .mockResolvedValueOnce(foodMap(OTHER_ID))
    vi.mocked(mediaApi.getAccessUrl).mockReturnValue(oldBackground.promise)
    const state = usePublicProfile()

    const first = state.load(USER_ID)
    oldProfile.resolve(profile(USER_ID, {
      cardStyle: { ...profile().cardStyle, background: 'CUSTOM', backgroundAssetId: BACKGROUND_ID },
    }))
    await flushMicrotasks()
    expect(mediaApi.getAccessUrl).toHaveBeenCalledWith(BACKGROUND_ID)

    await state.load(OTHER_ID)
    oldFood.resolve(foodMap(USER_ID))
    oldBackground.resolve({ url: 'https://media.example/late', expiresInSeconds: 300 })
    await first
    await flushMicrotasks()

    expect(state.profile.value?.userId).toBe(OTHER_ID)
    expect(state.foodMap.value?.userId).toBe(OTHER_ID)
    expect(state.backgroundUrl.value).toBe('')
  })

  it('drops late results after cleanup and clears loading state', async () => {
    const pendingProfile = deferred<PublicUserProfile>()
    const pendingFood = deferred<PublicFoodMapProfile>()
    vi.mocked(userApi.getDetail).mockReturnValue(pendingProfile.promise)
    vi.mocked(foodMapApi.getPublicMember).mockReturnValue(pendingFood.promise)
    const state = usePublicProfile()

    const loading = state.load(USER_ID)
    state.cleanup()
    pendingProfile.resolve(profile())
    pendingFood.resolve(foodMap())
    await loading

    expect(state.profile.value).toBeNull()
    expect(state.foodMap.value).toBeNull()
    expect(state.profileLoading.value).toBe(false)
    expect(state.foodMapLoading.value).toBe(false)
  })

  it('rejects mismatched identities for either resource', async () => {
    vi.mocked(userApi.getDetail).mockResolvedValue(profile(OTHER_ID))
    vi.mocked(foodMapApi.getPublicMember).mockResolvedValue(foodMap(OTHER_ID))
    const state = usePublicProfile()

    await state.load(USER_ID)

    expect(state.profile.value).toBeNull()
    expect(state.profileError.value).toBe('个人资料身份校验失败，请稍后重试')
    expect(state.foodMap.value).toBeNull()
    expect(state.foodMapError.value).toBe('蹭饭资料身份校验失败，请稍后重试')
  })

  it.each(['   ', 'not-a-uuid', '123e4567-e89b-12d3-a456-42661417400'])(
    'rejects malformed or non-canonical UUID %s without calling APIs',
    async (invalidId) => {
      const state = usePublicProfile()
      await state.load(invalidId)
      expect(userApi.getDetail).not.toHaveBeenCalled()
      expect(foodMapApi.getPublicMember).not.toHaveBeenCalled()
      expect(state.profileError.value).toBe('缺少有效的同学标识')
    },
  )

  it('resolves private avatars and keeps reveal values scoped to the active user', async () => {
    vi.mocked(userApi.getDetail).mockResolvedValue(profile(USER_ID, { avatarAssetId: BACKGROUND_ID }))
    vi.mocked(mediaApi.getAccessUrl).mockResolvedValue({
      url: 'https://media.example/avatar', expiresInSeconds: 300,
    })
    vi.mocked(userApi.revealContact).mockResolvedValue({
      contactType: 'WECHAT', value: 'api-value', displaySeconds: 5,
    })
    const state = usePublicProfile()

    await state.load(USER_ID)
    await state.reveal('WECHAT')
    await flushMicrotasks()

    expect(state.avatarUrl.value).toBe('https://media.example/avatar')
    expect(state.revealedValue('WECHAT')).toBe('api-value')
  })

  it('loads controlled city names independently and exposes a retry after catalog failure', async () => {
    vi.mocked(foodMapApi.listCities)
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValueOnce([{ cityCode: '110100', cityName: '北京市' } as never])
    const state = usePublicProfile()

    await state.load(USER_ID)
    expect(state.cityName.value).toBe('')
    expect(state.cityError.value).toBe('城市信息暂不可用')
    await state.retryCities()
    expect(state.cityName.value).toBe('北京市')
  })
})
