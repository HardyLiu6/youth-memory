import type {
  AvailabilityStatus,
  CityCatalogItem,
  FoodMapOptions,
  FoodTag,
  LocationPrecision,
  MyFoodMapProfile,
  UpdateFoodMapProfilePayload,
} from '@/types'

/** 两个地图资料编辑入口共享的隐私敏感草稿。 */
export interface FoodMapProfileDraft {
  cityCode: string
  locationLat?: number
  locationLng?: number
  locationText?: string
  locationPrecision: LocationPrecision
  locationConfirmed: boolean
  availabilityStatus: AvailabilityStatus
  foodTags: FoodTag[]
  message: string
  visible: boolean
}

export type FoodMapPayloadResult =
  | { ok: true, payload: UpdateFoodMapProfilePayload }
  | { ok: false, error: string }

const PRECISION_RANK: Record<LocationPrecision, number> = {
  CITY: 0,
  DISTRICT: 1,
  PRECISE: 2,
}

/** 对齐后端首次创建、重新开启、协议漂移和精度升级的确认规则。 */
export function needsPrivacyConfirmation(
  baseline: MyFoodMapProfile | null,
  draft: FoodMapProfileDraft,
  options: FoodMapOptions,
): boolean {
  if (!draft.visible) return false
  return baseline == null
    || baseline.cityCode == null
    || !baseline.visible
    || baseline.privacyPolicyVersion !== options.privacyPolicyVersion
    || PRECISION_RANK[draft.locationPrecision] > PRECISION_RANK[baseline.locationPrecision || 'CITY']
}

/** 按完整 PUT 契约构造 payload，并在本地阻止不受控或未经确认的数据。 */
export function buildFoodMapProfilePayload(
  draft: FoodMapProfileDraft,
  baseline: MyFoodMapProfile | null,
  options: FoodMapOptions,
  cities: CityCatalogItem[],
  consentChecked: boolean,
): FoodMapPayloadResult {
  const availabilityStatuses = Array.isArray(options.availabilityStatuses)
    ? options.availabilityStatuses
    : []
  const foodTags = Array.isArray(options.foodTags) ? options.foodTags : []
  if (!cities.some((city) => city.cityCode === draft.cityCode)) {
    return { ok: false, error: '请选择受支持的城市' }
  }
  if (!availabilityStatuses.includes(draft.availabilityStatus)) {
    return { ok: false, error: '请选择有效的约饭状态' }
  }
  if (draft.foodTags.some((tag) => !foodTags.includes(tag))) {
    return { ok: false, error: '请选择有效的地图标签' }
  }
  if (!isLocationPrecision(draft.locationPrecision)) {
    return { ok: false, error: '请选择有效的位置精度' }
  }
  if (needsPrivacyConfirmation(baseline, draft, options) && !consentChecked) {
    return { ok: false, error: '请确认蹭饭地图隐私说明' }
  }
  if (draft.locationPrecision !== 'CITY' && !draft.locationConfirmed) {
    return { ok: false, error: '请先选择并确认本次位置' }
  }
  if (draft.locationPrecision !== 'CITY' && (
    !isValidCoordinate(draft.locationLat, 3, 54)
    || !isValidCoordinate(draft.locationLng, 73, 136)
    || !draft.locationText?.trim()
  )) {
    return { ok: false, error: '位置数据无效，请重新选择' }
  }

  return {
    ok: true,
    payload: {
      cityCode: draft.cityCode,
      locationLat: draft.locationPrecision === 'CITY' ? undefined : draft.locationLat,
      locationLng: draft.locationPrecision === 'CITY' ? undefined : draft.locationLng,
      locationText: draft.locationPrecision === 'CITY' ? undefined : draft.locationText?.trim(),
      locationPrecision: draft.locationPrecision,
      availabilityStatus: draft.availabilityStatus,
      foodTags: [...draft.foodTags],
      message: draft.message.trim(),
      visible: draft.visible,
      privacyPolicyVersion: options.privacyPolicyVersion,
    },
  }
}

export function isLocationPrecision(value: unknown): value is LocationPrecision {
  return value === 'CITY' || value === 'DISTRICT' || value === 'PRECISE'
}

export function isValidCoordinate(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max
}
