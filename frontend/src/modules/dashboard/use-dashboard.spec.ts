import { describe, expect, it, vi } from 'vitest'
import type {
  CityCatalogItem,
  FoodMapOptions,
  MemberActivity,
  MyFoodMapProfile,
  MyProfile,
  PageData,
  UpdateFoodMapProfilePayload,
} from '@/types'
import { useDashboard } from './use-dashboard'

const profile: MyProfile = {
  nickname: '林同学',
  realName: '林同学',
  className: '计算机 2 班',
  major: '计算机科学',
  graduationYear: 2026,
  currentCityCode: '310100',
  currentStatus: 'WORKING',
  bio: null,
  avatarAssetId: null,
  directoryVisible: true,
  showRealName: true,
  showAvatar: true,
  contacts: [{ type: 'WECHAT', maskedValue: 'lin****26', visibleToActiveUsers: true }],
  cardStyle: {
    background: 'GRAIN', backgroundAssetId: null, accent: 'DEFAULT', avatarShape: 'CIRCLE',
    showAvatar: true, showRealNameBadge: true, showBio: true, showCity: true,
    showGraduationYear: true, showClassName: true, showCurrentStatus: true,
  },
}

const mapProfile: MyFoodMapProfile = {
  cityCode: '310100',
  districtCode: null,
  locationLat: null,
  locationLng: null,
  locationText: null,
  locationPrecision: 'CITY',
  availabilityStatus: 'OPEN_TO_MEET',
  foodTags: ['COFFEE'],
  message: '周末可约',
  visible: true,
  moderationStatus: 'NORMAL',
  privacyPolicyVersion: '2026-07',
  privacyConfirmedAt: '2026-07-01T00:00:00Z',
  updatedAt: '2026-07-29T00:00:00Z',
}

const cities: CityCatalogItem[] = [{
  cityCode: '310100',
  cityName: '上海市',
  provinceName: '上海市',
  provinceAdcode: '310000',
  cityAdcode: '310100',
  longitude: 121.47,
  latitude: 31.23,
}]

const options: FoodMapOptions = {
  availabilityStatuses: ['OPEN_TO_MEET', 'LIMITED_AVAILABILITY', 'PASSING_BY'],
  foodTags: ['COFFEE'],
  privacyPolicyVersion: '2026-07',
  privacyPolicyText: '只展示你主动选择的信息。',
}

const activities: PageData<MemberActivity> = {
  items: [{
    id: 'a1',
    activityType: 'FOOD_MAP_JOINED',
    actorDisplayName: '周同学',
    cityName: '上海市',
    availabilityStatus: 'OPEN_TO_MEET',
    createdAt: '2026-07-29T08:00:00Z',
  }],
  page: 1,
  pageSize: 4,
  total: 1,
}

function dependencies(overrides: Record<string, unknown> = {}) {
  return {
    getProfile: vi.fn(async () => profile),
    getMapProfile: vi.fn(async () => mapProfile),
    listCities: vi.fn(async () => cities),
    getMapOptions: vi.fn(async () => options),
    listActivities: vi.fn(async () => activities),
    listMembers: vi.fn(async () => ({ items: [], page: 1, pageSize: 4, total: 0 })),
    updateVisibility: vi.fn(async () => ({ ...mapProfile, visible: false })),
    updateMapProfile: vi.fn(async () => mapProfile),
    ...overrides,
  }
}

describe('useDashboard', () => {
  it('loads independent real sections and requests same-city members excluding self', async () => {
    const deps = dependencies()
    const dashboard = useDashboard(deps)

    await dashboard.load()

    expect(deps.listMembers).toHaveBeenCalledWith('310100', {
      page: 1,
      pageSize: 4,
      excludeSelf: true,
    })
    expect(dashboard.displayName.value).toBe('林同学')
    expect(dashboard.profileCityCode.value).toBe('310100')
    expect(dashboard.profileCityName.value).toBe('上海市')
    expect(dashboard.mapCityCode.value).toBe('310100')
    expect(dashboard.mapCityName.value).toBe('上海市')
    expect(dashboard.memberTotal.value).toBe(0)
    expect(dashboard.activities.value).toHaveLength(1)
  })

  it('keeps the welcome city separate from the food-map city and queries members by map city', async () => {
    const twoCities: CityCatalogItem[] = [
      { ...cities[0], cityCode: '110100', cityName: '北京市', cityAdcode: '110100' },
      cities[0],
    ]
    const deps = dependencies({
      getProfile: vi.fn(async () => ({ ...profile, currentCityCode: '110100' })),
      listCities: vi.fn(async () => twoCities),
    })
    const dashboard = useDashboard(deps)

    await dashboard.load()

    expect(dashboard.profileCityName.value).toBe('北京市')
    expect(dashboard.mapCityName.value).toBe('上海市')
    expect(deps.listMembers).toHaveBeenCalledWith('310100', {
      page: 1,
      pageSize: 4,
      excludeSelf: true,
    })
  })

  it('keeps members pending until profile and map dependencies resolve', async () => {
    let resolveMap: ((value: MyFoodMapProfile) => void) | undefined
    const dashboard = useDashboard(dependencies({
      getMapProfile: vi.fn(() => new Promise<MyFoodMapProfile>((resolve) => {
        resolveMap = resolve
      })),
    }))

    const loading = dashboard.load()
    await Promise.resolve()

    expect(dashboard.membersLoading.value).toBe(true)
    expect(dashboard.members.value).toEqual([])
    resolveMap?.(mapProfile)
    await loading
    expect(dashboard.membersLoading.value).toBe(false)
  })

  it('starts members after profile, map, and cities without waiting for options or activities', async () => {
    let resolveOptions: ((value: FoodMapOptions) => void) | undefined
    let resolveActivities: ((value: PageData<MemberActivity>) => void) | undefined
    const listMembers = vi.fn(async () => ({ items: [], page: 1, pageSize: 4, total: 0 }))
    const dashboard = useDashboard(dependencies({
      getMapOptions: vi.fn(() => new Promise<FoodMapOptions>((resolve) => {
        resolveOptions = resolve
      })),
      listActivities: vi.fn(() => new Promise<PageData<MemberActivity>>((resolve) => {
        resolveActivities = resolve
      })),
      listMembers,
    }))

    const loading = dashboard.load()
    await vi.waitFor(() => expect(listMembers).toHaveBeenCalledOnce())

    resolveOptions?.(options)
    resolveActivities?.(activities)
    await loading
  })

  it('keeps unrelated sections successful when one request fails and retries it independently', async () => {
    const getMapOptions = vi.fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(options)
    const dashboard = useDashboard(dependencies({ getMapOptions }))

    await dashboard.load()

    expect(dashboard.profile.value).toEqual(profile)
    expect(dashboard.optionsError.value).not.toBe('')
    await dashboard.retryOptions()
    expect(dashboard.options.value).toEqual(options)
  })

  it('deduplicates an in-flight privacy-options retry', async () => {
    let resolveOptions: ((value: FoodMapOptions) => void) | undefined
    const getMapOptions = vi.fn(() => new Promise<FoodMapOptions>((resolve) => {
      resolveOptions = resolve
    }))
    const dashboard = useDashboard(dependencies({ getMapOptions }))

    const first = dashboard.retryOptions()
    const second = dashboard.retryOptions()
    await Promise.resolve()

    expect(getMapOptions).toHaveBeenCalledOnce()
    resolveOptions?.(options)
    await Promise.all([first, second])
  })

  it('reloads members after successful profile, map, and city retries', async () => {
    const listMembers = vi.fn(async () => ({ items: [], page: 1, pageSize: 4, total: 0 }))
    const dashboard = useDashboard(dependencies({ listMembers }))
    await dashboard.load()
    expect(listMembers).toHaveBeenCalledTimes(1)

    await dashboard.retryProfile()
    await dashboard.retryMapProfile()
    await dashboard.retryCities()

    expect(listMembers).toHaveBeenCalledTimes(4)
  })

  it('keeps activities loading when an older request finishes before the latest request', async () => {
    const resolvers: Array<(value: PageData<MemberActivity>) => void> = []
    const dashboard = useDashboard(dependencies({
      listActivities: vi.fn(() => new Promise<PageData<MemberActivity>>((resolve) => {
        resolvers.push(resolve)
      })),
    }))

    const older = dashboard.retryActivities()
    const latest = dashboard.retryActivities()
    resolvers[0](activities)
    await older

    expect(dashboard.activities.value).toEqual([])
    expect(dashboard.activitiesLoading.value).toBe(true)
    resolvers[1](activities)
    await latest
    expect(dashboard.activities.value).toEqual(activities.items)
    expect(dashboard.activitiesLoading.value).toBe(false)
  })

  it('does not let an older activity response overwrite the latest response', async () => {
    const resolvers: Array<(value: PageData<MemberActivity>) => void> = []
    const dashboard = useDashboard(dependencies({
      listActivities: vi.fn(() => new Promise<PageData<MemberActivity>>((resolve) => {
        resolvers.push(resolve)
      })),
    }))
    const latestPage = {
      ...activities,
      items: [{ ...activities.items[0], id: 'latest', actorDisplayName: '最新同学' }],
    }

    const older = dashboard.retryActivities()
    const latest = dashboard.retryActivities()
    resolvers[1](latestPage)
    await latest
    resolvers[0](activities)
    await older

    expect(dashboard.activities.value).toEqual(latestPage.items)
  })

  it('keeps members loading when an older request finishes before the latest request', async () => {
    const resolvers: Array<(value: PageData<never>) => void> = []
    let calls = 0
    const listMembers = vi.fn(() => {
      calls += 1
      if (calls === 1) return Promise.resolve({ items: [], page: 1, pageSize: 4, total: 0 })
      return new Promise<PageData<never>>((resolve) => resolvers.push(resolve))
    })
    const dashboard = useDashboard(dependencies({ listMembers }))
    await dashboard.load()

    const older = dashboard.retryMembers()
    const latest = dashboard.retryMembers()
    resolvers[0]({ items: [], page: 1, pageSize: 4, total: 0 })
    await older

    expect(dashboard.membersLoading.value).toBe(true)
    resolvers[1]({ items: [], page: 1, pageSize: 4, total: 0 })
    await latest
    expect(dashboard.membersLoading.value).toBe(false)
  })

  it('does not let an older member response overwrite the latest response', async () => {
    const resolvers: Array<(value: PageData<any>) => void> = []
    let calls = 0
    const listMembers = vi.fn(() => {
      calls += 1
      if (calls === 1) return Promise.resolve({ items: [], page: 1, pageSize: 4, total: 0 })
      return new Promise<PageData<any>>((resolve) => resolvers.push(resolve))
    })
    const dashboard = useDashboard(dependencies({ listMembers }))
    await dashboard.load()
    const latestMember = {
      userId: 'latest',
      nickname: '最新同学',
      realName: null,
      avatarAssetId: null,
      cityCode: '310100',
      locationLat: null,
      locationLng: null,
      locationText: null,
      availabilityStatus: 'OPEN_TO_MEET',
      foodTags: [],
      message: null,
      contacts: [],
      updatedAt: '2026-07-29T00:00:00Z',
    }

    const older = dashboard.retryMembers()
    const latest = dashboard.retryMembers()
    resolvers[1]({ items: [latestMember], page: 1, pageSize: 4, total: 1 })
    await latest
    resolvers[0]({ items: [], page: 1, pageSize: 4, total: 0 })
    await older

    expect(dashboard.members.value).toEqual([latestMember])
    expect(dashboard.memberTotal.value).toBe(1)
  })

  it('does not request members without a real city', async () => {
    const deps = dependencies({
      getProfile: vi.fn(async () => ({ ...profile, currentCityCode: null })),
      getMapProfile: vi.fn(async () => ({ ...mapProfile, cityCode: null })),
    })
    const dashboard = useDashboard(deps)

    await dashboard.load()

    expect(deps.listMembers).not.toHaveBeenCalled()
    expect(dashboard.members.value).toEqual([])
  })

  it('preserves the visible state and exposes an error when closing fails', async () => {
    let rejectVisibility: ((error: Error) => void) | undefined
    const updateVisibility = vi.fn(() => new Promise<MyFoodMapProfile>((_resolve, reject) => {
      rejectVisibility = reject
    }))
    const dashboard = useDashboard(dependencies({ updateVisibility }))
    await dashboard.load()

    const first = dashboard.setMapVisible(false)
    const second = dashboard.setMapVisible(false)
    expect(await second).toBe('busy')
    rejectVisibility?.(new Error('关闭失败'))
    expect(await first).toBe('error')

    expect(updateVisibility).toHaveBeenCalledOnce()
    expect(dashboard.mapVisibilityState.value).toBe('visible')
    expect(dashboard.visibilityError.value).toBe('关闭失败')
  })

  it('enables a complete hidden profile with the current privacy version exactly once', async () => {
    const updateMapProfile = vi.fn(async () => mapProfile)
    const dashboard = useDashboard(dependencies({
      getMapProfile: vi.fn(async () => ({ ...mapProfile, visible: false })),
      updateMapProfile,
    }))
    await dashboard.load()

    const first = dashboard.setMapVisible(true)
    const second = dashboard.setMapVisible(true)
    expect(await second).toBe('busy')
    expect(await first).toBe('updated')

    expect(updateMapProfile).toHaveBeenCalledOnce()
    expect(updateMapProfile).toHaveBeenCalledWith({
      cityCode: '310100',
      locationPrecision: 'CITY',
      availabilityStatus: 'OPEN_TO_MEET',
      foodTags: ['COFFEE'],
      visible: true,
      privacyPolicyVersion: '2026-07',
      message: '周末可约',
    })
  })

  it('treats a stale privacy confirmation as off and re-enables it with the current version', async () => {
    const updateMapProfile = vi.fn(async (payload: UpdateFoodMapProfilePayload) => ({
      ...mapProfile,
      privacyPolicyVersion: payload.privacyPolicyVersion,
    }))
    const dashboard = useDashboard(dependencies({
      getMapProfile: vi.fn(async () => ({
        ...mapProfile,
        visible: true,
        privacyPolicyVersion: '2026-06',
      })),
      updateMapProfile,
    }))
    await dashboard.load()

    expect(dashboard.mapVisibilityState.value).toBe('user-off')
    expect(await dashboard.setMapVisible(true)).toBe('updated')
    expect(updateMapProfile).toHaveBeenCalledOnce()
    expect(updateMapProfile).toHaveBeenCalledWith(expect.objectContaining({
      visible: true,
      privacyPolicyVersion: '2026-07',
    }))
    expect(dashboard.mapVisibilityState.value).toBe('visible')
  })

  it('does not report a raw visible profile as visible before privacy options resolve', async () => {
    let rejectOptions: ((error: Error) => void) | undefined
    const updateVisibility = vi.fn(async () => ({ ...mapProfile, visible: false }))
    const updateMapProfile = vi.fn(async () => mapProfile)
    const dashboard = useDashboard(dependencies({
      getMapOptions: vi.fn(() => new Promise<FoodMapOptions>((_resolve, reject) => {
        rejectOptions = reject
      })),
      updateVisibility,
      updateMapProfile,
    }))

    const loading = dashboard.load()
    await vi.waitFor(() => expect(dashboard.mapProfile.value).toEqual(mapProfile))
    expect(dashboard.mapVisibilityState.value).toBe('loading')

    rejectOptions?.(new Error('privacy unavailable'))
    await loading
    expect(dashboard.mapVisibilityState.value).toBe('error')
    expect(await dashboard.setMapVisible(true)).toBe('error')
    expect(await dashboard.setMapVisible(false)).toBe('updated')
    expect(updateVisibility).toHaveBeenCalledOnce()
    expect(updateMapProfile).not.toHaveBeenCalled()
  })

  it('requires complete data and current privacy text before enabling', async () => {
    const updateMapProfile = vi.fn(async () => mapProfile)
    const dashboard = useDashboard(dependencies({
      getMapProfile: vi.fn(async () => ({ ...mapProfile, visible: false, availabilityStatus: null })),
      updateMapProfile,
    }))
    await dashboard.load()

    expect(await dashboard.setMapVisible(true)).toBe('incomplete')
    expect(updateMapProfile).not.toHaveBeenCalled()
  })

  it.each([
    ['legacy PRECISE without district', {
      locationPrecision: 'PRECISE' as const,
      districtCode: null,
      locationLat: 31.23,
      locationLng: 121.47,
      locationText: '上海市 · 浦东新区 · 公司',
    }],
    ['DISTRICT without paired coordinates', {
      locationPrecision: 'DISTRICT' as const,
      districtCode: '310115',
      locationLat: 31.23,
      locationLng: null,
      locationText: '上海市 · 浦东新区',
    }],
    ['PRECISE without reusable controlled text', {
      locationPrecision: 'PRECISE' as const,
      districtCode: '310115',
      locationLat: 31.23,
      locationLng: 121.47,
      locationText: '',
    }],
  ])('blocks incomplete %s baseline without sending PUT', async (_name, fields) => {
    const updateMapProfile = vi.fn(async () => mapProfile)
    const dashboard = useDashboard(dependencies({
      getMapProfile: vi.fn(async () => ({ ...mapProfile, ...fields, visible: false })),
      updateMapProfile,
    }))
    await dashboard.load()

    expect(dashboard.mapVisibilityState.value).toBe('incomplete')
    expect(await dashboard.setMapVisible(true)).toBe('incomplete')
    expect(updateMapProfile).not.toHaveBeenCalled()
  })

  it.each([
    ['DISTRICT', '上海市 · 浦东新区'],
    ['PRECISE', '上海市 · 浦东新区 · 公司'],
  ] as const)('reopens a complete %s baseline without submitting server locationText', async (
    locationPrecision, locationText,
  ) => {
    const updateMapProfile = vi.fn(async (_payload: UpdateFoodMapProfilePayload) => mapProfile)
    const dashboard = useDashboard(dependencies({
      getMapProfile: vi.fn(async () => ({
        ...mapProfile,
        visible: false,
        districtCode: '310115',
        locationLat: 31.23,
        locationLng: 121.47,
        locationText,
        locationPrecision,
      })),
      updateMapProfile,
    }))
    await dashboard.load()

    expect(await dashboard.setMapVisible(true)).toBe('updated')
    expect(updateMapProfile).toHaveBeenCalledWith(expect.objectContaining({
      districtCode: '310115',
      locationLat: 31.23,
      locationLng: 121.47,
      markerLabel: null,
      locationPrecision,
    }))
    expect(updateMapProfile.mock.calls[0][0]).not.toHaveProperty('locationText')
  })

  it('prohibits enabling when the privacy options request fails', async () => {
    const updateMapProfile = vi.fn(async () => mapProfile)
    const dashboard = useDashboard(dependencies({
      getMapProfile: vi.fn(async () => ({ ...mapProfile, visible: false })),
      getMapOptions: vi.fn(async () => {
        throw new Error('privacy unavailable')
      }),
      updateMapProfile,
    }))
    await dashboard.load()

    expect(await dashboard.setMapVisible(true)).toBe('error')
    expect(updateMapProfile).not.toHaveBeenCalled()
  })

  it('blocks admin-hidden profiles and never bypasses governance', async () => {
    const updateMapProfile = vi.fn(async () => mapProfile)
    const dashboard = useDashboard(dependencies({
      getMapProfile: vi.fn(async () => ({ ...mapProfile, moderationStatus: 'HIDDEN' })),
      updateMapProfile,
    }))
    await dashboard.load()

    expect(dashboard.mapVisibilityState.value).toBe('admin-hidden')
    expect(await dashboard.setMapVisible(true)).toBe('blocked')
    expect(updateMapProfile).not.toHaveBeenCalled()
  })

  it('allows privacy withdrawal while an administrator hide is active', async () => {
    const updateVisibility = vi.fn(async () => ({
      ...mapProfile,
      visible: false,
      moderationStatus: 'HIDDEN' as const,
    }))
    const dashboard = useDashboard(dependencies({
      getMapProfile: vi.fn(async () => ({ ...mapProfile, moderationStatus: 'HIDDEN' as const })),
      updateVisibility,
    }))
    await dashboard.load()

    expect(dashboard.mapVisibilityState.value).toBe('admin-hidden')
    expect(await dashboard.setMapVisible(false)).toBe('updated')
    expect(updateVisibility).toHaveBeenCalledOnce()
    expect(dashboard.mapProfile.value?.visible).toBe(false)
  })

  it.each([
    ['loading', { mapLoading: true }],
    ['visible', { profile: mapProfile }],
    ['user-off', { profile: { ...mapProfile, visible: false } }],
    ['incomplete', { profile: { ...mapProfile, availabilityStatus: null } }],
    ['admin-hidden', { profile: { ...mapProfile, moderationStatus: 'HIDDEN' } }],
    ['error', { error: new Error('offline') }],
  ] as const)('derives the %s map state without static fallback data', async (expected, setup) => {
    let resolveMap: ((value: MyFoodMapProfile) => void) | undefined
    const getMapProfile = 'mapLoading' in setup
      ? vi.fn(() => new Promise<MyFoodMapProfile>((resolve) => { resolveMap = resolve }))
      : 'error' in setup
        ? vi.fn(async () => { throw setup.error })
        : vi.fn(async () => setup.profile)
    const dashboard = useDashboard(dependencies({ getMapProfile }))

    const loading = dashboard.load()
    if ('mapLoading' in setup) {
      await Promise.resolve()
      expect(dashboard.mapVisibilityState.value).toBe(expected)
      resolveMap?.(mapProfile)
      await loading
      return
    }
    await loading

    expect(dashboard.mapVisibilityState.value).toBe(expected)
  })
})
