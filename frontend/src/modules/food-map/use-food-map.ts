import { computed, ref } from 'vue'
import { ApiError, foodMapApi } from '@/api'
import type {
  AvailabilityStatus,
  CityAggregation,
  CityCatalogItem,
  DistrictCatalogItem,
  FoodMapMember,
  FoodMapOptions,
  FoodTag,
  MyFoodMapProfile,
  PageData,
  UpdateFoodMapProfilePayload,
} from '@/types'
import { withCityAdcodes } from './adcodes'
import { parseCityCatalogResponse } from './city-catalog'
import { parseDistrictCatalogResponse } from './district-catalog'
import { hasValidFoodMapOptions } from './options'
import { normalizeFoodMapCities } from './region-drill'

export interface FoodMapMemberRegion {
  key: string
  title: string
  cityCodes: string[]
}

export interface SelectMemberRegionPayload {
  key: string
  title: string
  cities: CityAggregation[]
}

interface RegionCityMemberCursor {
  cityCode: string
  nextPage: number
  loadedCount: number
  total: number
  done: boolean
}

const REGION_MEMBER_CITY_BATCH_SIZE = 3

function errorMessage(error: unknown, safeMessage: string): string {
  return error instanceof ApiError ? error.message : safeMessage
}

function mergeUniqueMembers(current: FoodMapMember[], incoming: FoodMapMember[]): FoodMapMember[] {
  const byUserId = new Map(current.map((member) => [member.userId, member]))
  incoming.forEach((member) => byUserId.set(member.userId, member))
  return [...byUserId.values()]
}

/** 蹭饭地图真实 API 状态：城市聚合、成员分页、区域批量与我的资料。 */
export function useFoodMap() {
  const cities = ref<CityAggregation[]>([])
  const citiesLoading = ref(false)
  const citiesError = ref('')
  let citiesGeneration = 0

  const members = ref<FoodMapMember[]>([])
  const membersLoading = ref(false)
  const membersError = ref('')
  const memberPage = ref(1)
  const memberPageSize = ref(20)
  const memberTotal = ref(0)
  let membersGeneration = 0
  let activeMemberCityCode = ''

  const selectedCity = ref<CityAggregation | null>(null)
  const selectedMemberRegion = ref<FoodMapMemberRegion | null>(null)
  const regionCityCursors = ref<RegionCityMemberCursor[]>([])
  const hasMoreMembers = computed(() => {
    if (selectedMemberRegion.value) {
      return regionCityCursors.value.some((cursor) => !cursor.done)
    }
    return members.value.length < memberTotal.value
  })

  const keywordFilter = ref('')
  const statusFilter = ref<AvailabilityStatus | ''>('')
  const tagFilter = ref<FoodTag | ''>('')
  let filterGeneration = 0

  const myProfile = ref<MyFoodMapProfile | null>(null)
  const myProfileLoading = ref(false)
  const myProfileSaving = ref(false)
  const myProfileError = ref('')
  let profileGeneration = 0

  const cityCatalog = ref<CityCatalogItem[]>([])
  const cityCatalogLoading = ref(false)
  const cityCatalogLoaded = ref(false)
  const cityCatalogError = ref('')
  let cityCatalogGeneration = 0

  const districtCatalog = ref<DistrictCatalogItem[]>([])
  const districtCatalogLoading = ref(false)
  const districtCatalogLoaded = ref(false)
  const districtCatalogError = ref('')
  const activeDistrictCityCode = ref<string | null>(null)
  let districtCatalogGeneration = 0

  const options = ref<FoodMapOptions | null>(null)
  const optionsLoading = ref(false)
  const optionsError = ref('')
  let optionsGeneration = 0

  const viewMode = ref<'map' | 'list'>('map')
  const mapAvailable = ref(true)

  async function loadCities() {
    const generation = ++citiesGeneration
    citiesLoading.value = true
    citiesError.value = ''
    try {
      const result = await foodMapApi.listCityAggregations({
        status: statusFilter.value || undefined,
        tag: tagFilter.value || undefined,
      })
      if (generation !== citiesGeneration) return
      cities.value = normalizeFoodMapCities(result.map(withCityAdcodes))
      if (selectedCity.value) {
        const refreshedSelection = cities.value.find(
          (city) => city.cityCode === selectedCity.value?.cityCode,
        )
        if (refreshedSelection) selectedCity.value = refreshedSelection
        else clearSelectedCity()
      }
    } catch (error) {
      if (generation !== citiesGeneration) return
      cities.value = []
      clearSelectedCity()
      citiesError.value = errorMessage(error, '暂时无法加载城市，请稍后重试')
    } finally {
      if (generation === citiesGeneration) citiesLoading.value = false
    }
  }

  function requestMembers(cityCode: string, page: number): Promise<PageData<FoodMapMember>> {
    return foodMapApi.listMembers(cityCode, {
      page,
      pageSize: memberPageSize.value,
      keyword: keywordFilter.value.trim() || undefined,
      status: statusFilter.value || undefined,
      tag: tagFilter.value || undefined,
    })
  }

  async function loadCityMembersPage(cityCode: string, page: number, reset: boolean, generation: number) {
    try {
      const result = await requestMembers(cityCode, page)
      if (generation !== membersGeneration || activeMemberCityCode !== cityCode) return false
      members.value = reset
        ? mergeUniqueMembers([], result.items)
        : mergeUniqueMembers(members.value, result.items)
      memberTotal.value = result.total
      memberPage.value = page
      return true
    } catch (error) {
      if (generation !== membersGeneration || activeMemberCityCode !== cityCode) return false
      if (reset) {
        members.value = []
        memberTotal.value = 0
        memberPage.value = 1
      }
      membersError.value = errorMessage(error, '暂时无法加载同学，请稍后重试')
      return false
    } finally {
      if (generation === membersGeneration && activeMemberCityCode === cityCode) {
        membersLoading.value = false
      }
    }
  }

  async function loadMembers(cityCode: string, reset = false) {
    const generation = reset ? ++membersGeneration : membersGeneration
    if (reset) {
      activeMemberCityCode = cityCode
      memberPage.value = 1
      members.value = []
      memberTotal.value = 0
    } else if (!activeMemberCityCode) {
      activeMemberCityCode = cityCode
    }
    membersLoading.value = true
    membersError.value = ''
    const page = reset ? 1 : memberPage.value
    await loadCityMembersPage(cityCode, page, reset, generation)
  }

  async function loadMoreMembers() {
    if (!hasMoreMembers.value || membersLoading.value) return
    const cityCode = selectedCity.value?.cityCode || activeMemberCityCode
    if (cityCode) {
      const generation = membersGeneration
      membersLoading.value = true
      membersError.value = ''
      await loadCityMembersPage(cityCode, memberPage.value + 1, false, generation)
      return
    }
    if (selectedMemberRegion.value) await loadRegionMemberBatch()
  }

  async function selectCity(city: CityAggregation) {
    selectedCity.value = city
    selectedMemberRegion.value = null
    regionCityCursors.value = []
    await loadMembers(city.cityCode, true)
  }

  async function selectMemberRegion(payload: SelectMemberRegionPayload) {
    const generation = ++membersGeneration
    membersLoading.value = false
    activeMemberCityCode = ''
    selectedCity.value = null
    selectedMemberRegion.value = {
      key: payload.key,
      title: payload.title,
      cityCodes: payload.cities.map((city) => city.cityCode),
    }
    memberPage.value = 1
    members.value = []
    membersError.value = ''
    memberTotal.value = payload.cities.reduce((sum, city) => sum + (city.visibleMemberCount || 0), 0)
    regionCityCursors.value = payload.cities.map((city) => {
      const total = city.visibleMemberCount || 0
      return { cityCode: city.cityCode, nextPage: 1, loadedCount: 0, total, done: total <= 0 }
    })
    await loadRegionMemberBatch(true, generation)
  }

  async function loadRegionMemberBatch(reset = false, expectedGeneration = membersGeneration) {
    const region = selectedMemberRegion.value
    if (!region || expectedGeneration !== membersGeneration) return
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
        cityCode, nextPage: 1, loadedCount: 0, total: 0, done: false,
      }))
    }
    const cursorBatch = regionCityCursors.value
      .filter((cursor) => !cursor.done)
      .slice(0, REGION_MEMBER_CITY_BATCH_SIZE)
    if (cursorBatch.length === 0) return

    membersLoading.value = true
    membersError.value = ''
    const results = await Promise.all(cursorBatch.map(async (cursor) => {
      try {
        return { cursor, page: await requestMembers(cursor.cityCode, cursor.nextPage), error: null }
      } catch (error) {
        return { cursor, page: null, error }
      }
    }))
    if (expectedGeneration !== membersGeneration || selectedMemberRegion.value?.key !== region.key) return

    const successfulItems: FoodMapMember[] = []
    const failedCursors: RegionCityMemberCursor[] = []
    let firstError: unknown = null
    results.forEach(({ cursor, page, error }) => {
      if (error || !page) {
        firstError ??= error
        failedCursors.push(cursor)
        return
      }
      successfulItems.push(...page.items)
      cursor.total = page.total
      cursor.loadedCount += page.items.length
      if (page.total <= 0 || page.items.length === 0 || cursor.loadedCount >= page.total) {
        cursor.done = true
      } else {
        cursor.nextPage += 1
      }
    })
    if (failedCursors.length > 0) {
      const failed = new Set(failedCursors)
      regionCityCursors.value = [
        ...regionCityCursors.value.filter((cursor) => !failed.has(cursor)),
        ...failedCursors,
      ]
    }
    members.value = mergeUniqueMembers(reset ? [] : members.value, successfulItems)
    if (firstError) {
      membersError.value = errorMessage(firstError, '部分城市暂时无法加载，请稍后重试')
    }
    membersLoading.value = false
  }

  function clearSelectedCity() {
    membersGeneration += 1
    activeMemberCityCode = ''
    selectedCity.value = null
    selectedMemberRegion.value = null
    regionCityCursors.value = []
    members.value = []
    membersError.value = ''
    memberTotal.value = 0
    memberPage.value = 1
    membersLoading.value = false
  }

  async function reloadSelectedMembers() {
    if (selectedCity.value) {
      await loadMembers(selectedCity.value.cityCode, true)
      return
    }
    if (!selectedMemberRegion.value) return
    const region = selectedMemberRegion.value
    const regionCities = region.key === 'country'
      ? cities.value
      : region.cityCodes
        .map((cityCode) => cities.value.find((city) => city.cityCode === cityCode))
        .filter((city): city is CityAggregation => Boolean(city))
    await selectMemberRegion({ key: region.key, title: region.title, cities: regionCities })
  }

  async function reloadForFilterChange() {
    const generation = ++filterGeneration
    await loadCities()
    if (generation !== filterGeneration) return
    await reloadSelectedMembers()
  }

  async function setStatusFilter(status: AvailabilityStatus | '') {
    statusFilter.value = status
    await reloadForFilterChange()
  }

  async function setTagFilter(tag: FoodTag | '') {
    tagFilter.value = tag
    await reloadForFilterChange()
  }

  async function loadMyProfile() {
    const generation = ++profileGeneration
    myProfileLoading.value = true
    myProfileError.value = ''
    try {
      const result = await foodMapApi.getMyProfile()
      if (generation === profileGeneration) myProfile.value = result
    } catch (error) {
      if (generation !== profileGeneration) return
      myProfile.value = null
      myProfileError.value = errorMessage(error, '加载我的资料失败')
    } finally {
      if (generation === profileGeneration) myProfileLoading.value = false
    }
  }

  async function loadCityCatalog() {
    const generation = ++cityCatalogGeneration
    cityCatalogLoading.value = true
    cityCatalogError.value = ''
    cityCatalogLoaded.value = false
    try {
      const result = await foodMapApi.listCities()
      if (generation !== cityCatalogGeneration) return
      const validated = parseCityCatalogResponse(result)
      if (!validated) {
        cityCatalog.value = []
        cityCatalogError.value = '城市目录数据无效，请稍后重试'
        return
      }
      if (validated.length === 0) {
        cityCatalog.value = []
        cityCatalogError.value = '暂未开放城市'
        return
      }
      cityCatalog.value = validated
      cityCatalogLoaded.value = true
    } catch (error) {
      if (generation !== cityCatalogGeneration) return
      cityCatalog.value = []
      cityCatalogError.value = errorMessage(error, '暂时无法加载城市目录，请稍后重试')
    } finally {
      if (generation === cityCatalogGeneration) cityCatalogLoading.value = false
    }
  }

  async function loadDistrictCatalog(cityCode: string) {
    const generation = ++districtCatalogGeneration
    const normalizedCityCode = cityCode.trim()
    const isValidCityCode = /^\d{6}$/u.test(normalizedCityCode)
    const nextCityCode = isValidCityCode ? normalizedCityCode : null
    const cityChanged = activeDistrictCityCode.value !== nextCityCode

    activeDistrictCityCode.value = nextCityCode
    districtCatalogLoading.value = false
    districtCatalogLoaded.value = false
    districtCatalogError.value = ''
    if (cityChanged || !isValidCityCode) districtCatalog.value = []
    if (!isValidCityCode) {
      districtCatalogError.value = '城市编码无效，请重新选择城市'
      return
    }

    districtCatalogLoading.value = true
    try {
      const result = await foodMapApi.listDistricts(normalizedCityCode)
      if (generation !== districtCatalogGeneration) return
      const validated = parseDistrictCatalogResponse(result, normalizedCityCode)
      if (!validated) {
        districtCatalog.value = []
        districtCatalogError.value = '区县目录数据无效，请稍后重试'
        return
      }
      if (validated.length === 0) {
        districtCatalog.value = []
        districtCatalogError.value = '暂未开放区县'
        return
      }
      districtCatalog.value = validated
      districtCatalogLoaded.value = true
    } catch {
      if (generation !== districtCatalogGeneration) return
      districtCatalog.value = []
      districtCatalogError.value = '暂时无法加载区县目录，请稍后重试'
    } finally {
      if (generation === districtCatalogGeneration) districtCatalogLoading.value = false
    }
  }

  async function loadOptions() {
    const generation = ++optionsGeneration
    optionsLoading.value = true
    optionsError.value = ''
    try {
      const result = await foodMapApi.getOptions()
      if (generation !== optionsGeneration) return
      if (!hasValidFoodMapOptions(result)) {
        options.value = null
        optionsError.value = '地图选项数据无效，请稍后重试'
        return
      }
      options.value = result
    } catch (error) {
      if (generation !== optionsGeneration) return
      options.value = null
      optionsError.value = errorMessage(error, '暂时无法加载地图选项，请稍后重试')
    } finally {
      if (generation === optionsGeneration) optionsLoading.value = false
    }
  }

  async function saveMyProfile(payload: UpdateFoodMapProfilePayload): Promise<boolean> {
    if (myProfileSaving.value) return false
    const generation = ++profileGeneration
    myProfileSaving.value = true
    myProfileError.value = ''
    try {
      const result = await foodMapApi.updateMyProfile(payload)
      if (generation === profileGeneration) myProfile.value = result
      return true
    } catch (error) {
      if (generation === profileGeneration) {
        myProfileError.value = errorMessage(error, '保存资料失败')
      }
      return false
    } finally {
      myProfileSaving.value = false
    }
  }

  async function hideMyProfile(): Promise<boolean> {
    if (myProfileSaving.value) return false
    const generation = ++profileGeneration
    myProfileSaving.value = true
    myProfileError.value = ''
    try {
      const result = await foodMapApi.updateMyVisibility(false)
      if (generation === profileGeneration) myProfile.value = result
      return true
    } catch (error) {
      if (generation === profileGeneration) {
        myProfileError.value = errorMessage(error, '关闭地图展示失败')
      }
      return false
    } finally {
      myProfileSaving.value = false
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
    cities, citiesLoading, citiesError, loadCities,
    members, membersLoading, membersError, memberPage, memberTotal, hasMoreMembers,
    loadMembers, loadMoreMembers, selectedCity, selectedMemberRegion, selectCity,
    selectMemberRegion, clearSelectedCity,
    keywordFilter, statusFilter, tagFilter, setStatusFilter, setTagFilter,
    myProfile, myProfileLoading, myProfileSaving, myProfileError,
    loadMyProfile, saveMyProfile, hideMyProfile,
    cityCatalog, cityCatalogLoading, cityCatalogLoaded, cityCatalogError, loadCityCatalog,
    districtCatalog, districtCatalogLoading, districtCatalogLoaded, districtCatalogError,
    activeDistrictCityCode, loadDistrictCatalog,
    options, optionsLoading, optionsError, loadOptions,
    viewMode, mapAvailable, setViewMode, setMapUnavailable,
  }
}
