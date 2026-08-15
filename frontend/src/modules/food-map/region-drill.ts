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

function hasCanonicalCityCode(cityCode: string): boolean {
  return /^\d{6}$/.test(cityCode)
}

function hasSameCityIdentity(current: CityAggregation, candidate: CityAggregation): boolean {
  return current.cityName === candidate.cityName
    && current.provinceName === candidate.provinceName
    && current.provinceAdcode === candidate.provinceAdcode
    && current.cityAdcode === candidate.cityAdcode
    && current.longitude === candidate.longitude
    && current.latitude === candidate.latitude
}

function mergeCityStatistics(
  current: CityAggregation,
  candidate: CityAggregation,
): CityAggregation {
  return {
    ...current,
    visibleMemberCount: Math.max(current.visibleMemberCount, candidate.visibleMemberCount),
    openToMeetCount: Math.max(current.openToMeetCount, candidate.openToMeetCount),
    coffeeCount: Math.max(current.coffeeCount, candidate.coffeeCount),
  }
}

/**
 * 只接受后端受控目录的六位行政区城市码。同码且身份完全一致时合并统计最大值；
 * 同码身份冲突时整组丢弃，避免输入顺序决定用户看到的城市身份或坐标。
 */
export function normalizeFoodMapCities(cities: CityAggregation[]): CityAggregation[] {
  const byCode = new Map<string, CityAggregation>()
  const rejectedCodes = new Set<string>()
  cities.forEach((city) => {
    if (!hasCanonicalCityCode(city.cityCode) || rejectedCodes.has(city.cityCode)) return
    const current = byCode.get(city.cityCode)
    if (!current) {
      byCode.set(city.cityCode, city)
      return
    }
    if (!hasSameCityIdentity(current, city)) {
      byCode.delete(city.cityCode)
      rejectedCodes.add(city.cityCode)
      return
    }
    byCode.set(city.cityCode, mergeCityStatistics(current, city))
  })
  return [...byCode.values()]
}

export function getProvinceMarkerKey(provinceName: string): string {
  return `province:${provinceName}`
}

export function buildProvinceAggregations(cities: CityAggregation[]): ProvinceAggregation[] {
  const groups = new Map<string, ProvinceAggregation & { weightedMemberCount: number }>()

  normalizeFoodMapCities(cities).forEach((city) => {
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

  const cityResults: FoodMapSearchTarget[] = sortCitiesByMembers(normalizeFoodMapCities(cities))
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
    normalizeFoodMapCities(cities).filter((city) => city.provinceName === provinceName),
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
