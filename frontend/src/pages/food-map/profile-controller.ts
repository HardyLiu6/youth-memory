import { computed, ref } from 'vue'
import { parseCityCatalogResponse } from '@/modules/food-map/city-catalog'
import { parseDistrictCatalogResponse } from '@/modules/food-map/district-catalog'
import { hasValidFoodMapOptions } from '@/modules/food-map/options'
import type {
  CityCatalogItem,
  DistrictCatalogItem,
  FoodMapOptions,
  LocationPrecision,
  MyFoodMapProfile,
  UpdateFoodMapProfilePayload,
} from '@/types'
import {
  buildFoodMapProfilePayload,
  createFoodMapProfileDraft,
  serializeFoodMapDraft,
  type FoodMapProfileDraft,
} from './profile-runtime'

export const PRECISE_LOCATION_DISCLOSURE =
  '开启精确地址后，已验证同学可以在地图上看到你选定的位置点。系统不会持续获取你的实时定位；当前位置辅助仅在你主动点击时用于本次填充，可随时关闭或调整精度。'
export const CITY_LOCATION_CONSENT = '我已了解并同意仅展示城市级位置信息。'
export const PRECISE_LOCATION_CONSENT = '我已阅读并确认本次地图隐私说明与位置精度。'

export interface FoodMapProfileControllerDependencies {
  getProfile: () => Promise<unknown>
  getOptions: () => Promise<unknown>
  listCities: () => Promise<unknown>
  listDistricts: (cityCode: string) => Promise<unknown>
  updateProfile: (payload: UpdateFoodMapProfilePayload) => Promise<unknown>
  updateVisibility: (visible: false) => Promise<unknown>
}

export type FoodMapProfileSaveResult =
  | { ok: true, dirty: boolean }
  | { ok: false, error: string, stale?: boolean }

/** 页面实际使用的三依赖加载、保存分流与迟到响应控制器。 */
export function createFoodMapProfileController(dependencies: FoodMapProfileControllerDependencies) {
  const profile = ref<MyFoodMapProfile | null>(null)
  const options = ref<FoodMapOptions | null>(null)
  const cities = ref<CityCatalogItem[]>([])
  const districts = ref<DistrictCatalogItem[]>([])
  const activeDistrictCityCode = ref<string | null>(null)
  const districtLoading = ref(false)
  const districtError = ref('')
  const loading = ref(false)
  const saving = ref(false)
  const error = ref('')
  const loaded = ref(false)
  const ready = computed(() => loaded.value
    && profile.value !== null
    && hasValidFoodMapOptions(options.value)
    && cities.value.length > 0)
  let loadGeneration = 0
  let districtGeneration = 0
  let mutationInFlight = false
  let disposed = false

  async function load(draft: FoodMapProfileDraft): Promise<boolean> {
    if (disposed || mutationInFlight) return false
    const generation = ++loadGeneration
    const draftSnapshot = serializeFoodMapDraft(draft)
    loading.value = true
    loaded.value = false
    error.value = ''
    try {
      const [profileResult, optionsResult, citiesResult] = await Promise.all([
        dependencies.getProfile(), dependencies.getOptions(), dependencies.listCities(),
      ])
      if (!canWriteLoad(generation)) return false
      const normalizedProfile = parseProfileResponse(profileResult)
      const normalizedOptions = hasValidFoodMapOptions(optionsResult as FoodMapOptions)
        ? optionsResult as FoodMapOptions
        : null
      const normalizedCities = parseCityCatalogResponse(citiesResult)
      if (!normalizedProfile || !normalizedOptions || !normalizedCities) {
        error.value = '蹭饭资料数据无效，请稍后重试'
        return false
      }
      if (normalizedCities.length === 0) {
        error.value = '暂未开放城市'
        return false
      }
      if (normalizedProfile.locationPrecision !== 'CITY') {
        if (!normalizedProfile.cityCode || !normalizedProfile.districtCode) {
          error.value = '已保存区县不完整，请重新选择'
          return false
        }
        const districtLoaded = await loadDistricts(normalizedProfile.cityCode)
        if (!canWriteLoad(generation)) return false
        if (!districtLoaded) {
          error.value = districtError.value || '暂时无法加载区县目录，请稍后重试'
          return false
        }
        if (!districts.value.some(district => district.cityCode === normalizedProfile.cityCode
          && district.districtCode === normalizedProfile.districtCode)) {
          error.value = '已保存区县不在当前开放目录中，请重新选择'
          return false
        }
      } else {
        clearDistricts()
      }
      if (!canWriteLoad(generation)) return false
      profile.value = normalizedProfile
      options.value = normalizedOptions
      cities.value = normalizedCities
      loaded.value = true
      if (serializeFoodMapDraft(draft) === draftSnapshot) {
        Object.assign(draft, createFoodMapProfileDraft(normalizedProfile))
      }
      return true
    } catch {
      if (canWriteLoad(generation)) error.value = '暂时无法加载蹭饭资料，请稍后重试'
      return false
    } finally {
      if (canWriteLoad(generation)) loading.value = false
    }
  }

  async function save(
    draft: FoodMapProfileDraft,
    consentChecked: boolean,
  ): Promise<FoodMapProfileSaveResult> {
    if (disposed) return { ok: false, error: '页面已关闭', stale: true }
    if (mutationInFlight) return { ok: false, error: '正在保存，请稍候' }
    if (!ready.value || !profile.value || !options.value) {
      return { ok: false, error: error.value || '蹭饭资料尚未加载完成' }
    }

    const isClosing = profile.value.visible && !draft.visible
    let payload: UpdateFoodMapProfilePayload | null = null
    if (!isClosing) {
      const built = buildFoodMapProfilePayload(
        draft, profile.value, options.value, cities.value, districts.value,
        consentChecked,
      )
      if (!built.ok) return built
      payload = built.payload
    }

    const snapshot = serializeFoodMapDraft(draft)
    mutationInFlight = true
    saving.value = true
    error.value = ''
    let mutationFailed = false
    let reconcileFailed = false
    let refreshed: MyFoodMapProfile | null = null
    try {
      try {
        if (isClosing) await dependencies.updateVisibility(false)
        else await dependencies.updateProfile(payload as UpdateFoodMapProfilePayload)
      } catch {
        mutationFailed = true
      }

      if (disposed) return { ok: false, error: '页面已关闭', stale: true }
      try {
        refreshed = parseProfileResponse(await dependencies.getProfile())
        reconcileFailed = refreshed === null
      } catch {
        reconcileFailed = true
      }
      if (disposed) return { ok: false, error: '页面已关闭', stale: true }

      if (refreshed) profile.value = refreshed
      const changedDuringRequest = serializeFoodMapDraft(draft) !== snapshot
      const hasOtherClosingEdits = isClosing
        && refreshed !== null
        && serializeFoodMapDraft(draft) !== serializeFoodMapDraft(createFoodMapProfileDraft(refreshed))
      const dirty = mutationFailed || changedDuringRequest || hasOtherClosingEdits
      if (!dirty && refreshed) Object.assign(draft, createFoodMapProfileDraft(refreshed))

      if (mutationFailed) {
        error.value = '保存资料失败，请稍后重试'
        return { ok: false, error: error.value }
      }
      if (reconcileFailed) {
        error.value = '资料已提交，但暂时无法刷新，请稍后重试'
        return { ok: false, error: error.value }
      }
      return { ok: true, dirty }
    } finally {
      mutationInFlight = false
      if (!disposed) saving.value = false
    }
  }

  function dispose(): void {
    disposed = true
    loadGeneration++
    districtGeneration++
    districtLoading.value = false
  }

  function clearDistricts(): void {
    districtGeneration++
    districts.value = []
    activeDistrictCityCode.value = null
    districtLoading.value = false
    districtError.value = ''
  }

  async function ensureDistrictsForPrecision(
    cityCode: string,
    precision: LocationPrecision,
  ): Promise<boolean> {
    if (precision === 'CITY') {
      clearDistricts()
      return true
    }
    const normalizedCityCode = cityCode.trim()
    if (activeDistrictCityCode.value === normalizedCityCode
      && districts.value.length > 0
      && !districtError.value) return true
    return loadDistricts(normalizedCityCode)
  }

  async function loadDistricts(cityCode: string): Promise<boolean> {
    const normalizedCityCode = cityCode.trim()
    const generation = ++districtGeneration
    districts.value = []
    activeDistrictCityCode.value = null
    districtLoading.value = false
    districtError.value = ''
    if (!/^\d{6}$/u.test(normalizedCityCode)) {
      districtError.value = '城市编码无效，请重新选择城市'
      return false
    }
    districtLoading.value = true
    try {
      const parsed = parseDistrictCatalogResponse(
        await dependencies.listDistricts(normalizedCityCode),
        normalizedCityCode,
      )
      if (disposed || generation !== districtGeneration) return false
      if (!parsed) {
        districtError.value = '区县目录数据无效，请稍后重试'
        return false
      }
      if (parsed.length === 0) {
        districtError.value = '暂未开放区县'
        return false
      }
      districts.value = parsed
      activeDistrictCityCode.value = normalizedCityCode
      return true
    } catch {
      if (!disposed && generation === districtGeneration) {
        districtError.value = '暂时无法加载区县目录，请稍后重试'
      }
      return false
    } finally {
      if (!disposed && generation === districtGeneration) districtLoading.value = false
    }
  }

  function canWriteLoad(generation: number): boolean {
    return !disposed && generation === loadGeneration
  }

  return {
    profile, options, cities, districts, activeDistrictCityCode, districtLoading, districtError,
    loading, saving, error, ready, load, loadDistricts, ensureDistrictsForPrecision,
    save, dispose,
  }
}

function parseProfileResponse(value: unknown): MyFoodMapProfile | null {
  if (!value || typeof value !== 'object') return null
  const item = value as Record<string, unknown>
  if ((item.cityCode !== null && typeof item.cityCode !== 'string')
    || (item.districtCode !== null && typeof item.districtCode !== 'string')
    || !isPrecision(item.locationPrecision)
    || (item.availabilityStatus !== null && !isAvailability(item.availabilityStatus))
    || !Array.isArray(item.foodTags)
    || typeof item.visible !== 'boolean'
    || (item.moderationStatus !== 'NORMAL' && item.moderationStatus !== 'HIDDEN')) return null
  return value as MyFoodMapProfile
}

function isPrecision(value: unknown): boolean {
  return value === 'CITY' || value === 'DISTRICT' || value === 'PRECISE'
}

function isAvailability(value: unknown): boolean {
  return value === 'OPEN_TO_MEET' || value === 'LIMITED_AVAILABILITY' || value === 'PASSING_BY'
}
