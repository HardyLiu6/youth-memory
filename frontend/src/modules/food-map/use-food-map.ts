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

export interface FoodMapMemberRegion {
  key: string;
  title: string;
  cityCodes: string[];
}

export interface SelectMemberRegionPayload {
  key: string;
  title: string;
  cities: CityAggregation[];
}

interface RegionCityMemberCursor {
  cityCode: string;
  nextPage: number;
  loadedCount: number;
  total: number;
  done: boolean;
}

const REGION_MEMBER_CITY_BATCH_SIZE = 3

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

  // 当前选中的城市
  const selectedCity = ref<CityAggregation | null>(null)
  const selectedMemberRegion = ref<FoodMapMemberRegion | null>(null)
  const regionCityCursors = ref<RegionCityMemberCursor[]>([])
  const hasMoreMembers = computed(() => {
    if (selectedMemberRegion.value) {
      return regionCityCursors.value.some((cursor) => !cursor.done)
    }
    return members.value.length < memberTotal.value
  })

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

  async function fetchMembersPage(cityCode: string, page: number): Promise<PageData<FoodMapMember>> {
    try {
      if (useMockData()) {
        const mockList = filterMockMembers(getMockMembers(cityCode))
        return {
          items: mockList,
          total: mockList.length,
          page,
          pageSize: memberPageSize.value,
        }
      }
      return await foodMapApi.listMembers(
        cityCode,
        {
          page,
          pageSize: memberPageSize.value,
          status: statusFilter.value || undefined,
          tag: tagFilter.value || undefined,
        },
      )
    } catch (err) {
      const mockList = filterMockMembers(getMockMembers(cityCode))
      if (err instanceof ApiError) {
        membersError.value = err.message
      } else {
        membersError.value = '后端未就绪，已使用演示数据'
      }
      return {
        items: mockList,
        total: mockList.length,
        page,
        pageSize: memberPageSize.value,
      }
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
      const result = await fetchMembersPage(cityCode, memberPage.value)
      if (reset) {
        members.value = result.items
      } else {
        members.value = [...members.value, ...result.items]
      }
      memberTotal.value = result.total
    } finally {
      membersLoading.value = false
    }
  }

  async function loadMoreMembers() {
    if (!hasMoreMembers.value || membersLoading.value) return

    if (selectedCity.value) {
      memberPage.value++
      await loadMembers(selectedCity.value.cityCode)
      return
    }

    if (selectedMemberRegion.value) {
      await loadRegionMemberBatch()
    }
  }

  async function selectCity(city: CityAggregation) {
    selectedCity.value = city
    selectedMemberRegion.value = null
    regionCityCursors.value = []
    await loadMembers(city.cityCode, true)
  }

  async function selectMemberRegion(payload: SelectMemberRegionPayload) {
    selectedCity.value = null
    selectedMemberRegion.value = {
      key: payload.key,
      title: payload.title,
      cityCodes: payload.cities.map((city) => city.cityCode),
    }
    memberPage.value = 1
    members.value = []
    memberTotal.value = payload.cities.reduce((sum, city) => sum + (city.visibleMemberCount || 0), 0)
    regionCityCursors.value = payload.cities.map((city) => {
      const total = city.visibleMemberCount || 0
      return {
        cityCode: city.cityCode,
        nextPage: 1,
        loadedCount: 0,
        total,
        done: total <= 0,
      }
    })
    await loadRegionMemberBatch(true)
  }

  async function loadRegionMemberBatch(reset = false) {
    const region = selectedMemberRegion.value
    if (!region) return
    if (reset) {
      members.value = []
      regionCityCursors.value = regionCityCursors.value.map((cursor) => ({
        ...cursor,
        nextPage: 1,
        loadedCount: 0,
        done: cursor.total <= 0,
      }))
    }

    if (regionCityCursors.value.length === 0 && region.cityCodes.length > 0) {
      regionCityCursors.value = region.cityCodes.map((cityCode) => ({
        cityCode,
        nextPage: 1,
        loadedCount: 0,
        total: 0,
        done: false,
      }))
    }

    const cursorBatch = regionCityCursors.value
      .filter((cursor) => !cursor.done)
      .slice(0, REGION_MEMBER_CITY_BATCH_SIZE)
    if (cursorBatch.length === 0) return

    membersLoading.value = true
    membersError.value = ''

    try {
      const pages = await Promise.all(
        cursorBatch.map(async (cursor) => ({
          cursor,
          page: await fetchMembersPage(cursor.cityCode, cursor.nextPage),
        })),
      )
      const nextItems = pages.flatMap(({ page }) => page.items)
      members.value = reset ? nextItems : [...members.value, ...nextItems]

      pages.forEach(({ cursor, page }) => {
        const total = typeof page.total === 'number' ? page.total : cursor.total
        cursor.total = total
        cursor.loadedCount += page.items.length
        if (total <= 0 || page.items.length === 0 || cursor.loadedCount >= total) {
          cursor.done = true
        } else {
          cursor.nextPage += 1
        }
      })
    } finally {
      membersLoading.value = false
    }
  }

  function clearSelectedCity() {
    selectedCity.value = null
    selectedMemberRegion.value = null
    regionCityCursors.value = []
    members.value = []
    memberTotal.value = 0
    memberPage.value = 1
  }

  async function reloadSelectedMembers() {
    if (selectedCity.value) {
      await loadMembers(selectedCity.value.cityCode, true)
      return
    }

    if (selectedMemberRegion.value) {
      const region = selectedMemberRegion.value
      const regionCities = region.key === 'country'
        ? cities.value
        : region.cityCodes
          .map((cityCode) => cities.value.find((city) => city.cityCode === cityCode))
          .filter((city): city is CityAggregation => Boolean(city))
      await selectMemberRegion({
        key: region.key,
        title: region.title,
        cities: regionCities,
      })
    }
  }

  async function setStatusFilter(status: AvailabilityStatus | '') {
    statusFilter.value = status
    await loadCities()
    await reloadSelectedMembers()
  }

  async function setTagFilter(tag: FoodTag | '') {
    tagFilter.value = tag
    await loadCities()
    await reloadSelectedMembers()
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
    selectedMemberRegion,
    selectCity,
    selectMemberRegion,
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
