import { ref, computed } from 'vue'
import { foodMapApi } from '@/api'
import { ApiError } from '@/api'
import type {
  CityAggregation,
  FoodMapMember,
  FoodMapOptions,
  MyFoodMapProfile,
  UpdateFoodMapProfilePayload,
  AvailabilityStatus,
  FoodTag,
  PageData,
} from '@/types'
import {
  mockCityAggregations,
  getMockMembers,
  mockOptions,
  mockMyProfile,
} from './mock-data'
import { withCityAdcodes } from './adcodes'

/** 是否启用 mock 数据（后端未就绪或显式配置时） */
function useMockData(): boolean {
  return import.meta.env.VITE_USE_MOCK === 'true'
}

/**
 * 蹭饭地图模块：城市聚合、成员列表、我的资料
 *
 * 当 VITE_USE_MOCK=true 或后端 API 请求失败时，自动回退到 mock 数据，
 * 配合真实高德地图底图进行效果演示。
 */
export function useFoodMap() {
  // 城市聚合
  const cities = ref<CityAggregation[]>([])
  const citiesLoading = ref(false)
  const citiesError = ref('')

  // 成员列表
  const members = ref<FoodMapMember[]>([])
  const membersLoading = ref(false)
  const membersError = ref('')
  const memberPage = ref(1)
  const memberPageSize = ref(20)
  const memberTotal = ref(0)
  const hasMoreMembers = computed(() => members.value.length < memberTotal.value)

  // 当前选中的城市
  const selectedCity = ref<CityAggregation | null>(null)

  // 筛选
  const statusFilter = ref<AvailabilityStatus | ''>('')
  const tagFilter = ref<FoodTag | ''>('')

  // 我的资料
  const myProfile = ref<MyFoodMapProfile | null>(null)
  const myProfileLoading = ref(false)
  const myProfileError = ref('')

  // 选项
  const options = ref<FoodMapOptions | null>(null)

  // 视图模式：map / list
  const viewMode = ref<'map' | 'list'>('map')
  const mapAvailable = ref(true)

  /** 按筛选条件过滤 mock 城市聚合 */
  function filterMockCities(): CityAggregation[] {
    let result = mockCityAggregations
    if (statusFilter.value) {
      result = result.map((c) => ({
        ...c,
        visibleMemberCount: Math.floor(c.visibleMemberCount * 0.6),
        openToMeetCount: statusFilter.value === 'OPEN_TO_MEET' ? c.openToMeetCount : Math.floor(c.openToMeetCount * 0.3),
      }))
    }
    if (tagFilter.value === 'COFFEE') {
      result = result.map((c) => ({ ...c, visibleMemberCount: Math.max(1, c.coffeeCount) }))
    }
    return result
  }

  /** 按筛选条件过滤 mock 成员 */
  function filterMockMembers(list: FoodMapMember[]): FoodMapMember[] {
    let result = list
    if (statusFilter.value) {
      result = result.filter((m) => m.availabilityStatus === statusFilter.value)
    }
    if (tagFilter.value) {
      result = result.filter((m) => m.foodTags.includes(tagFilter.value as FoodTag))
    }
    return result
  }

  async function loadCities() {
    citiesLoading.value = true
    citiesError.value = ''
    try {
      if (useMockData()) {
        cities.value = filterMockCities()
        return
      }
      const result = await foodMapApi.listCityAggregations({
        status: statusFilter.value || undefined,
        tag: tagFilter.value || undefined,
      })
      cities.value = result.map(withCityAdcodes)
    } catch (err) {
      // API 失败时回退到 mock 数据，保证地图演示可用
      cities.value = filterMockCities()
      if (err instanceof ApiError) {
        citiesError.value = err.message
      } else {
        citiesError.value = '后端未就绪，已使用演示数据'
      }
    } finally {
      citiesLoading.value = false
    }
  }

  async function loadMembers(cityCode: string, reset = false) {
    if (reset) {
      memberPage.value = 1
      members.value = []
    }
    membersLoading.value = true
    membersError.value = ''
    try {
      if (useMockData()) {
        const mockList = filterMockMembers(getMockMembers(cityCode))
        members.value = reset ? mockList : [...members.value, ...mockList]
        memberTotal.value = mockList.length
        return
      }
      const result: PageData<FoodMapMember> = await foodMapApi.listMembers(
        cityCode,
        {
          page: memberPage.value,
          pageSize: memberPageSize.value,
          status: statusFilter.value || undefined,
          tag: tagFilter.value || undefined,
        },
      )
      if (reset) {
        members.value = result.items
      } else {
        members.value = [...members.value, ...result.items]
      }
      memberTotal.value = result.total
    } catch (err) {
      // API 失败时回退到 mock 成员
      const mockList = filterMockMembers(getMockMembers(cityCode))
      members.value = reset ? mockList : [...members.value, ...mockList]
      memberTotal.value = mockList.length
      if (err instanceof ApiError) {
        membersError.value = err.message
      } else {
        membersError.value = '后端未就绪，已使用演示数据'
      }
    } finally {
      membersLoading.value = false
    }
  }

  function loadMoreMembers() {
    if (hasMoreMembers.value && !membersLoading.value && selectedCity.value) {
      memberPage.value++
      loadMembers(selectedCity.value.cityCode)
    }
  }

  function selectCity(city: CityAggregation) {
    selectedCity.value = city
    loadMembers(city.cityCode, true)
  }

  function clearSelectedCity() {
    selectedCity.value = null
    members.value = []
    memberTotal.value = 0
    memberPage.value = 1
  }

  function setStatusFilter(status: AvailabilityStatus | '') {
    statusFilter.value = status
    loadCities()
    if (selectedCity.value) {
      loadMembers(selectedCity.value.cityCode, true)
    }
  }

  function setTagFilter(tag: FoodTag | '') {
    tagFilter.value = tag
    loadCities()
    if (selectedCity.value) {
      loadMembers(selectedCity.value.cityCode, true)
    }
  }

  async function loadMyProfile() {
    myProfileLoading.value = true
    myProfileError.value = ''
    try {
      if (useMockData()) {
        myProfile.value = mockMyProfile
        return
      }
      myProfile.value = await foodMapApi.getMyProfile()
    } catch (err) {
      myProfile.value = mockMyProfile
      if (err instanceof ApiError) {
        myProfileError.value = err.message
      } else {
        myProfileError.value = '加载我的资料失败'
      }
    } finally {
      myProfileLoading.value = false
    }
  }

  async function loadOptions() {
    try {
      if (useMockData()) {
        options.value = mockOptions
        return
      }
      options.value = await foodMapApi.getOptions()
    } catch {
      options.value = mockOptions
    }
  }

  async function saveMyProfile(payload: UpdateFoodMapProfilePayload): Promise<boolean> {
    try {
      myProfile.value = await foodMapApi.updateMyProfile(payload)
      return true
    } catch (err) {
      if (err instanceof ApiError) {
        myProfileError.value = err.message
      } else {
        myProfileError.value = '保存资料失败'
      }
      return false
    }
  }

  function setViewMode(mode: 'map' | 'list') {
    viewMode.value = mode
  }

  function setMapUnavailable() {
    mapAvailable.value = false
    viewMode.value = 'list'
  }

  return {
    // 城市聚合
    cities,
    citiesLoading,
    citiesError,
    loadCities,
    // 成员
    members,
    membersLoading,
    membersError,
    memberPage,
    memberTotal,
    hasMoreMembers,
    loadMembers,
    loadMoreMembers,
    selectedCity,
    selectCity,
    clearSelectedCity,
    // 筛选
    statusFilter,
    tagFilter,
    setStatusFilter,
    setTagFilter,
    // 我的资料
    myProfile,
    myProfileLoading,
    myProfileError,
    loadMyProfile,
    saveMyProfile,
    // 选项
    options,
    loadOptions,
    // 视图
    viewMode,
    mapAvailable,
    setViewMode,
    setMapUnavailable,
  }
}
