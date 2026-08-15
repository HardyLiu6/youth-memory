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
    listDistricts: vi.fn(),
    listCityAggregations: vi.fn(),
    listMembers: vi.fn(),
    getMyProfile: vi.fn(),
    updateMyProfile: vi.fn(),
    updateMyVisibility: vi.fn(),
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
        districtCatalog,
        districtCatalogLoading,
        districtCatalogLoaded,
        districtCatalogError,
        activeDistrictCityCode,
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
      expect(districtCatalog.value).toEqual([])
      expect(districtCatalogLoading.value).toBe(false)
      expect(districtCatalogLoaded.value).toBe(false)
      expect(districtCatalogError.value).toBe('')
      expect(activeDistrictCityCode.value).toBeNull()
      expect(viewMode.value).toBe('map')
      expect(mapAvailable.value).toBe(true)
    })
  })

  describe('loadCities', () => {
    it('should load cities successfully', async () => {
      const mockCities = [
        {
          cityCode: '110100', cityName: '北京', provinceName: '北京市',
          longitude: 116.4074, latitude: 39.9042,
          visibleMemberCount: 5, openToMeetCount: 3, coffeeCount: 1,
        },
      ]
      vi.mocked(foodMapApi.listCityAggregations).mockResolvedValue(mockCities as never)

      const { loadCities, cities, citiesLoading, citiesError } = useFoodMap()
      await loadCities()

      expect(cities.value).toEqual([expect.objectContaining(mockCities[0])])
      expect(citiesLoading.value).toBe(false)
      expect(citiesError.value).toBe('')
    })

    it('reports an aggregation error without inserting demo cities', async () => {
      vi.mocked(foodMapApi.listCityAggregations).mockRejectedValue(
        new ApiError(40000, '参数错误', 400),
      )

      const { loadCities, citiesError, citiesLoading, cities } = useFoodMap()
      await loadCities()

      expect(cities.value).toEqual([])
      expect(citiesError.value).toBe('参数错误')
      expect(citiesLoading.value).toBe(false)
    })

    it('reports a safe aggregation error for an unknown failure', async () => {
      vi.mocked(foodMapApi.listCityAggregations).mockRejectedValue(new Error('network'))

      const { loadCities, citiesError, cities } = useFoodMap()
      await loadCities()

      expect(cities.value).toEqual([])
      expect(citiesError.value).toBe('暂时无法加载城市，请稍后重试')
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

    it('exposes only canonical non-conflicting cities and merges identical duplicates', async () => {
      const shanghai = {
        cityCode: '310100', cityName: '上海', provinceName: '上海市',
        longitude: 121.4737, latitude: 31.2304,
        visibleMemberCount: 2, openToMeetCount: 1, coffeeCount: 0,
      }
      const guangzhou = {
        cityCode: '440100', cityName: '广州', provinceName: '广东省',
        longitude: 113.2644, latitude: 23.1291,
        visibleMemberCount: 4, openToMeetCount: 2, coffeeCount: 1,
      }
      vi.mocked(foodMapApi.listCityAggregations).mockResolvedValue([
        { ...shanghai, visibleMemberCount: 3 },
        { ...guangzhou, visibleMemberCount: 8 },
        { ...shanghai, openToMeetCount: 2, coffeeCount: 1 },
        { ...guangzhou, cityName: '伪造广州', longitude: 114.2644, visibleMemberCount: 99 },
        { ...shanghai, cityCode: ' 310100 ', cityName: '空格编码', visibleMemberCount: 100 },
      ])

      const map = useFoodMap()
      await map.loadCities()

      expect(map.cities.value).toEqual([expect.objectContaining({
        cityCode: '310100',
        cityName: '上海',
        visibleMemberCount: 3,
        openToMeetCount: 2,
        coffeeCount: 1,
      })])
    })

    it('never creates a country cursor or member request for malformed and conflicting API cities', async () => {
      const safe = {
        cityCode: '310100', cityName: '上海', provinceName: '上海市',
        longitude: 121.4737, latitude: 31.2304,
        visibleMemberCount: 1, openToMeetCount: 1, coffeeCount: 0,
      }
      const conflicting = {
        cityCode: '440100', cityName: '广州', provinceName: '广东省',
        longitude: 113.2644, latitude: 23.1291,
        visibleMemberCount: 1, openToMeetCount: 1, coffeeCount: 0,
      }
      vi.mocked(foodMapApi.listCityAggregations).mockResolvedValue([
        { ...safe, cityCode: 'invalid' },
        conflicting,
        { ...conflicting, cityName: '伪造广州', latitude: 24.1291 },
        safe,
      ])
      vi.mocked(foodMapApi.listMembers).mockResolvedValue({
        items: [], total: 0, page: 1, pageSize: 20,
      })
      const map = useFoodMap()

      await map.loadCities()
      await map.selectMemberRegion({ key: 'country', title: '全国', cities: map.cities.value })

      expect(map.selectedMemberRegion.value?.cityCodes).toEqual(['310100'])
      expect(foodMapApi.listMembers).toHaveBeenCalledTimes(1)
      expect(foodMapApi.listMembers).toHaveBeenCalledWith('310100', expect.any(Object))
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

    it('sends keyword, status, tag and pagination to the backend query', async () => {
      vi.mocked(foodMapApi.listMembers).mockResolvedValue({ items: [], total: 0, page: 1, pageSize: 20 })
      const map = useFoodMap()
      map.keywordFilter.value = '  林同学  '
      map.statusFilter.value = 'OPEN_TO_MEET'
      map.tagFilter.value = 'COFFEE'
      await map.loadMembers('310100', true)
      expect(foodMapApi.listMembers).toHaveBeenCalledWith('310100', {
        page: 1,
        pageSize: 20,
        keyword: '林同学',
        status: 'OPEN_TO_MEET',
        tag: 'COFFEE',
      })
    })

    it('keeps the member list empty and retryable after an API error', async () => {
      vi.mocked(foodMapApi.listMembers).mockRejectedValue(
        new ApiError(40300, '无权访问', 403),
      )

      const { loadMembers, membersError, membersLoading, members } = useFoodMap()
      await loadMembers('BJ')

      expect(members.value).toEqual([])
      expect(membersError.value).toBe('无权访问')
      expect(membersLoading.value).toBe(false)
    })

    it('keeps the member list empty after an unknown failure', async () => {
      vi.mocked(foodMapApi.listMembers).mockRejectedValue(new Error('network'))

      const { loadMembers, membersError, members } = useFoodMap()
      await loadMembers('BJ')

      expect(members.value).toEqual([])
      expect(membersError.value).toBe('暂时无法加载同学，请稍后重试')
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

    it('loads the next page for a city detail request without a selected map marker', async () => {
      vi.mocked(foodMapApi.listMembers)
        .mockResolvedValueOnce({ items: [{ userId: 'u1' } as never], total: 2, page: 1, pageSize: 20 })
        .mockResolvedValueOnce({ items: [{ userId: 'u2' } as never], total: 2, page: 2, pageSize: 20 })
      const map = useFoodMap()
      await map.loadMembers('310100', true)
      await map.loadMoreMembers()
      expect(foodMapApi.listMembers).toHaveBeenNthCalledWith(2, '310100', expect.objectContaining({ page: 2 }))
      expect(map.members.value.map((member) => member.userId)).toEqual(['u1', 'u2'])
    })
  })

  describe('setStatusFilter', () => {
    it('should set status, reload cities and members', async () => {
      const city = {
        cityCode: '110100', cityName: '北京', provinceName: '北京市',
        longitude: 116.4074, latitude: 39.9042,
        visibleMemberCount: 1, openToMeetCount: 1, coffeeCount: 0,
      } as never
      vi.mocked(foodMapApi.listCityAggregations).mockResolvedValue([city] as never)
      vi.mocked(foodMapApi.listMembers).mockResolvedValue({
        items: [],
        total: 0,
        page: 1,
        pageSize: 20,
      })

      const { setStatusFilter, statusFilter, selectCity } = useFoodMap()
      await selectCity(city)

      vi.clearAllMocks()
      vi.mocked(foodMapApi.listCityAggregations).mockResolvedValue([city] as never)
      vi.mocked(foodMapApi.listMembers).mockResolvedValue({
        items: [],
        total: 0,
        page: 1,
        pageSize: 20,
      })

      await setStatusFilter('OPEN_TO_MEET')

      expect(statusFilter.value).toBe('OPEN_TO_MEET')
      expect(foodMapApi.listCityAggregations).toHaveBeenCalled()
      expect(foodMapApi.listMembers).toHaveBeenCalledWith('110100', expect.objectContaining({ status: 'OPEN_TO_MEET' }))
    })
  })

  describe('setTagFilter', () => {
    it('should set tag, reload cities and members', async () => {
      const city = {
        cityCode: '110100', cityName: '北京', provinceName: '北京市',
        longitude: 116.4074, latitude: 39.9042,
        visibleMemberCount: 1, openToMeetCount: 1, coffeeCount: 0,
      } as never
      vi.mocked(foodMapApi.listCityAggregations).mockResolvedValue([city] as never)
      vi.mocked(foodMapApi.listMembers).mockResolvedValue({
        items: [],
        total: 0,
        page: 1,
        pageSize: 20,
      })

      const { setTagFilter, tagFilter, selectCity } = useFoodMap()
      await selectCity(city)

      vi.clearAllMocks()
      vi.mocked(foodMapApi.listCityAggregations).mockResolvedValue([city] as never)
      vi.mocked(foodMapApi.listMembers).mockResolvedValue({
        items: [],
        total: 0,
        page: 1,
        pageSize: 20,
      })

      await setTagFilter('COFFEE')

      expect(tagFilter.value).toBe('COFFEE')
      expect(foodMapApi.listCityAggregations).toHaveBeenCalled()
      expect(foodMapApi.listMembers).toHaveBeenCalledWith('110100', expect.objectContaining({ tag: 'COFFEE' }))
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

    it('clears the profile and exposes an ApiError', async () => {
      vi.mocked(foodMapApi.getMyProfile).mockRejectedValue(
        new ApiError(40100, '未登录', 401),
      )

      const { loadMyProfile, myProfileError, myProfileLoading, myProfile } = useFoodMap()
      await loadMyProfile()

      expect(myProfile.value).toBeNull()
      expect(myProfileError.value).toBe('未登录')
      expect(myProfileLoading.value).toBe(false)
    })

    it('clears the profile after an unknown failure', async () => {
      vi.mocked(foodMapApi.getMyProfile).mockRejectedValue(new Error('network'))

      const { loadMyProfile, myProfileError, myProfile } = useFoodMap()
      await loadMyProfile()

      expect(myProfile.value).toBeNull()
      expect(myProfileError.value).toBe('加载我的资料失败')
    })
  })

  describe('loadOptions', () => {
    it('should load options successfully', async () => {
      const mockOptions = {
        availabilityStatuses: ['OPEN_TO_MEET', 'LIMITED_AVAILABILITY', 'PASSING_BY'],
        foodTags: [
          'COFFEE', 'MILK_TEA', 'HOT_POT', 'BBQ',
          'CANTEEN_MEMORY', 'CITY_WALK', 'WEEKEND_MEAL', 'OTHER',
        ],
        privacyPolicyVersion: 'v1',
        privacyPolicyText: 'text',
      } as never
      vi.mocked(foodMapApi.getOptions).mockResolvedValue(mockOptions)

      const { loadOptions, options } = useFoodMap()
      await loadOptions()

      expect(options.value).toEqual(mockOptions)
    })

    it('clears options and exposes loading and error state on failure', async () => {
      vi.mocked(foodMapApi.getOptions).mockRejectedValue(new Error('network'))

      const { loadOptions, options, optionsLoading, optionsError } = useFoodMap()
      await loadOptions()

      expect(options.value).toBeNull()
      expect(optionsLoading.value).toBe(false)
      expect(optionsError.value).toBe('暂时无法加载地图选项，请稍后重试')
    })

    it.each([
      null,
      { availabilityStatuses: [], foodTags: [], privacyPolicyVersion: 'v1', privacyPolicyText: 'text' },
      {
        availabilityStatuses: ['OPEN_TO_MEET', 'OPEN_TO_MEET', 'PASSING_BY'],
        foodTags: ['COFFEE'], privacyPolicyVersion: 'v1', privacyPolicyText: 'text',
      },
    ])('gates malformed backend options %j during load', async (response) => {
      vi.mocked(foodMapApi.getOptions).mockResolvedValue(response as never)
      const map = useFoodMap()

      await map.loadOptions()

      expect(map.options.value).toBeNull()
      expect(map.optionsError.value).toBe('地图选项数据无效，请稍后重试')
    })
  })

  describe('loadCityCatalog', () => {
    it('keeps a failed controlled catalog gated and makes retry succeed', async () => {
      vi.mocked(foodMapApi.listCities)
        .mockRejectedValueOnce(new Error('network'))
        .mockResolvedValueOnce([{
          cityCode: '310100', cityName: '上海市', provinceName: '上海市',
          provinceAdcode: '310000', cityAdcode: '310100', longitude: 121.47, latitude: 31.23,
        }] as never)
      const map = useFoodMap()

      await map.loadCityCatalog()
      expect(map.cityCatalogLoaded.value).toBe(false)
      expect(map.cityCatalog.value).toEqual([])
      expect(map.cityCatalogError.value).toBe('暂时无法加载城市目录，请稍后重试')

      await map.loadCityCatalog()
      expect(map.cityCatalogLoaded.value).toBe(true)
      expect(map.cityCatalog.value).toEqual([expect.objectContaining({
        cityCode: '310100', cityName: '上海市', provinceName: '上海市',
      })])
      expect(map.cityCatalogError.value).toBe('')
    })

    it('keeps an empty controlled catalog gated as not yet available', async () => {
      vi.mocked(foodMapApi.listCities).mockResolvedValue([])
      const map = useFoodMap()

      await map.loadCityCatalog()

      expect(map.cityCatalogLoaded.value).toBe(false)
      expect(map.cityCatalog.value).toEqual([])
      expect(map.cityCatalogError.value).toBe('暂未开放城市')
    })

    it.each([
      null,
      { cityCode: '310100' },
      [{ cityCode: 'free-city', cityName: '自由输入', provinceName: '测试', longitude: 121, latitude: 31 }],
      [{
        cityCode: '310100', cityName: '上海市', provinceName: '上海市',
        cityAdcode: '310100', longitude: 121, latitude: 31,
      }],
      [{
        cityCode: '310100', cityName: '上海市', provinceName: '上海市',
        provinceAdcode: null, cityAdcode: '310100', longitude: 121, latitude: 31,
      }],
      [{
        cityCode: '310100', cityName: '上海市', provinceName: '上海市',
        provinceAdcode: '31000', cityAdcode: '310100', longitude: 121, latitude: 31,
      }],
      [{
        cityCode: '310100', cityName: '上海市', provinceName: '上海市',
        provinceAdcode: '310000', cityAdcode: null, longitude: 121, latitude: 31,
      }],
      [{
        cityCode: '310100', cityName: '上海市', provinceName: '上海市',
        provinceAdcode: '310000', cityAdcode: 'city-310100', longitude: 121, latitude: 31,
      }],
      [
        {
          cityCode: '310100', cityName: '上海市', provinceName: '上海市',
          provinceAdcode: '310000', cityAdcode: '310100', longitude: 121, latitude: 31,
        },
        {
          cityCode: '310100', cityName: '重复', provinceName: '上海市',
          provinceAdcode: '310000', cityAdcode: '310100', longitude: 121, latitude: 31,
        },
      ],
    ])('keeps malformed city catalog response %j gated', async (response) => {
      vi.mocked(foodMapApi.listCities).mockResolvedValue(response as never)
      const map = useFoodMap()

      await map.loadCityCatalog()

      expect(map.cityCatalogLoaded.value).toBe(false)
      expect(map.cityCatalog.value).toEqual([])
      expect(map.cityCatalogError.value).toBe('城市目录数据无效，请稍后重试')
    })
  })

  describe('loadDistrictCatalog', () => {
    const shanghaiDistrict = {
      cityCode: '310100', cityName: ' 上海市 ', districtCode: '310115', districtName: ' 浦东新区 ', extra: 'drop me',
    }

    it('loads a selected city district catalog through the validated contract', async () => {
      vi.mocked(foodMapApi.listDistricts).mockResolvedValue([shanghaiDistrict] as never)
      const map = useFoodMap()

      await map.loadDistrictCatalog(' 310100 ')

      expect(foodMapApi.listDistricts).toHaveBeenCalledWith('310100')
      expect(map.activeDistrictCityCode.value).toBe('310100')
      expect(map.districtCatalog.value).toEqual([{
        cityCode: '310100', cityName: '上海市', districtCode: '310115', districtName: '浦东新区',
      }])
      expect(map.districtCatalogLoaded.value).toBe(true)
      expect(map.districtCatalogError.value).toBe('')
      expect(map.districtCatalogLoading.value).toBe(false)
    })

    it('clears the former catalog on a city switch and discards the late response', async () => {
      let resolveStale: ((value: unknown) => void) | undefined
      vi.mocked(foodMapApi.listDistricts)
        .mockResolvedValueOnce([shanghaiDistrict] as never)
        .mockImplementationOnce(() => new Promise((resolve) => { resolveStale = resolve }) as never)
        .mockResolvedValueOnce([{
          cityCode: '110100', cityName: '北京市', districtCode: '110105', districtName: '朝阳区',
        }] as never)
      const map = useFoodMap()

      await map.loadDistrictCatalog('310100')
      const staleRequest = map.loadDistrictCatalog('310100')
      const latestRequest = map.loadDistrictCatalog('110100')

      expect(map.activeDistrictCityCode.value).toBe('110100')
      expect(map.districtCatalog.value).toEqual([])
      expect(map.districtCatalogLoaded.value).toBe(false)

      await latestRequest
      resolveStale?.([shanghaiDistrict])
      await staleRequest

      expect(map.activeDistrictCityCode.value).toBe('110100')
      expect(map.districtCatalog.value).toEqual([{
        cityCode: '110100', cityName: '北京市', districtCode: '110105', districtName: '朝阳区',
      }])
      expect(map.districtCatalogLoaded.value).toBe(true)
      expect(map.districtCatalogLoading.value).toBe(false)
    })

    it.each([
      ['invalid city code', 'bad-code', undefined, '城市编码无效，请重新选择城市'],
      ['dirty response', '310100', [{ ...shanghaiDistrict, cityCode: '110100' }], '区县目录数据无效，请稍后重试'],
      ['empty response', '310100', [], '暂未开放区县'],
    ])('keeps %s gated with a fixed user message', async (_scenario, cityCode, response, expectedError) => {
      if (response !== undefined) vi.mocked(foodMapApi.listDistricts).mockResolvedValue(response as never)
      const map = useFoodMap()

      await map.loadDistrictCatalog(cityCode)

      expect(map.districtCatalog.value).toEqual([])
      expect(map.districtCatalogLoaded.value).toBe(false)
      expect(map.districtCatalogError.value).toBe(expectedError)
      expect(map.districtCatalogLoading.value).toBe(false)
      if (response === undefined) expect(foodMapApi.listDistricts).not.toHaveBeenCalled()
    })

    it.each([
      new ApiError(50000, '后端原始错误不应展示', 500),
      new Error('network'),
    ])('uses the fixed load message for request errors', async (error) => {
      vi.mocked(foodMapApi.listDistricts).mockRejectedValue(error)
      const map = useFoodMap()

      await map.loadDistrictCatalog('310100')

      expect(map.districtCatalog.value).toEqual([])
      expect(map.districtCatalogLoaded.value).toBe(false)
      expect(map.districtCatalogError.value).toBe('暂时无法加载区县目录，请稍后重试')
      expect(map.districtCatalogLoading.value).toBe(false)
    })

    it('clears loading in finally after a successful request', async () => {
      let resolveRequest: ((value: unknown) => void) | undefined
      vi.mocked(foodMapApi.listDistricts).mockImplementationOnce(
        () => new Promise((resolve) => { resolveRequest = resolve }) as never,
      )
      const map = useFoodMap()

      const request = map.loadDistrictCatalog('310100')
      expect(map.districtCatalogLoading.value).toBe(true)

      resolveRequest?.([shanghaiDistrict])
      await request

      expect(map.districtCatalogLoading.value).toBe(false)
    })
  })

  describe('saveMyProfile', () => {
    it('closes visibility through the dedicated endpoint without resubmitting location data', async () => {
      const hiddenProfile = { visible: false, locationPrecision: 'PRECISE' } as never
      vi.mocked(foodMapApi.updateMyVisibility).mockResolvedValue(hiddenProfile)

      const map = useFoodMap()
      const result = await map.hideMyProfile()

      expect(result).toBe(true)
      expect(foodMapApi.updateMyVisibility).toHaveBeenCalledWith(false)
      expect(foodMapApi.updateMyProfile).not.toHaveBeenCalled()
      expect(map.myProfile.value).toEqual(hiddenProfile)
    })

    it('should save profile successfully and return true', async () => {
      const mockProfile = { visible: true } as never
      vi.mocked(foodMapApi.updateMyProfile).mockResolvedValue(mockProfile)

      const { saveMyProfile, myProfile } = useFoodMap()
      const result = await saveMyProfile({ cityCode: 'BJ' } as never)

      expect(result).toBe(true)
      expect(myProfile.value).toEqual(mockProfile)
    })

    it('should handle ApiError and return false', async () => {
      const existing = { cityCode: 'existing', message: '保留草稿基线' } as never
      vi.mocked(foodMapApi.getMyProfile).mockResolvedValue(existing)
      vi.mocked(foodMapApi.updateMyProfile).mockRejectedValue(
        new ApiError(40000, '参数错误', 400),
      )

      const { loadMyProfile, saveMyProfile, myProfile, myProfileError } = useFoodMap()
      await loadMyProfile()
      const result = await saveMyProfile({ cityCode: 'BJ' } as never)

      expect(result).toBe(false)
      expect(myProfileError.value).toBe('参数错误')
      expect(myProfile.value).toEqual(existing)
    })

    it('should handle non-ApiError and return false', async () => {
      vi.mocked(foodMapApi.updateMyProfile).mockRejectedValue(new Error('network'))

      const { saveMyProfile, myProfileError } = useFoodMap()
      const result = await saveMyProfile({ cityCode: 'BJ' } as never)

      expect(result).toBe(false)
      expect(myProfileError.value).toBe('保存资料失败')
    })

    it('deduplicates a repeated save while the first request is pending', async () => {
      let finish!: (value: never) => void
      vi.mocked(foodMapApi.updateMyProfile).mockImplementationOnce(
        () => new Promise((resolve) => { finish = resolve }),
      )
      const map = useFoodMap()

      const first = map.saveMyProfile({ cityCode: 'BJ' } as never)
      const repeated = await map.saveMyProfile({ cityCode: 'SH' } as never)

      expect(repeated).toBe(false)
      expect(map.myProfileSaving.value).toBe(true)
      expect(foodMapApi.updateMyProfile).toHaveBeenCalledTimes(1)
      finish({ cityCode: 'BJ' } as never)
      await expect(first).resolves.toBe(true)
      expect(map.myProfileSaving.value).toBe(false)
    })

    it('does not let a late save response overwrite a newer profile load', async () => {
      let finishSave!: (value: never) => void
      vi.mocked(foodMapApi.updateMyProfile).mockImplementationOnce(
        () => new Promise((resolve) => { finishSave = resolve }),
      )
      vi.mocked(foodMapApi.getMyProfile).mockResolvedValue({ cityCode: 'new' } as never)
      const map = useFoodMap()

      const pendingSave = map.saveMyProfile({ cityCode: 'old' } as never)
      await map.loadMyProfile()
      finishSave({ cityCode: 'old' } as never)
      await pendingSave

      expect(map.myProfile.value).toEqual({ cityCode: 'new' })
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

    it('keeps real city data available when the map SDK fails', async () => {
      const city = { cityCode: '310100', cityName: '上海', provinceName: '上海市' } as never
      vi.mocked(foodMapApi.listCityAggregations).mockResolvedValue([city])
      const { loadCities, setMapUnavailable, cities, viewMode } = useFoodMap()
      await loadCities()
      setMapUnavailable()
      expect(viewMode.value).toBe('list')
      expect(cities.value).toEqual(expect.arrayContaining([expect.objectContaining({ cityCode: '310100' })]))
    })
  })

  it('ignores a stale city response after filters change', async () => {
    let finishOld!: (value: never[]) => void
    const oldCity = {
      cityCode: '110100', cityName: '北京', provinceName: '北京市',
      longitude: 116.4074, latitude: 39.9042,
      visibleMemberCount: 1, openToMeetCount: 1, coffeeCount: 0,
    }
    const freshCity = {
      cityCode: '310100', cityName: '上海', provinceName: '上海市',
      longitude: 121.4737, latitude: 31.2304,
      visibleMemberCount: 1, openToMeetCount: 1, coffeeCount: 0,
    }
    vi.mocked(foodMapApi.listCityAggregations)
      .mockImplementationOnce(() => new Promise((resolve) => { finishOld = resolve }))
      .mockResolvedValueOnce([freshCity] as never)
    const map = useFoodMap()
    const old = map.loadCities()
    const fresh = map.setStatusFilter('OPEN_TO_MEET')
    await fresh
    finishOld([oldCity] as never)
    await old
    expect(map.cities.value.map((city) => city.cityCode)).toEqual(['310100'])
  })

  it('rebinds the selected city to refreshed aggregation counts', async () => {
    const oldCity = { cityCode: '310100', cityName: '上海', visibleMemberCount: 8, openToMeetCount: 5 } as never
    const refreshedCity = { cityCode: '310100', cityName: '上海', visibleMemberCount: 3, openToMeetCount: 1 } as never
    vi.mocked(foodMapApi.listMembers).mockResolvedValue({ items: [], total: 0, page: 1, pageSize: 20 })
    vi.mocked(foodMapApi.listCityAggregations)
      .mockResolvedValueOnce([oldCity])
      .mockResolvedValueOnce([refreshedCity])
    const map = useFoodMap()
    await map.loadCities()
    await map.selectCity(map.cities.value[0])
    await map.setStatusFilter('OPEN_TO_MEET')
    expect(map.selectedCity.value).toBe(map.cities.value[0])
    expect(map.selectedCity.value?.openToMeetCount).toBe(1)
  })

  it('never rebinds a selected city from an older aggregation response', async () => {
    const initial: any = { cityCode: '310100', cityName: '上海', visibleMemberCount: 8, openToMeetCount: 5 }
    let finishOld!: (value: any) => void
    vi.mocked(foodMapApi.listMembers).mockResolvedValue({ items: [], total: 0, page: 1, pageSize: 20 })
    vi.mocked(foodMapApi.listCityAggregations)
      .mockResolvedValueOnce([initial])
      .mockImplementationOnce(() => new Promise((resolve) => { finishOld = resolve }))
      .mockResolvedValueOnce([{ ...initial, openToMeetCount: 1 }] as never)
    const map = useFoodMap()
    await map.loadCities()
    await map.selectCity(map.cities.value[0])
    const old = map.loadCities()
    await map.loadCities()
    finishOld([{ ...initial, openToMeetCount: 4 }])
    await old
    expect(map.selectedCity.value).toBe(map.cities.value[0])
    expect(map.selectedCity.value?.openToMeetCount).toBe(1)
  })

  it('clears a selected city and its members when refreshed aggregations omit it', async () => {
    const city = { cityCode: '310100', cityName: '上海', visibleMemberCount: 1, openToMeetCount: 1 } as never
    vi.mocked(foodMapApi.listCityAggregations).mockResolvedValueOnce([city]).mockResolvedValueOnce([])
    vi.mocked(foodMapApi.listMembers).mockResolvedValue({
      items: [{ userId: 'u1' } as never], total: 1, page: 1, pageSize: 20,
    })
    const map = useFoodMap()
    await map.loadCities()
    await map.selectCity(map.cities.value[0])
    await map.setTagFilter('COFFEE')
    expect(map.selectedCity.value).toBeNull()
    expect(map.members.value).toEqual([])
    expect(map.memberTotal.value).toBe(0)
  })

  it('clears stale selected-member state when aggregation refresh fails', async () => {
    const city = { cityCode: '310100', cityName: '上海', visibleMemberCount: 1, openToMeetCount: 1 } as never
    vi.mocked(foodMapApi.listCityAggregations).mockResolvedValueOnce([city]).mockRejectedValueOnce(new Error('network'))
    vi.mocked(foodMapApi.listMembers).mockResolvedValue({
      items: [{ userId: 'u1' } as never], total: 1, page: 1, pageSize: 20,
    })
    const map = useFoodMap()
    await map.loadCities()
    await map.selectCity(map.cities.value[0])
    await map.loadCities()
    expect(map.selectedCity.value).toBeNull()
    expect(map.members.value).toEqual([])
    expect(map.citiesError.value).toBeTruthy()
  })

  it('does not advance a page after load-more fails and deduplicates members by userId', async () => {
    vi.mocked(foodMapApi.listMembers)
      .mockResolvedValueOnce({ items: [{ userId: 'u1' } as never], total: 2, page: 1, pageSize: 20 })
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValueOnce({ items: [{ userId: 'u1' } as never, { userId: 'u2' } as never], total: 2, page: 2, pageSize: 20 })
    const map = useFoodMap()
    await map.selectCity({ cityCode: '310100', cityName: '上海' } as never)
    await map.loadMoreMembers()
    expect(map.memberPage.value).toBe(1)
    await map.loadMoreMembers()
    expect(map.memberPage.value).toBe(2)
    expect(map.members.value.map((member) => member.userId)).toEqual(['u1', 'u2'])
  })

  it('deduplicates concurrent load-more requests', async () => {
    let finish!: (value: any) => void
    vi.mocked(foodMapApi.listMembers)
      .mockResolvedValueOnce({ items: [{ userId: 'u1' } as never], total: 2, page: 1, pageSize: 20 })
      .mockImplementationOnce(() => new Promise((resolve) => { finish = resolve }))
    const map = useFoodMap()
    await map.selectCity({ cityCode: '310100', cityName: '上海' } as never)
    const first = map.loadMoreMembers()
    const duplicate = map.loadMoreMembers()
    expect(foodMapApi.listMembers).toHaveBeenCalledTimes(2)
    finish({ items: [{ userId: 'u2' }], total: 2, page: 2, pageSize: 20 })
    await Promise.all([first, duplicate])
    expect(map.members.value.map((member) => member.userId)).toEqual(['u1', 'u2'])
  })

  it('ignores members returned for a city that is no longer selected', async () => {
    let finishOld!: (value: any) => void
    vi.mocked(foodMapApi.listMembers)
      .mockImplementationOnce(() => new Promise((resolve) => { finishOld = resolve }))
      .mockResolvedValueOnce({ items: [{ userId: 'new' } as never], total: 1, page: 1, pageSize: 20 })
    const map = useFoodMap()
    const old = map.selectCity({ cityCode: 'old', cityName: '旧城' } as never)
    await map.selectCity({ cityCode: 'new', cityName: '新城' } as never)
    finishOld({ items: [{ userId: 'old' }], total: 1, page: 1, pageSize: 20 })
    await old
    expect(map.members.value.map((member) => member.userId)).toEqual(['new'])
  })

  it('releases loading when switching from a pending region to an empty region', async () => {
    let finishOld!: (value: any) => void
    vi.mocked(foodMapApi.listMembers)
      .mockImplementationOnce(() => new Promise((resolve) => { finishOld = resolve }))
    const map = useFoodMap()
    const old = map.selectMemberRegion({
      key: 'region-a', title: '区域 A',
      cities: [{ cityCode: 'a', visibleMemberCount: 1 }] as never,
    })
    expect(map.membersLoading.value).toBe(true)

    await map.selectMemberRegion({
      key: 'region-b', title: '区域 B',
      cities: [{ cityCode: 'b', visibleMemberCount: 0 }] as never,
    })
    expect(map.members.value).toEqual([])
    expect(map.memberTotal.value).toBe(0)
    expect(map.hasMoreMembers.value).toBe(false)
    expect(map.membersLoading.value).toBe(false)

    finishOld({ items: [{ userId: 'old' }], total: 1, page: 1, pageSize: 20 })
    await old
    expect(map.members.value).toEqual([])
    expect(map.membersLoading.value).toBe(false)
  })

  it('keeps a failed region city cursor retryable', async () => {
    vi.mocked(foodMapApi.listMembers)
      .mockRejectedValueOnce(new Error('temporary'))
      .mockResolvedValueOnce({ items: [{ userId: 'ok' } as never], total: 1, page: 1, pageSize: 20 })
      .mockResolvedValueOnce({ items: [{ userId: 'retry' } as never], total: 1, page: 1, pageSize: 20 })
    const map = useFoodMap()
    await map.selectMemberRegion({
      key: 'region', title: '区域',
      cities: [
        { cityCode: 'failed', visibleMemberCount: 1 },
        { cityCode: 'ok', visibleMemberCount: 1 },
      ] as never,
    })
    expect(map.members.value.map((member) => member.userId)).toEqual(['ok'])
    expect(map.membersError.value).toBeTruthy()
    await map.loadMoreMembers()
    expect(foodMapApi.listMembers).toHaveBeenNthCalledWith(3, 'failed', expect.objectContaining({ page: 1 }))
    expect(map.members.value.map((member) => member.userId)).toEqual(['ok', 'retry'])
  })

  it('rotates failed region cities behind untried cities without advancing failed pages', async () => {
    vi.mocked(foodMapApi.listMembers)
      .mockRejectedValueOnce(new Error('c1'))
      .mockRejectedValueOnce(new Error('c2'))
      .mockRejectedValueOnce(new Error('c3'))
      .mockResolvedValueOnce({ items: [{ userId: 'u4' } as never], total: 1, page: 1, pageSize: 20 })
      .mockResolvedValueOnce({ items: [{ userId: 'u1' } as never], total: 1, page: 1, pageSize: 20 })
      .mockRejectedValueOnce(new Error('c2-again'))
    const map = useFoodMap()
    await map.selectMemberRegion({
      key: 'region', title: '区域',
      cities: ['c1', 'c2', 'c3', 'c4'].map((cityCode) => ({ cityCode, visibleMemberCount: 1 })) as never,
    })
    await map.loadMoreMembers()
    expect(foodMapApi.listMembers).toHaveBeenNthCalledWith(4, 'c4', expect.objectContaining({ page: 1 }))
    expect(foodMapApi.listMembers).toHaveBeenNthCalledWith(5, 'c1', expect.objectContaining({ page: 1 }))
    expect(foodMapApi.listMembers).toHaveBeenNthCalledWith(6, 'c2', expect.objectContaining({ page: 1 }))
    expect(map.members.value.map((member) => member.userId)).toEqual(['u4', 'u1'])
  })
})
