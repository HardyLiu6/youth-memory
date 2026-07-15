import { computed, ref, type Ref } from 'vue'
import type {
  AvailabilityStatus,
  CityCatalogItem,
  FoodMapMember,
  FoodMapOptions,
  FoodTag,
} from '@/types'

type MemberState = 'invalid-city' | 'catalog-error' | 'loading' | 'error' | 'empty' | 'success'

interface CityMapModel {
  members: Ref<FoodMapMember[]>
  membersLoading: Ref<boolean>
  membersError: Ref<string>
  memberTotal: Ref<number>
  hasMoreMembers: Ref<boolean>
  options: Ref<FoodMapOptions | null>
  optionsError: Ref<string>
  keywordFilter: Ref<string>
  statusFilter: Ref<AvailabilityStatus | ''>
  tagFilter: Ref<FoodTag | ''>
  loadMembers: (cityCode: string, reset?: boolean) => Promise<void>
  loadMoreMembers: () => Promise<void>
  loadOptions: () => Promise<void>
}

/** 城市成员页真实数据编排；路由名称不参与城市身份或展示。 */
export function createFoodMapCityRuntime(
  map: CityMapModel,
  listCities: () => Promise<CityCatalogItem[]>,
) {
  const cityCode = ref('')
  const cityName = ref('城市')
  const keyword = ref('')
  const localStatus = ref<AvailabilityStatus | ''>('')
  const localTag = ref<FoodTag | ''>('')
  const invalidCity = ref(false)
  const catalogError = ref('')
  let initializationGeneration = 0

  const totalCount = computed(() => map.memberTotal.value)
  const memberState = computed<MemberState>(() => {
    if (invalidCity.value) return 'invalid-city'
    if (catalogError.value) return 'catalog-error'
    if (map.membersLoading.value && map.members.value.length === 0) return 'loading'
    if (map.membersError.value && map.members.value.length === 0) return 'error'
    if (map.members.value.length === 0) return 'empty'
    return 'success'
  })

  async function loadMembers() {
    if (!cityCode.value || invalidCity.value) return
    await map.loadMembers(cityCode.value, true)
  }

  async function initialize(routeCityCode: unknown) {
    const generation = ++initializationGeneration
    catalogError.value = ''
    invalidCity.value = false
    cityName.value = '城市'
    cityCode.value = typeof routeCityCode === 'string' ? routeCityCode.trim() : ''
    if (!cityCode.value) {
      invalidCity.value = true
      return
    }

    let city: CityCatalogItem | undefined
    try {
      const catalog = await listCities()
      if (!Array.isArray(catalog)) throw new TypeError('invalid city catalog')
      city = catalog.find((item) => item?.cityCode === cityCode.value)
      if (city && (
        typeof city.cityCode !== 'string'
        || typeof city.cityName !== 'string'
        || city.cityName.trim().length === 0
      )) {
        throw new TypeError('invalid city catalog item')
      }
    } catch {
      if (generation === initializationGeneration) {
        catalogError.value = '暂时无法加载城市信息，请稍后重试'
      }
      return
    }
    if (generation !== initializationGeneration) return
    if (!city) {
      invalidCity.value = true
      return
    }
    cityName.value = city.cityName
    await Promise.all([map.loadOptions(), loadMembers()])
  }

  async function applyFilters() {
    map.keywordFilter.value = keyword.value.trim()
    map.statusFilter.value = localStatus.value
    map.tagFilter.value = localTag.value
    await loadMembers()
  }

  async function retryMembers() {
    if (map.members.value.length > 0) await map.loadMoreMembers()
    else await loadMembers()
  }

  return {
    cityCode,
    cityName,
    keyword,
    localStatus,
    localTag,
    invalidCity,
    catalogError,
    totalCount,
    memberState,
    initialize,
    loadMembers,
    applyFilters,
    retryMembers,
  }
}
