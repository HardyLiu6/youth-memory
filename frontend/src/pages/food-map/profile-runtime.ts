import type {
  CityCatalogItem,
  LocationPrecision,
  MyFoodMapProfile,
} from '@/types'
import {
  isLocationPrecision,
  isValidCoordinate,
  type FoodMapProfileDraft,
} from '@/modules/food-map/profile-privacy'

export {
  buildFoodMapProfilePayload,
  needsPrivacyConfirmation,
  type FoodMapPayloadResult,
  type FoodMapProfileDraft,
} from '@/modules/food-map/profile-privacy'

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

export interface ProfileLocationSummaryInput {
  city: string
  district: string
  precision: LocationPrecision
  locationText: string
  locationLng: string
  locationLat: string
  hasCandidate: boolean
  locationConfirmed: boolean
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
  const formattedAddress = [
    input.city.cityName.trim(),
    districtName,
    input.precision === 'DISTRICT' ? '用户确认点' : preciseLabel,
  ].filter(Boolean).join(' ')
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

/** 区分本次候选点与服务端既有位置，避免把已保存坐标误报成“待选点”。 */
export function profileLocationSummary(input: ProfileLocationSummaryInput): string {
  const city = input.city.trim()
  if (!city) return '请先选择受支持的城市'
  if (input.precision === 'CITY') return `${city} · 仅城市级公开（不展示区县或精确位置）`

  const candidateState = input.locationConfirmed ? '已确认' : '待确认'
  const locationLng = Number(input.locationLng)
  const locationLat = Number(input.locationLat)
  const hasPersistedLocation = Boolean(
    input.locationText.trim()
    && input.locationLng.trim()
    && input.locationLat.trim()
    && isValidCoordinate(locationLng, 73, 136)
    && isValidCoordinate(locationLat, 3, 54),
  )
  if (input.precision === 'DISTRICT') {
    const district = input.district.trim() || '区级位置'
    if (input.hasCandidate) {
      return `${city} · ${district} · 本次候选 · ${candidateState} · 尚未保存（区级位置，不展示门牌号）`
    }
    return hasPersistedLocation
      ? `${city} · ${district} · 已保存区级位置（不展示门牌号）`
      : `${city} · ${district} · 区级位置待选择（不展示门牌号）`
  }
  if (input.hasCandidate) {
    return `${city} · ${input.locationText.trim() || '精确标记点'} · 本次候选 · ${candidateState} · 尚未保存`
  }
  return hasPersistedLocation
    ? `${city} · 已保存精确标记点（修改位置需重新选点确认）`
    : `${city} · 精确标记点待选择`
}

/** 公开预览只说明当前精度的隐私边界，不混入编辑态候选位置。 */
export function publicLocationPrivacyLabel(precision: LocationPrecision): string {
  if (precision === 'DISTRICT') return '区级位置 · 不展示门牌号'
  if (precision === 'PRECISE') return '精确标记点 · 由本人选择并公开'
  return '城市级位置 · 不展示实时定位'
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

export function serializeFoodMapDraft(draft: FoodMapProfileDraft): string {
  return JSON.stringify(draft)
}

function normalizeRegionName(value: string): string {
  return value.trim().replace(/(?:省|市)$/u, '')
}
