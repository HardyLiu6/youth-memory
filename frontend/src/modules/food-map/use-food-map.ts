import { ref, reactive, computed } from 'vue'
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

/**
 * 蹭饭地图模块：城市聚合、成员列表、我的资料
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

  async function loadCities() {
    citiesLoading.value = true
    citiesError.value = ''
    try {
      const result = await foodMapApi.listCityAggregations({
        status: statusFilter.value || undefined,
        tag: tagFilter.value || undefined,
      })
      cities.value = result
    } catch (err) {
      if (err instanceof ApiError) {
        citiesError.value = err.message
      } else {
        citiesError.value = '加载城市数据失败'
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
      if (err instanceof ApiError) {
        membersError.value = err.message
      } else {
        membersError.value = '加载成员列表失败'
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
      myProfile.value = await foodMapApi.getMyProfile()
    } catch (err) {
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
      options.value = await foodMapApi.getOptions()
    } catch {
      // 选项加载失败不阻断主流程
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
