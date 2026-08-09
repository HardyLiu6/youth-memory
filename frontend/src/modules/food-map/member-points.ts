import type { FoodMapMember } from '@/types'
import type { MapMemberMarker } from '@/platform/map/types'

const MIN_LATITUDE = 3
const MAX_LATITUDE = 54
const MIN_LONGITUDE = 73
const MAX_LONGITUDE = 136

function isValidCoordinate(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number'
    && Number.isFinite(value)
    && value >= min
    && value <= max
}

/**
 * 将后端已按隐私精度过滤的成员投影为地图精确点。
 * CITY/DISTRICT 投影没有完整坐标，因此不会被推断为成员标记。
 */
export function buildMemberMarkers(
  selectedCityCode: string | null,
  members: FoodMapMember[],
): MapMemberMarker[] {
  if (!selectedCityCode || selectedCityCode.trim() === '') return []

  return members.flatMap((member) => {
    const latitude = member.locationLat
    const longitude = member.locationLng
    if (
      member.cityCode !== selectedCityCode
      || !isValidCoordinate(latitude, MIN_LATITUDE, MAX_LATITUDE)
      || !isValidCoordinate(longitude, MIN_LONGITUDE, MAX_LONGITUDE)
    ) {
      return []
    }

    return [{
      memberId: member.userId,
      longitude,
      latitude,
    }]
  })
}
