import type {
  AvailabilityStatus,
  CityCatalogItem,
  FoodMapOptions,
  FoodTag,
  LocationPrecision,
  MyFoodMapProfile,
  UpdateFoodMapProfilePayload,
} from '@/types'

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

export interface LocatedPositionInput {
  longitude: number
  latitude: number
  formattedAddress: string
  cityCode: string
}

export interface ControlledLocationSelectionInput {
  city: CityCatalogItem
  districtName: string
  precision: Exclude<LocationPrecision, 'CITY'>
  markerColumn: 0 | 1 | 2
  markerRow: 0 | 1 | 2
  preciseLabel?: string
}

interface LocatedAddressValue {
  province: string
  provinceCode?: string
  city: string
  cityCode: string
  cityAdcode?: string
  district: string
  districtCode?: string
}

interface LocatedAddressTextInput {
  formattedAddress: string
  address: LocatedAddressValue | null
}

export type FoodMapPayloadResult =
  | { ok: true, payload: UpdateFoodMapProfilePayload }
  | { ok: false, error: string }

const PRECISION_RANK: Record<LocationPrecision, number> = {
  CITY: 0,
  DISTRICT: 1,
  PRECISE: 2,
}

export { hasValidFoodMapOptions } from '@/modules/food-map/options'

/**
 * 以受控城市中心为基准，把用户在九宫格中的真实选点换算成一次候选坐标。
 * 该坐标不是区县中心；页面会明确提示为用户选择的大致标记点，并要求二次确认。
 */
export function buildControlledLocationSelection(
  input: ControlledLocationSelectionInput,
): LocatedPositionInput | null {
  const districtName = input.districtName.trim()
  const preciseLabel = input.preciseLabel?.trim() || ''
  const formattedAddress = input.precision === 'DISTRICT'
    ? [input.city.cityName.trim(), districtName, '用户确认点'].filter(Boolean).join(' ')
    : preciseLabel
  const gridValueIsValid = [input.markerColumn, input.markerRow]
    .every(value => Number.isInteger(value) && value >= 0 && value <= 2)
  if (!input.city.cityCode.trim()
    || !districtName
    || !formattedAddress
    || !gridValueIsValid
    || !Number.isFinite(input.city.longitude)
    || !Number.isFinite(input.city.latitude)) return null
  return {
    cityCode: input.city.cityCode,
    longitude: Number((input.city.longitude + (input.markerColumn - 1) * 0.02).toFixed(7)),
    latitude: Number((input.city.latitude + (1 - input.markerRow) * 0.015).toFixed(7)),
    formattedAddress,
  }
}

/** 将定位地址映射回后端受控目录，兼容直辖市行政编码层级差异。 */
export function resolveLocatedCityCode(
  address: LocatedAddressValue | null,
  cities: CityCatalogItem[],
): string {
  if (!address) return ''
  const direct = cities.find((city) => city.cityCode === address.cityCode
    || Boolean(address.cityAdcode && city.cityAdcode === address.cityAdcode))
  if (direct) return direct.cityCode

  const locatedCity = normalizeRegionName(address.city)
  const locatedProvince = normalizeRegionName(address.province)
  return cities.find((city) => normalizeRegionName(city.cityName) === locatedCity
    && normalizeRegionName(city.provinceName) === locatedProvince)?.cityCode || ''
}

/** 区级只保留省市区，精确标记点才保留用户选择的完整地址文本。 */
export function locationTextForPrecision(
  precision: Exclude<LocationPrecision, 'CITY'>,
  located: LocatedAddressTextInput,
): string {
  if (precision === 'PRECISE') return located.formattedAddress.trim()
  if (!located.address) return ''
  return [located.address.province, located.address.city, located.address.district]
    .map((part) => part.trim())
    .filter((part, index, all) => Boolean(part) && all.indexOf(part) === index)
    .join(' ')
}

/** 从服务端资料创建草稿，但不把历史坐标当成本次用户确认的位置。 */
export function createFoodMapProfileDraft(
  profile: MyFoodMapProfile | null,
): FoodMapProfileDraft {
  const locationPrecision = profile?.locationPrecision
  const foodTags = profile?.foodTags
  return {
    cityCode: profile?.cityCode || '',
    locationPrecision: isLocationPrecision(locationPrecision) ? locationPrecision : 'CITY',
    locationConfirmed: false,
    availabilityStatus: profile?.availabilityStatus || 'OPEN_TO_MEET',
    foodTags: Array.isArray(foodTags) ? [...foodTags] : [],
    message: profile?.message || '',
    visible: profile?.visible === true,
  }
}

/** 切换精度会撤销本次位置确认；切回城市级会立即清除位置。 */
export function setLocationPrecision(
  draft: FoodMapProfileDraft,
  precision: LocationPrecision,
): void {
  draft.locationPrecision = precision
  draft.locationConfirmed = false
  draft.locationLat = undefined
  draft.locationLng = undefined
  draft.locationText = undefined
}

/** 接受一次用户主动触发的定位结果，但仍需用户单独确认后才能提交。 */
export function applyLocatedPosition(
  draft: FoodMapProfileDraft,
  located: LocatedPositionInput,
): boolean {
  const valid = Number.isFinite(located.latitude)
    && Number.isFinite(located.longitude)
    && located.latitude >= 3
    && located.latitude <= 54
    && located.longitude >= 73
    && located.longitude <= 136
    && located.formattedAddress.trim().length > 0
    && located.cityCode === draft.cityCode
  if (!valid) return false

  draft.locationLat = located.latitude
  draft.locationLng = located.longitude
  draft.locationText = located.formattedAddress.trim()
  draft.locationConfirmed = false
  return true
}

/** 明确确认当前草稿中的这一次位置。 */
export function confirmLocatedPosition(draft: FoodMapProfileDraft): boolean {
  const valid = draft.locationPrecision !== 'CITY'
    && isValidCoordinate(draft.locationLat, 3, 54)
    && isValidCoordinate(draft.locationLng, 73, 136)
    && Boolean(draft.locationText?.trim())
  draft.locationConfirmed = valid
  return valid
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

export function serializeFoodMapDraft(draft: FoodMapProfileDraft): string {
  return JSON.stringify(draft)
}

function isLocationPrecision(value: unknown): value is LocationPrecision {
  return value === 'CITY' || value === 'DISTRICT' || value === 'PRECISE'
}

function isValidCoordinate(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max
}

function normalizeRegionName(value: string): string {
  return value.trim().replace(/(?:省|市)$/u, '')
}
