import type { DistrictCatalogItem, LocationPrecision } from '@/types'
import type { MapPointCandidate } from '@/platform/map/point-picker-types'
import { ref } from 'vue'
import { isValidCoordinate } from './profile-privacy'

export interface LocationEditDraft {
  cityCode: string
  districtCode: string
  locationPrecision: LocationPrecision
  markerLabel: string
  locationLat?: number
  locationLng?: number
  locationConfirmed: boolean
}

interface LocationEditToken {
  generation: number
  fingerprint: string
}

export interface LocationEditCoordinator {
  start: () => LocationEditToken
  invalidate: () => void
  dispose: () => void
  isCurrent: (token: LocationEditToken) => boolean
  isGenerationCurrent: (token: LocationEditToken) => boolean
}

/** 位置异步操作以 generation 与草稿指纹共同裁决，迟到结果不得覆盖新选择。 */
export function createLocationEditCoordinator(
  getFingerprint: () => string,
): LocationEditCoordinator {
  let generation = 0
  let disposed = false

  function start(): LocationEditToken {
    generation += 1
    return { generation, fingerprint: getFingerprint() }
  }

  function invalidate() {
    generation += 1
  }

  function dispose() {
    disposed = true
    generation += 1
  }

  function isCurrent(token: LocationEditToken): boolean {
    return isGenerationCurrent(token)
      && token.fingerprint === getFingerprint()
  }

  function isGenerationCurrent(token: LocationEditToken): boolean {
    return !disposed && token.generation === generation
  }

  return { start, invalidate, dispose, isCurrent, isGenerationCurrent }
}

/** 指纹覆盖所有会改变地图位置身份或确认有效性的字段。 */
export function locationEditFingerprint(draft: LocationEditDraft): string {
  return JSON.stringify([
    draft.cityCode,
    draft.districtCode,
    draft.locationPrecision,
    draft.markerLabel,
    draft.locationLng ?? null,
    draft.locationLat ?? null,
    draft.locationConfirmed,
  ])
}

export interface ControlledLocatedPosition {
  cityCode: string
  districtCode: string
  longitude: number
  latitude: number
}

export type CurrentLocationRequestResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: string }

export interface ControlledDistrictCatalogState {
  loaded: boolean
  activeCityCode: string | null
}

/** 仅当非城市级草稿已匹配后端区县目录时才调用定位能力。 */
export async function requestCurrentLocationForSelection<T>(
  draft: Pick<LocationEditDraft, 'cityCode' | 'districtCode' | 'locationPrecision'>,
  districts: DistrictCatalogItem[],
  locate: () => Promise<T>,
  catalogState?: ControlledDistrictCatalogState,
): Promise<CurrentLocationRequestResult<T>> {
  const activeCatalog = catalogState === undefined
    || (catalogState.loaded && catalogState.activeCityCode === draft.cityCode)
  const controlled = activeCatalog
    && draft.locationPrecision !== 'CITY'
    && Boolean(draft.cityCode && draft.districtCode)
    && districts.some(district => district.cityCode === draft.cityCode
      && district.districtCode === draft.districtCode)
  if (!controlled) return { ok: false, error: '请先选择受支持的城市与区县' }
  return { ok: true, value: await locate() }
}

interface AuthoritativeAddressToken {
  generation: number
}

/** 地址组件的临时选择由父级裁决；拒绝当前请求时递增 revision 强制回滚。 */
export function createAuthoritativeAddressGuard() {
  const revision = ref(0)
  let generation = 0
  let disposed = false

  function start(): AuthoritativeAddressToken {
    return { generation: ++generation }
  }

  function isCurrent(token: AuthoritativeAddressToken): boolean {
    return !disposed && token.generation === generation
  }

  function reject(token: AuthoritativeAddressToken): boolean {
    if (!isCurrent(token)) return false
    revision.value += 1
    generation += 1
    return true
  }

  function commit(token: AuthoritativeAddressToken): boolean {
    if (!isCurrent(token)) return false
    generation += 1
    return true
  }

  function invalidate() {
    if (disposed) return
    generation += 1
    revision.value += 1
  }

  function dispose() {
    disposed = true
    generation += 1
  }

  return { revision, start, isCurrent, reject, commit, invalidate, dispose }
}

export interface ControlledLocationSelection {
  cityCode: string
  districtCode: string
}

/** 当前位置只能补充请求发起时已选中的城市与区县，不得隐式改写选择。 */
export function applyLocatedPositionForSelection(
  draft: LocationEditDraft,
  located: ControlledLocatedPosition,
  expected: ControlledLocationSelection,
): boolean {
  const matchesSelection = Boolean(expected.cityCode && expected.districtCode)
    && draft.locationPrecision !== 'CITY'
    && draft.cityCode === expected.cityCode
    && draft.districtCode === expected.districtCode
    && located.cityCode === expected.cityCode
    && located.districtCode === expected.districtCode
    && isValidLocationCoordinatePair(located.longitude, located.latitude)
  if (!matchesSelection) return false

  draft.locationLng = located.longitude
  draft.locationLat = located.latitude
  draft.locationConfirmed = false
  return true
}

/** 精度切换只恢复当前受控目录中仍属于所选城市的个人地址区县。 */
export function changeLocationPrecision(
  draft: LocationEditDraft,
  precision: LocationPrecision,
  retainedDistrictCode: string,
  districts: DistrictCatalogItem[],
): boolean {
  draft.locationPrecision = precision
  draft.locationLng = undefined
  draft.locationLat = undefined
  draft.markerLabel = ''
  draft.locationConfirmed = false
  if (precision === 'CITY') {
    draft.districtCode = ''
    return true
  }

  const controlled = districts.some(district => (
    district.cityCode === draft.cityCode
    && district.districtCode === retainedDistrictCode
  ))
  draft.districtCode = controlled ? retainedDistrictCode : ''
  return controlled
}

export function commitConfirmedLocation(
  draft: LocationEditDraft,
  candidate: MapPointCandidate,
): { ok: true } | { ok: false; error: string } {
  if (draft.locationPrecision === 'CITY'
    || candidate.address.cityCode !== draft.cityCode
    || candidate.address.districtCode !== draft.districtCode) {
    return { ok: false, error: '选点不在所选城市或区县内' }
  }
  if (!isValidLocationCoordinatePair(candidate.longitude, candidate.latitude)) {
    return { ok: false, error: '位置数据无效，请重新选择' }
  }
  if (draft.locationPrecision === 'PRECISE') {
    const markerLabel = draft.markerLabel.trim()
    if (markerLabel.length < 1 || markerLabel.length > 80) {
      return { ok: false, error: '请填写 1 至 80 个字的标记点名称' }
    }
    draft.markerLabel = markerLabel
  }
  draft.locationLng = candidate.longitude
  draft.locationLat = candidate.latitude
  draft.locationConfirmed = true
  return { ok: true }
}

export function resolveLocationPickerCenter(
  longitude: unknown,
  latitude: unknown,
  cityCenter: { longitude: number; latitude: number },
): [number, number] {
  const savedLongitude = toCoordinate(longitude)
  const savedLatitude = toCoordinate(latitude)
  if (savedLongitude !== undefined
    && savedLatitude !== undefined
    && isValidLocationCoordinatePair(savedLongitude, savedLatitude)) {
    return [savedLongitude, savedLatitude]
  }
  return [cityCenter.longitude, cityCenter.latitude]
}

export function isValidLocationCoordinatePair(
  longitude: unknown,
  latitude: unknown,
): boolean {
  return isValidCoordinate(longitude, 73, 136)
    && isValidCoordinate(latitude, 3, 54)
}

function toCoordinate(value: unknown): number | undefined {
  if (value === '' || value === null || value === undefined) return undefined
  if (typeof value !== 'number' && typeof value !== 'string') return undefined
  const parsed = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(parsed) ? parsed : undefined
}
