import type { CityAggregation } from '@/types'

/** 抽屉统计只读取当前聚合对象，不从已加载的成员分页推测总数。 */
export function getFoodMapOpenCount(
  selectedCity: CityAggregation | null,
  scopedCities: CityAggregation[],
): number {
  if (selectedCity) return selectedCity.openToMeetCount
  return scopedCities.reduce((sum, city) => sum + city.openToMeetCount, 0)
}
