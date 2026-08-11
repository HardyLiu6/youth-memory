import type {
  AvailabilityStatus,
  CityCatalogItem,
  DistrictCatalogItem,
  FoodMapOptions,
  FoodTag,
  LocationPrecision,
  MyFoodMapProfile,
  UpdateFoodMapProfilePayload,
} from '@/types'

/** 两个地图资料编辑入口共享的隐私敏感草稿。 */
export interface FoodMapProfileDraft {
  cityCode: string
  districtCode: string
  locationLat?: number
  locationLng?: number
  markerLabel: string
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
  districts: DistrictCatalogItem[],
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
  const reusesSavedLocation = hasSameLocationIdentity(draft, baseline)
  if (draft.locationPrecision !== 'CITY' && !draft.locationConfirmed && !reusesSavedLocation) {
    return { ok: false, error: '请先选择并确认本次位置' }
  }
  if (draft.locationPrecision !== 'CITY' && (
    !districts.some(district => district.cityCode === draft.cityCode
      && district.districtCode === draft.districtCode)
  )) {
    return { ok: false, error: '请选择受支持的区县' }
  }
  if (draft.locationPrecision !== 'CITY' && (
    !isValidCoordinate(draft.locationLat, 3, 54)
    || !isValidCoordinate(draft.locationLng, 73, 136)
  )) {
    return { ok: false, error: '位置数据无效，请重新选择' }
  }
  const markerLabel = draft.markerLabel.trim()
  if (draft.locationPrecision === 'PRECISE'
    && !reusesSavedLocation
    && (markerLabel.length < 1 || markerLabel.length > 80)) {
    return { ok: false, error: '请填写 1 至 80 个字的标记点名称' }
  }

  return {
    ok: true,
    payload: {
      cityCode: draft.cityCode,
      districtCode: draft.locationPrecision === 'CITY' ? null : draft.districtCode,
      locationLat: draft.locationPrecision === 'CITY' ? null : draft.locationLat,
      locationLng: draft.locationPrecision === 'CITY' ? null : draft.locationLng,
      markerLabel: draft.locationPrecision === 'PRECISE' && !reusesSavedLocation
        ? markerLabel
        : null,
      locationPrecision: draft.locationPrecision,
      availabilityStatus: draft.availabilityStatus,
      foodTags: [...draft.foodTags],
      message: draft.message.trim(),
      visible: draft.visible,
      privacyPolicyVersion: options.privacyPolicyVersion,
    },
  }
}

/** 服务端已保存的位置身份可以在非位置编辑时原样复用。 */
export function hasSameLocationIdentity(
  draft: FoodMapProfileDraft,
  baseline: MyFoodMapProfile | null,
): boolean {
  return baseline !== null
    && draft.locationPrecision !== 'CITY'
    && baseline.locationPrecision === draft.locationPrecision
    && baseline.cityCode === draft.cityCode
    && baseline.districtCode === draft.districtCode
    && baseline.locationLat === draft.locationLat
    && baseline.locationLng === draft.locationLng
    && (draft.locationPrecision !== 'PRECISE' || draft.markerLabel.trim() === '')
}

export function isLocationPrecision(value: unknown): value is LocationPrecision {
  return value === 'CITY' || value === 'DISTRICT' || value === 'PRECISE'
}

export function isValidCoordinate(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max
}
