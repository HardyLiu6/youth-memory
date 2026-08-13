import type { CityAggregation } from '@/types'

export interface RegionDrillState {
  hasNextLevel: boolean;
  hint: string;
  nextCities: CityAggregation[];
}

export interface MapCityDrillTarget {
  provinceFilter: string;
  cityFilter: string;
}

export interface CityScopeDrillState extends RegionDrillState {
  target?: MapCityDrillTarget;
}

export interface ProvinceAggregation {
  markerKey: string;
  provinceName: string;
  provinceAdcode?: string;
  longitude: number;
  latitude: number;
  cityCount: number;
  visibleMemberCount: number;
  openToMeetCount: number;
  coffeeCount: number;
}

export type FoodMapSearchTarget =
  | {
      type: 'province';
      label: string;
      provinceName: string;
      provinceAdcode?: string;
      markerKey: string;
      visibleMemberCount: number;
    }
  | {
      type: 'city';
      label: string;
      cityCode: string;
      cityName: string;
      provinceName: string;
      visibleMemberCount: number;
    }

function sortCitiesByMembers(cities: CityAggregation[]): CityAggregation[] {
  return cities.slice().sort((a, b) =>
    b.visibleMemberCount - a.visibleMemberCount
    || a.cityName.localeCompare(b.cityName, 'zh-Hans-CN')
    || a.cityCode.localeCompare(b.cityCode),
  )
}

function normalizedCityCode(cityCode: string): string {
  return cityCode.trim().toLocaleLowerCase()
}

function preferCityCandidate(current: CityAggregation, candidate: CityAggregation): CityAggregation {
  const byCounts = candidate.visibleMemberCount - current.visibleMemberCount
    || candidate.openToMeetCount - current.openToMeetCount
    || candidate.coffeeCount - current.coffeeCount
  if (byCounts !== 0) return byCounts > 0 ? candidate : current

  const currentCode = current.cityCode.trim()
  const candidateCode = candidate.cityCode.trim()
  const currentCanonical = currentCode === currentCode.toLocaleLowerCase()
  const candidateCanonical = candidateCode === candidateCode.toLocaleLowerCase()
  if (currentCanonical !== candidateCanonical) return candidateCanonical ? candidate : current

  const byIdentity = candidate.cityName.localeCompare(current.cityName, 'zh-Hans-CN')
    || candidate.provinceName.localeCompare(current.provinceName, 'zh-Hans-CN')
    || candidateCode.localeCompare(currentCode)
  return byIdentity < 0 ? candidate : current
}

/**
 * API 异常重复时按规范化 cityCode 只保留一个可预测候选；空 code 不进入地图目标。
 * 冲突候选优先成员统计更完整者，计数相同再选择稳定的规范化身份。
 */
function uniqueCities(cities: CityAggregation[]): CityAggregation[] {
  const byCode = new Map<string, CityAggregation>()
  cities.forEach((city) => {
    const key = normalizedCityCode(city.cityCode)
    if (!key) return
    const current = byCode.get(key)
    byCode.set(key, current ? preferCityCandidate(current, city) : city)
  })
  return [...byCode.values()]
}

export function getProvinceMarkerKey(provinceName: string): string {
  return `province:${provinceName}`
}

export function buildProvinceAggregations(cities: CityAggregation[]): ProvinceAggregation[] {
  const groups = new Map<string, ProvinceAggregation & { weightedMemberCount: number }>()

  uniqueCities(cities).forEach((city) => {
    const key = city.provinceName
    const weight = Math.max(city.visibleMemberCount, 1)
    const existing = groups.get(key)

    if (existing) {
      existing.longitude += city.longitude * weight
      existing.latitude += city.latitude * weight
      existing.cityCount += 1
      existing.visibleMemberCount += city.visibleMemberCount
      existing.openToMeetCount += city.openToMeetCount
      existing.coffeeCount += city.coffeeCount
      existing.weightedMemberCount += weight
      return
    }

    groups.set(key, {
      markerKey: getProvinceMarkerKey(city.provinceName),
      provinceName: city.provinceName,
      provinceAdcode: city.provinceAdcode,
      longitude: city.longitude * weight,
      latitude: city.latitude * weight,
      cityCount: 1,
      visibleMemberCount: city.visibleMemberCount,
      openToMeetCount: city.openToMeetCount,
      coffeeCount: city.coffeeCount,
      weightedMemberCount: weight,
    })
  })

  return Array.from(groups.values())
    .map(({ weightedMemberCount, ...province }) => ({
      ...province,
      longitude: province.longitude / weightedMemberCount,
      latitude: province.latitude / weightedMemberCount,
    }))
    .sort((a, b) =>
      b.cityCount - a.cityCount
      || b.visibleMemberCount - a.visibleMemberCount
      || a.provinceName.localeCompare(b.provinceName, 'zh-Hans-CN'),
    )
}

function normalizeSearchText(value: string): string {
  return value.trim().toLocaleLowerCase()
}

function containsKeyword(value: string | null | undefined, keyword: string): boolean {
  return Boolean(value?.toLocaleLowerCase().includes(keyword))
}

export function searchFoodMapTargets(
  cities: CityAggregation[],
  query: string,
): FoodMapSearchTarget[] {
  const keyword = normalizeSearchText(query)
  if (!keyword) return []

  const provinceResults: FoodMapSearchTarget[] = buildProvinceAggregations(cities)
    .filter((province) => containsKeyword(province.provinceName, keyword))
    .sort((a, b) =>
      b.visibleMemberCount - a.visibleMemberCount
      || a.provinceName.localeCompare(b.provinceName, 'zh-Hans-CN'),
    )
    .map((province) => ({
      type: 'province',
      label: province.provinceName,
      provinceName: province.provinceName,
      provinceAdcode: province.provinceAdcode,
      markerKey: province.markerKey,
      visibleMemberCount: province.visibleMemberCount,
    }))

  const cityResults: FoodMapSearchTarget[] = sortCitiesByMembers(uniqueCities(cities))
    .filter((city) =>
      containsKeyword(city.cityName, keyword)
      || containsKeyword(city.provinceName, keyword),
    )
    .map((city) => ({
      type: 'city',
      label: city.cityName,
      cityCode: city.cityCode,
      cityName: city.cityName,
      provinceName: city.provinceName,
      visibleMemberCount: city.visibleMemberCount,
    }))

  return [...provinceResults, ...cityResults].slice(0, 8)
}

export function getProvinceDrillState(
  provinceName: string,
  cities: CityAggregation[],
): RegionDrillState {
  const nextCities = sortCitiesByMembers(
    uniqueCities(cities).filter((city) => city.provinceName === provinceName),
  )
  const hasNextLevel = nextCities.length > 0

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

export function getMapCityDrillTarget(city: CityAggregation): MapCityDrillTarget {
  return {
    provinceFilter: city.provinceName,
    cityFilter: city.cityCode,
  }
}

export function getCityScopeDrillState(
  city: CityAggregation,
  currentTarget: MapCityDrillTarget,
): CityScopeDrillState {
  const target = getMapCityDrillTarget(city)
  const isCurrentCityScope = currentTarget.cityFilter === target.cityFilter

  if (isCurrentCityScope) {
    return {
      hasNextLevel: false,
      hint: getCityDrillState(city.cityName).hint,
      nextCities: [],
    }
  }

  return {
    hasNextLevel: true,
    hint: '可进入城市级区域',
    nextCities: [city],
    target,
  }
}
