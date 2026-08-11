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
  hasSameLocationIdentity,
  needsPrivacyConfirmation,
  type FoodMapPayloadResult,
  type FoodMapProfileDraft,
} from '@/modules/food-map/profile-privacy'

export interface LocatedPositionInput {
  longitude: number
  latitude: number
  cityCode: string
  districtCode: string
}

export interface ProfileLocationSummaryInput {
  city: string
  district: string
  precision: LocationPrecision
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

export { hasValidFoodMapOptions } from '@/modules/food-map/options'

/** 区分本次候选点与服务端既有位置，避免把已保存坐标误报成“待选点”。 */
export function profileLocationSummary(input: ProfileLocationSummaryInput): string {
  const city = input.city.trim()
  if (!city) return '请先选择受支持的城市'
  if (input.precision === 'CITY') return `${city} · 仅城市级公开（不展示区县或精确位置）`

  const locationLng = Number(input.locationLng)
  const locationLat = Number(input.locationLat)
  const hasPersistedLocation = Boolean(
    input.locationLng.trim()
    && input.locationLat.trim()
    && isValidCoordinate(locationLng, 73, 136)
    && isValidCoordinate(locationLat, 3, 54),
  )
  if (input.precision === 'DISTRICT') {
    const district = input.district.trim() || '区级位置'
    if (input.hasCandidate) {
      return `${city} · ${district} · 本次位置${input.locationConfirmed ? '已确认' : '待确认'} · 尚未保存（不展示门牌号）`
    }
    return hasPersistedLocation
      ? `${city} · ${district} · ${input.locationConfirmed ? '本次位置已确认' : '已保存区级位置'}（不展示门牌号）`
      : `${city} · ${district} · 区级位置待选择（不展示门牌号）`
  }
  if (input.hasCandidate) {
    return `${city} · 本次精确标记点${input.locationConfirmed ? '已确认' : '待确认'} · 尚未保存`
  }
  return hasPersistedLocation
    ? `${city} · ${input.locationConfirmed ? '本次精确标记点已确认' : '已保存精确标记点（修改位置需重新选点确认）'}`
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

/** 从服务端资料创建草稿；保留位置身份，但不把它标记为本次确认。 */
export function createFoodMapProfileDraft(
  profile: MyFoodMapProfile | null,
): FoodMapProfileDraft {
  const locationPrecision = profile?.locationPrecision
  const foodTags = profile?.foodTags
  return {
    cityCode: profile?.cityCode || '',
    districtCode: profile?.districtCode || '',
    locationLat: profile?.locationLat ?? undefined,
    locationLng: profile?.locationLng ?? undefined,
    markerLabel: '',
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
  if (precision === 'CITY') {
    draft.districtCode = ''
    draft.locationLat = undefined
    draft.locationLng = undefined
    draft.markerLabel = ''
  }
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
    && located.cityCode === draft.cityCode
    && Boolean(located.districtCode)
  if (!valid) return false

  draft.districtCode = located.districtCode
  draft.locationLat = located.latitude
  draft.locationLng = located.longitude
  draft.locationConfirmed = false
  return true
}

/** 明确确认当前草稿中的这一次位置。 */
export function confirmLocatedPosition(draft: FoodMapProfileDraft): boolean {
  const valid = draft.locationPrecision !== 'CITY'
    && isValidCoordinate(draft.locationLat, 3, 54)
    && isValidCoordinate(draft.locationLng, 73, 136)
    && Boolean(draft.districtCode)
    && (draft.locationPrecision !== 'PRECISE'
      || (draft.markerLabel.trim().length >= 1 && draft.markerLabel.trim().length <= 80))
  draft.locationConfirmed = valid
  return valid
}

export function serializeFoodMapDraft(draft: FoodMapProfileDraft): string {
  return JSON.stringify(draft)
}

function normalizeRegionName(value: string): string {
  return value.trim().replace(/(?:省|市)$/u, '')
}
