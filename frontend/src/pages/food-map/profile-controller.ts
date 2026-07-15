import { computed, ref } from 'vue'
import { parseCityCatalogResponse } from '@/modules/food-map/city-catalog'
import type {
  CityCatalogItem,
  FoodMapOptions,
  MyFoodMapProfile,
  UpdateFoodMapProfilePayload,
} from '@/types'
import {
  buildFoodMapProfilePayload,
  createFoodMapProfileDraft,
  hasValidFoodMapOptions,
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
  const loading = ref(false)
  const saving = ref(false)
  const error = ref('')
  const loaded = ref(false)
  const ready = computed(() => loaded.value
    && profile.value !== null
    && hasValidFoodMapOptions(options.value))
  let operationGeneration = 0

  async function load(draft: FoodMapProfileDraft): Promise<boolean> {
    const generation = ++operationGeneration
    const draftSnapshot = serializeFoodMapDraft(draft)
    // 重新加载建立新的 UI 基线，在途保存仍可在后端完成，但不再拥有页面回写权。
    saving.value = false
    loading.value = true
    loaded.value = false
    error.value = ''
    try {
      const [profileResult, optionsResult, citiesResult] = await Promise.all([
        dependencies.getProfile(), dependencies.getOptions(), dependencies.listCities(),
      ])
      if (generation !== operationGeneration) return false
      const normalizedProfile = parseProfileResponse(profileResult)
      const normalizedOptions = hasValidFoodMapOptions(optionsResult as FoodMapOptions)
        ? optionsResult as FoodMapOptions
        : null
      const normalizedCities = parseCityCatalogResponse(citiesResult)
      if (!normalizedProfile || !normalizedOptions || !normalizedCities) {
        error.value = '蹭饭资料数据无效，请稍后重试'
        return false
      }
      profile.value = normalizedProfile
      options.value = normalizedOptions
      cities.value = normalizedCities
      loaded.value = true
      if (serializeFoodMapDraft(draft) === draftSnapshot) {
        Object.assign(draft, createFoodMapProfileDraft(normalizedProfile))
      }
      return true
    } catch {
      if (generation === operationGeneration) error.value = '暂时无法加载蹭饭资料，请稍后重试'
      return false
    } finally {
      if (generation === operationGeneration) loading.value = false
    }
  }

  async function save(
    draft: FoodMapProfileDraft,
    consentChecked: boolean,
  ): Promise<FoodMapProfileSaveResult> {
    if (!ready.value || !profile.value || !options.value) {
      return { ok: false, error: error.value || '蹭饭资料尚未加载完成' }
    }
    if (saving.value) return { ok: false, error: '正在保存，请稍候' }

    const isClosing = profile.value.visible && !draft.visible
    let payload: UpdateFoodMapProfilePayload | null = null
    if (!isClosing) {
      const built = buildFoodMapProfilePayload(
        draft, profile.value, options.value, cities.value, consentChecked,
      )
      if (!built.ok) return built
      payload = built.payload
    }

    const snapshot = serializeFoodMapDraft(draft)
    const generation = ++operationGeneration
    saving.value = true
    error.value = ''
    try {
      const response = isClosing
        ? await dependencies.updateVisibility(false)
        : await dependencies.updateProfile(payload as UpdateFoodMapProfilePayload)
      if (generation !== operationGeneration) {
        return { ok: false, error: '蹭饭资料已重新加载', stale: true }
      }
      const stored = parseProfileResponse(response)
      if (!stored) return { ok: false, error: '保存结果无效，请重新加载' }
      profile.value = stored
      const changedDuringRequest = serializeFoodMapDraft(draft) !== snapshot
      const hasOtherClosingEdits = isClosing
        && serializeFoodMapDraft(draft) !== serializeFoodMapDraft(createFoodMapProfileDraft(stored))
      const dirty = changedDuringRequest || hasOtherClosingEdits
      if (!dirty) Object.assign(draft, createFoodMapProfileDraft(stored))
      return { ok: true, dirty }
    } catch {
      if (generation !== operationGeneration) {
        return { ok: false, error: '蹭饭资料已重新加载', stale: true }
      }
      error.value = '保存资料失败，请稍后重试'
      return { ok: false, error: error.value }
    } finally {
      if (generation === operationGeneration) saving.value = false
    }
  }

  return { profile, options, cities, loading, saving, error, ready, load, save }
}

function parseProfileResponse(value: unknown): MyFoodMapProfile | null {
  if (!value || typeof value !== 'object') return null
  const item = value as Record<string, unknown>
  if ((item.cityCode !== null && typeof item.cityCode !== 'string')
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
