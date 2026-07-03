import { describe, it, expect, vi, beforeEach } from 'vitest'

// Mock the API module
vi.mock('@/api', () => ({
  ApiError: class ApiError extends Error {
    code: string
    statusCode: number
    constructor(code: string, message: string, statusCode: number) {
      super(message)
      this.code = code
      this.statusCode = statusCode
    }
  },
  foodMapApi: {
    listCities: vi.fn(),
    listCityAggregations: vi.fn(),
    listMembers: vi.fn(),
    getMyProfile: vi.fn(),
    updateMyProfile: vi.fn(),
    getOptions: vi.fn(),
  },
  userApi: {
    revealContact: vi.fn(),
  },
}))

// Mock uni APIs
;(globalThis as Record<string, unknown>).uni = {
  showToast: vi.fn(),
  getSystemInfoSync: () => ({ statusBarHeight: 0 }),
  navigateBack: vi.fn(),
  redirectTo: vi.fn(),
  switchTab: vi.fn(),
  reLaunch: vi.fn(),
  getStorageSync: () => '',
  setStorageSync: () => {},
  removeStorageSync: () => {},
}

import { useFoodMap } from '@/modules/food-map/use-food-map'
import { foodMapApi, ApiError } from '@/api'

describe('useFoodMap composable', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('initial state', () => {
    it('should have correct initial values', () => {
      const {
        cities,
        citiesLoading,
        citiesError,
        members,
        membersLoading,
        membersError,
        memberPage,
        memberTotal,
        hasMoreMembers,
        selectedCity,
        statusFilter,
        tagFilter,
        myProfile,
        myProfileLoading,
        myProfileError,
        options,
        viewMode,
        mapAvailable,
      } = useFoodMap()

      expect(cities.value).toEqual([])
      expect(citiesLoading.value).toBe(false)
      expect(citiesError.value).toBe('')
      expect(members.value).toEqual([])
      expect(membersLoading.value).toBe(false)
      expect(membersError.value).toBe('')
      expect(memberPage.value).toBe(1)
      expect(memberTotal.value).toBe(0)
      expect(hasMoreMembers.value).toBe(false)
      expect(selectedCity.value).toBeNull()
      expect(statusFilter.value).toBe('')
      expect(tagFilter.value).toBe('')
      expect(myProfile.value).toBeNull()
      expect(myProfileLoading.value).toBe(false)
      expect(myProfileError.value).toBe('')
      expect(options.value).toBeNull()
      expect(viewMode.value).toBe('map')
      expect(mapAvailable.value).toBe(true)
    })
  })

  describe('loadCities', () => {
    it('should load cities successfully', async () => {
      const mockCities = [
        { cityCode: 'BJ', cityName: '北京', visibleMemberCount: 5 },
      ]
      vi.mocked(foodMapApi.listCityAggregations).mockResolvedValue(mockCities as never)

      const { loadCities, cities, citiesLoading, citiesError } = useFoodMap()
      await loadCities()

      expect(cities.value).toEqual(mockCities)
      expect(citiesLoading.value).toBe(false)
      expect(citiesError.value).toBe('')
    })

    it('should handle ApiError and fallback to mock data', async () => {
      vi.mocked(foodMapApi.listCityAggregations).mockRejectedValue(
        new ApiError('VALIDATION_ERROR', '参数错误', 400),
      )

      const { loadCities, citiesError, citiesLoading, cities } = useFoodMap()
      await loadCities()

      // API 失败时回退到 mock 数据，cities 有值
      expect(cities.value.length).toBeGreaterThan(0)
      expect(citiesError.value).toBe('参数错误')
      expect(citiesLoading.value).toBe(false)
    })

    it('should handle non-ApiError and fallback to mock data', async () => {
      vi.mocked(foodMapApi.listCityAggregations).mockRejectedValue(new Error('network'))

      const { loadCities, citiesError, cities } = useFoodMap()
      await loadCities()

      expect(cities.value.length).toBeGreaterThan(0)
      expect(citiesError.value).toBe('后端未就绪，已使用演示数据')
    })

    it('should pass status and tag filters', async () => {
      vi.mocked(foodMapApi.listCityAggregations).mockResolvedValue([] as never)

      const { setStatusFilter, loadCities } = useFoodMap()
      // setStatusFilter calls loadCities internally
      await setStatusFilter('OPEN_TO_MEET')

      expect(foodMapApi.listCityAggregations).toHaveBeenCalledWith({
        status: 'OPEN_TO_MEET',
        tag: undefined,
      })
    })
  })

  describe('loadMembers', () => {
    it('should load members successfully', async () => {
      vi.mocked(foodMapApi.listMembers).mockResolvedValue({
        items: [{ userId: 'u1' } as never],
        total: 1,
        page: 1,
        pageSize: 20,
      })

      const { loadMembers, members, memberTotal, membersLoading } = useFoodMap()
      await loadMembers('BJ')

      expect(members.value).toHaveLength(1)
      expect(memberTotal.value).toBe(1)
      expect(membersLoading.value).toBe(false)
    })

    it('should reset page and members when reset=true', async () => {
      vi.mocked(foodMapApi.listMembers).mockResolvedValue({
        items: [{ userId: 'u2' } as never],
        total: 2,
        page: 1,
        pageSize: 20,
      })

      const { loadMembers, members, memberPage } = useFoodMap()
      memberPage.value = 5
      members.value = [{ userId: 'old' } as never]
      await loadMembers('BJ', true)

      expect(memberPage.value).toBe(1)
      expect(members.value).toHaveLength(1)
    })

    it('should append members when reset=false', async () => {
      vi.mocked(foodMapApi.listMembers).mockResolvedValue({
        items: [{ userId: 'u2' } as never],
        total: 2,
        page: 2,
        pageSize: 20,
      })

      const { loadMembers, members, memberPage } = useFoodMap()
      members.value = [{ userId: 'u1' } as never]
      memberPage.value = 2
      await loadMembers('BJ', false)

      expect(members.value).toHaveLength(2)
    })

    it('should handle ApiError and fallback to mock data', async () => {
      vi.mocked(foodMapApi.listMembers).mockRejectedValue(
        new ApiError('FORBIDDEN', '无权访问', 403),
      )

      const { loadMembers, membersError, membersLoading, members } = useFoodMap()
      await loadMembers('BJ')

      // API 失败时回退到 mock 成员
      expect(members.value.length).toBeGreaterThan(0)
      expect(membersError.value).toBe('无权访问')
      expect(membersLoading.value).toBe(false)
    })

    it('should handle non-ApiError and fallback to mock data', async () => {
      vi.mocked(foodMapApi.listMembers).mockRejectedValue(new Error('network'))

      const { loadMembers, membersError, members } = useFoodMap()
      await loadMembers('BJ')

      expect(members.value.length).toBeGreaterThan(0)
      expect(membersError.value).toBe('后端未就绪，已使用演示数据')
    })
  })

  describe('selectCity', () => {
    it('should set selectedCity and load members', async () => {
      vi.mocked(foodMapApi.listMembers).mockResolvedValue({
        items: [],
        total: 0,
        page: 1,
        pageSize: 20,
      })

      const city = { cityCode: 'BJ', cityName: '北京' } as never
      const { selectCity, selectedCity } = useFoodMap()
      await selectCity(city)

      expect(selectedCity.value).toEqual(city)
      expect(foodMapApi.listMembers).toHaveBeenCalledWith('BJ', expect.any(Object))
    })
  })

  describe('selectMemberRegion', () => {
    it('should lazily load the selected region by city batches', async () => {
      vi.mocked(foodMapApi.listMembers)
        .mockResolvedValueOnce({
          items: [{ userId: 'gz', cityCode: 'guangzhou' } as never],
          total: 1,
          page: 1,
          pageSize: 20,
        })
        .mockResolvedValueOnce({
          items: [{ userId: 'sz', cityCode: 'shenzhen' } as never],
          total: 1,
          page: 1,
          pageSize: 20,
        })
        .mockResolvedValueOnce({
          items: [{ userId: 'fs', cityCode: 'foshan' } as never],
          total: 1,
          page: 1,
          pageSize: 20,
        })
        .mockResolvedValueOnce({
          items: [{ userId: 'dg', cityCode: 'dongguan' } as never],
          total: 1,
          page: 1,
          pageSize: 20,
        })

      const cities = [
        { cityCode: 'guangzhou', cityName: '广州', visibleMemberCount: 1 },
        { cityCode: 'shenzhen', cityName: '深圳', visibleMemberCount: 2 },
        { cityCode: 'foshan', cityName: '佛山', visibleMemberCount: 3 },
        { cityCode: 'dongguan', cityName: '东莞', visibleMemberCount: 4 },
      ] as never
      const {
        selectMemberRegion,
        loadMoreMembers,
        selectedCity,
        selectedMemberRegion,
        members,
        memberTotal,
        membersLoading,
        hasMoreMembers,
      } = useFoodMap()

      await selectMemberRegion({
        key: 'province:广东省',
        title: '广东省',
        cities,
      })

      expect(selectedCity.value).toBeNull()
      expect(selectedMemberRegion.value).toEqual({
        key: 'province:广东省',
        title: '广东省',
        cityCodes: ['guangzhou', 'shenzhen', 'foshan', 'dongguan'],
      })
      expect(foodMapApi.listMembers).toHaveBeenNthCalledWith(1, 'guangzhou', expect.objectContaining({ page: 1 }))
      expect(foodMapApi.listMembers).toHaveBeenNthCalledWith(2, 'shenzhen', expect.objectContaining({ page: 1 }))
      expect(foodMapApi.listMembers).toHaveBeenNthCalledWith(3, 'foshan', expect.objectContaining({ page: 1 }))
      expect(foodMapApi.listMembers).toHaveBeenCalledTimes(3)
      expect(members.value.map((member) => member.userId)).toEqual(['gz', 'sz', 'fs'])
      expect(memberTotal.value).toBe(10)
      expect(hasMoreMembers.value).toBe(true)
      expect(membersLoading.value).toBe(false)

      await loadMoreMembers()

      expect(foodMapApi.listMembers).toHaveBeenNthCalledWith(4, 'dongguan', expect.objectContaining({ page: 1 }))
      expect(members.value.map((member) => member.userId)).toEqual(['gz', 'sz', 'fs', 'dg'])
      expect(hasMoreMembers.value).toBe(false)
    })

    it('should continue loading additional pages for a city inside a selected region', async () => {
      vi.mocked(foodMapApi.listMembers)
        .mockResolvedValueOnce({
          items: [{ userId: 'bj-1', cityCode: 'beijing' } as never],
          total: 2,
          page: 1,
          pageSize: 1,
        })
        .mockResolvedValueOnce({
          items: [{ userId: 'sh-1', cityCode: 'shanghai' } as never],
          total: 1,
          page: 1,
          pageSize: 1,
        })
        .mockResolvedValueOnce({
          items: [{ userId: 'bj-2', cityCode: 'beijing' } as never],
          total: 2,
          page: 2,
          pageSize: 1,
        })

      const { selectMemberRegion, loadMoreMembers, members, hasMoreMembers } = useFoodMap()

      await selectMemberRegion({
        key: 'country',
        title: '全国',
        cities: [
          { cityCode: 'beijing', cityName: '北京', visibleMemberCount: 2 },
          { cityCode: 'shanghai', cityName: '上海', visibleMemberCount: 1 },
        ] as never,
      })

      expect(foodMapApi.listMembers).toHaveBeenNthCalledWith(1, 'beijing', expect.objectContaining({ page: 1 }))
      expect(foodMapApi.listMembers).toHaveBeenNthCalledWith(2, 'shanghai', expect.objectContaining({ page: 1 }))
      expect(hasMoreMembers.value).toBe(true)

      await loadMoreMembers()

      expect(foodMapApi.listMembers).toHaveBeenNthCalledWith(3, 'beijing', expect.objectContaining({ page: 2 }))
      expect(members.value.map((member) => member.userId)).toEqual(['bj-1', 'sh-1', 'bj-2'])
      expect(hasMoreMembers.value).toBe(false)
    })
  })

  describe('loadMoreMembers', () => {
    it('should not load when no city selected', async () => {
      const { loadMoreMembers } = useFoodMap()
      await loadMoreMembers()
      expect(foodMapApi.listMembers).not.toHaveBeenCalled()
    })

    it('should not load when no more members', async () => {
      const { loadMoreMembers, selectedCity } = useFoodMap()
      selectedCity.value = { cityCode: 'BJ' } as never
      await loadMoreMembers()
      expect(foodMapApi.listMembers).not.toHaveBeenCalled()
    })
  })

  describe('setStatusFilter', () => {
    it('should set status, reload cities and members', async () => {
      vi.mocked(foodMapApi.listCityAggregations).mockResolvedValue([] as never)
      vi.mocked(foodMapApi.listMembers).mockResolvedValue({
        items: [],
        total: 0,
        page: 1,
        pageSize: 20,
      })

      const { setStatusFilter, statusFilter, selectCity } = useFoodMap()
      const city = { cityCode: 'BJ', cityName: '北京' } as never
      await selectCity(city)

      vi.clearAllMocks()
      vi.mocked(foodMapApi.listCityAggregations).mockResolvedValue([] as never)
      vi.mocked(foodMapApi.listMembers).mockResolvedValue({
        items: [],
        total: 0,
        page: 1,
        pageSize: 20,
      })

      await setStatusFilter('OPEN_TO_MEET')

      expect(statusFilter.value).toBe('OPEN_TO_MEET')
      expect(foodMapApi.listCityAggregations).toHaveBeenCalled()
      expect(foodMapApi.listMembers).toHaveBeenCalledWith('BJ', expect.objectContaining({ status: 'OPEN_TO_MEET' }))
    })
  })

  describe('setTagFilter', () => {
    it('should set tag, reload cities and members', async () => {
      vi.mocked(foodMapApi.listCityAggregations).mockResolvedValue([] as never)
      vi.mocked(foodMapApi.listMembers).mockResolvedValue({
        items: [],
        total: 0,
        page: 1,
        pageSize: 20,
      })

      const { setTagFilter, tagFilter, selectCity } = useFoodMap()
      const city = { cityCode: 'BJ', cityName: '北京' } as never
      await selectCity(city)

      vi.clearAllMocks()
      vi.mocked(foodMapApi.listCityAggregations).mockResolvedValue([] as never)
      vi.mocked(foodMapApi.listMembers).mockResolvedValue({
        items: [],
        total: 0,
        page: 1,
        pageSize: 20,
      })

      await setTagFilter('COFFEE')

      expect(tagFilter.value).toBe('COFFEE')
      expect(foodMapApi.listCityAggregations).toHaveBeenCalled()
      expect(foodMapApi.listMembers).toHaveBeenCalledWith('BJ', expect.objectContaining({ tag: 'COFFEE' }))
    })
  })

  describe('loadMyProfile', () => {
    it('should load profile successfully', async () => {
      const mockProfile = { visible: true, moderationStatus: 'NORMAL' } as never
      vi.mocked(foodMapApi.getMyProfile).mockResolvedValue(mockProfile)

      const { loadMyProfile, myProfile, myProfileLoading, myProfileError } = useFoodMap()
      await loadMyProfile()

      expect(myProfile.value).toEqual(mockProfile)
      expect(myProfileLoading.value).toBe(false)
      expect(myProfileError.value).toBe('')
    })

    it('should handle ApiError and fallback to mock profile', async () => {
      vi.mocked(foodMapApi.getMyProfile).mockRejectedValue(
        new ApiError('UNAUTHENTICATED', '未登录', 401),
      )

      const { loadMyProfile, myProfileError, myProfileLoading, myProfile } = useFoodMap()
      await loadMyProfile()

      // API 失败时回退到 mock 资料
      expect(myProfile.value).not.toBeNull()
      expect(myProfileError.value).toBe('未登录')
      expect(myProfileLoading.value).toBe(false)
    })

    it('should handle non-ApiError and fallback to mock profile', async () => {
      vi.mocked(foodMapApi.getMyProfile).mockRejectedValue(new Error('network'))

      const { loadMyProfile, myProfileError, myProfile } = useFoodMap()
      await loadMyProfile()

      expect(myProfile.value).not.toBeNull()
      expect(myProfileError.value).toBe('加载我的资料失败')
    })
  })

  describe('loadOptions', () => {
    it('should load options successfully', async () => {
      const mockOptions = {
        availabilityStatuses: ['OPEN_TO_MEET'],
        foodTags: ['COFFEE'],
        privacyPolicyVersion: 'v1',
        privacyPolicyText: 'text',
      } as never
      vi.mocked(foodMapApi.getOptions).mockResolvedValue(mockOptions)

      const { loadOptions, options } = useFoodMap()
      await loadOptions()

      expect(options.value).toEqual(mockOptions)
    })

    it('should fallback to mock options on error', async () => {
      vi.mocked(foodMapApi.getOptions).mockRejectedValue(new Error('network'))

      const { loadOptions, options } = useFoodMap()
      await loadOptions()

      // API 失败时回退到 mock 选项
      expect(options.value).not.toBeNull()
      expect(options.value?.availabilityStatuses).toBeDefined()
    })
  })

  describe('saveMyProfile', () => {
    it('should save profile successfully and return true', async () => {
      const mockProfile = { visible: true } as never
      vi.mocked(foodMapApi.updateMyProfile).mockResolvedValue(mockProfile)

      const { saveMyProfile, myProfile } = useFoodMap()
      const result = await saveMyProfile({ cityCode: 'BJ' } as never)

      expect(result).toBe(true)
      expect(myProfile.value).toEqual(mockProfile)
    })

    it('should handle ApiError and return false', async () => {
      vi.mocked(foodMapApi.updateMyProfile).mockRejectedValue(
        new ApiError('VALIDATION_ERROR', '参数错误', 400),
      )

      const { saveMyProfile, myProfileError } = useFoodMap()
      const result = await saveMyProfile({ cityCode: 'BJ' } as never)

      expect(result).toBe(false)
      expect(myProfileError.value).toBe('参数错误')
    })

    it('should handle non-ApiError and return false', async () => {
      vi.mocked(foodMapApi.updateMyProfile).mockRejectedValue(new Error('network'))

      const { saveMyProfile, myProfileError } = useFoodMap()
      const result = await saveMyProfile({ cityCode: 'BJ' } as never)

      expect(result).toBe(false)
      expect(myProfileError.value).toBe('保存资料失败')
    })
  })

  describe('view mode', () => {
    it('setViewMode should update viewMode', () => {
      const { setViewMode, viewMode } = useFoodMap()
      setViewMode('list')
      expect(viewMode.value).toBe('list')
    })

    it('setMapUnavailable should set mapAvailable to false and switch to list', () => {
      const { setMapUnavailable, mapAvailable, viewMode } = useFoodMap()
      setMapUnavailable()
      expect(mapAvailable.value).toBe(false)
      expect(viewMode.value).toBe('list')
    })
  })
})
