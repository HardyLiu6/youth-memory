import type { DistrictCatalogItem, LocationPrecision } from '@/types'
import type { MapPointCandidate } from '@/platform/map/point-picker-types'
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

export type LocationEditResult<T> =
  | { status: 'applied'; value: T }
  | { status: 'stale' }
  | { status: 'failed'; error: unknown }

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
  runLatest: <T>(
    task: () => Promise<T>,
    apply: (value: T) => void,
    reportFailure?: (error: unknown) => void,
  ) => Promise<LocationEditResult<T>>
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

  async function runLatest<T>(
    task: () => Promise<T>,
    apply: (value: T) => void,
    reportFailure?: (error: unknown) => void,
  ): Promise<LocationEditResult<T>> {
    const token = start()
    try {
      const value = await task()
      if (!isCurrent(token)) return { status: 'stale' }
      apply(value)
      return { status: 'applied', value }
    } catch (error) {
      if (!isCurrent(token)) return { status: 'stale' }
      reportFailure?.(error)
      return { status: 'failed', error }
    }
  }

  return { start, invalidate, dispose, isCurrent, isGenerationCurrent, runLatest }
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

export function clearLocationForCity(draft: LocationEditDraft) {
  draft.districtCode = ''
  draft.locationLng = undefined
  draft.locationLat = undefined
  draft.markerLabel = ''
  draft.locationConfirmed = false
}

export interface ControlledLocatedPosition {
  cityCode: string
  districtCode: string
  longitude: number
  latitude: number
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
