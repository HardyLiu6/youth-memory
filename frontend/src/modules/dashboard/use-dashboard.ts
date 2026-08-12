import { computed, ref } from 'vue'
import { activityApi, foodMapApi, userApi } from '@/api'
import type {
  CityCatalogItem,
  FoodMapMember,
  FoodMapOptions,
  MemberActivity,
  MyFoodMapProfile,
  MyProfile,
  PageData,
  UpdateFoodMapProfilePayload,
} from '@/types'
import { isValidCoordinate } from '@/modules/food-map/profile-privacy'

type MapVisibilityState =
  | 'loading'
  | 'visible'
  | 'user-off'
  | 'incomplete'
  | 'admin-hidden'
  | 'error'

type VisibilityMutationResult = 'updated' | 'incomplete' | 'blocked' | 'error' | 'busy'

export interface DashboardDependencies {
  getProfile: () => Promise<MyProfile>
  getMapProfile: () => Promise<MyFoodMapProfile>
  listCities: () => Promise<CityCatalogItem[]>
  getMapOptions: () => Promise<FoodMapOptions>
  listActivities: () => Promise<PageData<MemberActivity>>
  listMembers: (
    cityCode: string,
    params: { page: number; pageSize: number; excludeSelf: boolean },
  ) => Promise<PageData<FoodMapMember>>
  updateVisibility: (visible: false) => Promise<MyFoodMapProfile>
  updateMapProfile: (payload: UpdateFoodMapProfilePayload) => Promise<MyFoodMapProfile>
}

const defaultDependencies: DashboardDependencies = {
  getProfile: userApi.getMyProfile,
  getMapProfile: foodMapApi.getMyProfile,
  listCities: foodMapApi.listCities,
  getMapOptions: foodMapApi.getOptions,
  listActivities: () => activityApi.list({ page: 1, pageSize: 4 }),
  listMembers: (cityCode, params) => foodMapApi.listMembers(cityCode, params),
  updateVisibility: foodMapApi.updateMyVisibility,
  updateMapProfile: foodMapApi.updateMyProfile,
}

function message(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback
}

function isReusableMapProfile(profile: MyFoodMapProfile | null): boolean {
  if (!profile?.cityCode || !profile.availabilityStatus) return false
  if (profile.locationPrecision === 'CITY') return true
  if (!profile.districtCode?.trim()
    || !isValidCoordinate(profile.locationLng, 73, 136)
    || !isValidCoordinate(profile.locationLat, 3, 54)) {
    return false
  }
  return profile.locationPrecision === 'DISTRICT'
    || Boolean(profile.locationText?.trim())
}

/** dashboard 真实 API 编排；每个区块独立失败，不提供静态业务数据回退。 */
export function useDashboard(dependencies: DashboardDependencies = defaultDependencies) {
  const profile = ref<MyProfile | null>(null)
  const mapProfile = ref<MyFoodMapProfile | null>(null)
  const cities = ref<CityCatalogItem[]>([])
  const options = ref<FoodMapOptions | null>(null)
  const members = ref<FoodMapMember[]>([])
  const memberTotal = ref(0)
  const activities = ref<MemberActivity[]>([])
  const activityTotal = ref(0)
  const mapResolved = ref(false)

  const profileLoading = ref(false)
  const mapLoading = ref(false)
  const citiesLoading = ref(false)
  const optionsLoading = ref(false)
  const membersLoading = ref(true)
  const activitiesLoading = ref(false)
  const visibilitySaving = ref(false)

  const profileError = ref('')
  const mapError = ref('')
  const citiesError = ref('')
  const optionsError = ref('')
  const membersError = ref('')
  const activitiesError = ref('')
  const visibilityError = ref('')
  let membersGeneration = 0
  let activitiesGeneration = 0

  const displayName = computed(() =>
    profile.value?.nickname?.trim() || profile.value?.realName?.trim() || '同学')
  const profileCityCode = computed(() => profile.value?.currentCityCode || null)
  const profileCityName = computed(() =>
    cities.value.find(city => city.cityCode === profileCityCode.value)?.cityName || '')
  const mapCityCode = computed(() => {
    if (!mapResolved.value || mapError.value) return null
    return mapProfile.value?.cityCode || profileCityCode.value
  })
  const mapCityName = computed(() =>
    cities.value.find(city => city.cityCode === mapCityCode.value)?.cityName || '')
  const isMapComplete = computed(() => isReusableMapProfile(mapProfile.value))
  const hasCurrentPrivacyConfirmation = computed(() =>
    Boolean(
      options.value
      && mapProfile.value?.privacyPolicyVersion === options.value.privacyPolicyVersion,
    ))
  const isMapEffectivelyVisible = computed(() =>
    Boolean(mapProfile.value?.visible && hasCurrentPrivacyConfirmation.value))
  const mapVisibilityState = computed<MapVisibilityState>(() => {
    if (mapLoading.value) return 'loading'
    if (mapError.value || !mapProfile.value) return 'error'
    if (mapProfile.value.moderationStatus === 'HIDDEN') return 'admin-hidden'
    if (!isMapComplete.value) return 'incomplete'
    if (mapProfile.value.visible && optionsLoading.value) return 'loading'
    if (mapProfile.value.visible && optionsError.value) return 'error'
    return isMapEffectivelyVisible.value ? 'visible' : 'user-off'
  })

  async function loadProfile(): Promise<boolean> {
    profileLoading.value = true
    profileError.value = ''
    try {
      profile.value = await dependencies.getProfile()
      return true
    } catch (error) {
      profile.value = null
      profileError.value = message(error, '暂时无法加载个人资料')
      return false
    } finally {
      profileLoading.value = false
    }
  }

  async function loadMapProfile(): Promise<boolean> {
    mapLoading.value = true
    mapResolved.value = false
    mapError.value = ''
    try {
      mapProfile.value = await dependencies.getMapProfile()
      mapResolved.value = true
      return true
    } catch (error) {
      mapProfile.value = null
      mapResolved.value = true
      mapError.value = message(error, '暂时无法加载蹭饭资料')
      return false
    } finally {
      mapLoading.value = false
    }
  }

  async function loadCities(): Promise<boolean> {
    citiesLoading.value = true
    citiesError.value = ''
    try {
      cities.value = await dependencies.listCities()
      return true
    } catch (error) {
      cities.value = []
      citiesError.value = message(error, '暂时无法加载城市')
      return false
    } finally {
      citiesLoading.value = false
    }
  }

  async function loadOptions(): Promise<boolean> {
    if (optionsLoading.value) return false
    optionsLoading.value = true
    optionsError.value = ''
    try {
      options.value = await dependencies.getMapOptions()
      return true
    } catch (error) {
      options.value = null
      optionsError.value = message(error, '暂时无法加载隐私说明')
      return false
    } finally {
      optionsLoading.value = false
    }
  }

  async function loadActivities() {
    const generation = ++activitiesGeneration
    activitiesLoading.value = true
    activitiesError.value = ''
    try {
      const page = await dependencies.listActivities()
      if (generation !== activitiesGeneration) return
      activities.value = page.items
      activityTotal.value = page.total
    } catch (error) {
      if (generation !== activitiesGeneration) return
      activities.value = []
      activityTotal.value = 0
      activitiesError.value = message(error, '暂时无法加载最近动态')
    } finally {
      if (generation === activitiesGeneration) activitiesLoading.value = false
    }
  }

  async function loadMembers() {
    const generation = ++membersGeneration
    membersLoading.value = true
    members.value = []
    memberTotal.value = 0
    membersError.value = ''
    try {
      if (mapError.value) {
        membersError.value = '暂时无法确定蹭饭城市'
        return
      }
      const cityCode = mapCityCode.value
      if (!cityCode) return
      const page = await dependencies.listMembers(cityCode, {
        page: 1,
        pageSize: 4,
        excludeSelf: true,
      })
      if (generation !== membersGeneration) return
      members.value = page.items
      memberTotal.value = page.total
    } catch (error) {
      if (generation !== membersGeneration) return
      membersError.value = message(error, '暂时无法加载同城同学')
    } finally {
      if (generation === membersGeneration) membersLoading.value = false
    }
  }

  async function load() {
    const memberDependencies = Promise.all([
      loadProfile(),
      loadMapProfile(),
      loadCities(),
    ]).then(() => loadMembers())

    await Promise.all([
      memberDependencies,
      loadOptions(),
      loadActivities(),
    ])
  }

  async function retryProfile() {
    if (await loadProfile()) await loadMembers()
  }

  async function retryMapProfile() {
    if (await loadMapProfile()) await loadMembers()
  }

  async function retryCities() {
    if (await loadCities()) await loadMembers()
  }

  async function retryMembers() {
    if (mapError.value) {
      await retryMapProfile()
      return
    }
    await loadMembers()
  }

  async function setMapVisible(visible: boolean): Promise<VisibilityMutationResult> {
    if (visibilitySaving.value) return 'busy'
    const current = mapProfile.value
    if (!current || mapError.value) return 'error'
    if (visible && current.moderationStatus === 'HIDDEN') return 'blocked'
    if (visible && !isMapComplete.value) return 'incomplete'
    if (visible && (!options.value || optionsError.value)) return 'error'
    if ((visible && isMapEffectivelyVisible.value) || (!visible && !current.visible)) return 'updated'

    visibilitySaving.value = true
    visibilityError.value = ''
    try {
      if (!visible) {
        mapProfile.value = await dependencies.updateVisibility(false)
      } else {
        const payload: UpdateFoodMapProfilePayload = {
          cityCode: current.cityCode!,
          locationPrecision: current.locationPrecision,
          availabilityStatus: current.availabilityStatus!,
          foodTags: [...current.foodTags],
          visible: true,
          privacyPolicyVersion: options.value!.privacyPolicyVersion,
        }
        if (current.locationLat != null) payload.locationLat = current.locationLat
        if (current.locationLng != null) payload.locationLng = current.locationLng
        if (current.locationPrecision !== 'CITY') {
          if (current.districtCode != null) payload.districtCode = current.districtCode
          payload.markerLabel = null
        }
        if (current.message) payload.message = current.message
        mapProfile.value = await dependencies.updateMapProfile(payload)
      }
      await Promise.all([loadMembers(), loadActivities()])
      return 'updated'
    } catch (error) {
      visibilityError.value = message(error, visible ? '暂时无法开启展示' : '暂时无法关闭展示')
      return 'error'
    } finally {
      visibilitySaving.value = false
    }
  }

  return {
    profile,
    mapProfile,
    cities,
    options,
    members,
    memberTotal,
    activities,
    activityTotal,
    profileLoading,
    mapLoading,
    citiesLoading,
    optionsLoading,
    membersLoading,
    activitiesLoading,
    visibilitySaving,
    profileError,
    mapError,
    citiesError,
    optionsError,
    membersError,
    activitiesError,
    visibilityError,
    displayName,
    profileCityCode,
    profileCityName,
    mapCityCode,
    mapCityName,
    isMapComplete,
    mapVisibilityState,
    load,
    retryProfile,
    retryMapProfile,
    retryCities,
    retryOptions: loadOptions,
    retryMembers,
    retryActivities: loadActivities,
    setMapVisible,
  }
}
