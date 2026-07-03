import type { CityAggregation } from '@/types'

export interface RegionDrillState {
  hasNextLevel: boolean;
  hint: string;
  nextCities: CityAggregation[];
}

function sortCitiesByMembers(cities: CityAggregation[]): CityAggregation[] {
  return cities.slice().sort((a, b) => b.visibleMemberCount - a.visibleMemberCount)
}

export function getProvinceDrillState(
  provinceName: string,
  cities: CityAggregation[],
): RegionDrillState {
  const nextCities = sortCitiesByMembers(cities.filter((city) => city.provinceName === provinceName))
  const hasNextLevel = nextCities.length > 1

  return {
    hasNextLevel,
    hint: hasNextLevel ? '可继续选择城市' : '当前区域暂无下一级城市',
    nextCities,
  }
}

export function getCityDrillState(_cityName: string): RegionDrillState {
  return {
    hasNextLevel: false,
    hint: '已到城市级，暂无下一级区域',
    nextCities: [],
  }
}
