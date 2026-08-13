import { describe, expect, expectTypeOf, it } from 'vitest'
import type { CityAggregation } from '@/types'
import type { FoodMapSearchTarget } from './region-drill'
import {
  buildProvinceAggregations,
  getCityDrillState,
  getCityScopeDrillState,
  getMapCityDrillTarget,
  getProvinceDrillState,
  searchFoodMapTargets,
} from './region-drill'

const cities: CityAggregation[] = [
  {
    cityCode: '110100',
    cityName: '北京',
    provinceName: '北京市',
    longitude: 116.4074,
    latitude: 39.9042,
    visibleMemberCount: 31,
    openToMeetCount: 18,
    coffeeCount: 9,
  },
  {
    cityCode: '440100',
    cityName: '广州',
    provinceName: '广东省',
    longitude: 113.2644,
    latitude: 23.1291,
    visibleMemberCount: 12,
    openToMeetCount: 7,
    coffeeCount: 4,
  },
  {
    cityCode: '440300',
    cityName: '深圳',
    provinceName: '广东省',
    longitude: 114.0579,
    latitude: 22.5431,
    visibleMemberCount: 16,
    openToMeetCount: 10,
    coffeeCount: 6,
  },
]

describe('region drill state', () => {
  it('treats provinces with multiple cities as drillable', () => {
    const state = getProvinceDrillState('广东省', cities)

    expect(state.hasNextLevel).toBe(true)
    expect(state.nextCities.map((c) => c.cityCode)).toEqual(['440300', '440100'])
    expect(state.hint).toBe('可继续选择城市')
  })

  it('marks province-like leaf regions with no useful child level', () => {
    const state = getProvinceDrillState('海南省', cities)

    expect(state.hasNextLevel).toBe(false)
    expect(state.nextCities).toEqual([])
    expect(state.hint).toBe('当前区域暂无下一级城市')
  })

  it('treats provinces with one visible city as drillable', () => {
    const state = getProvinceDrillState('北京市', cities)

    expect(state.hasNextLevel).toBe(true)
    expect(state.nextCities.map((c) => c.cityCode)).toEqual(['110100'])
    expect(state.hint).toBe('可继续选择城市')
  })

  it('marks city regions as terminal and provides the user-facing prompt', () => {
    const state = getCityDrillState('北京')

    expect(state.hasNextLevel).toBe(false)
    expect(state.hint).toBe('已到城市级，暂无下一级区域')
  })

  it('drills map city clicks into the selected city scope', () => {
    const target = getMapCityDrillTarget(cities[1])

    expect(target).toEqual({
      provinceFilter: '广东省',
      cityFilter: '440100',
    })
  })

  it('allows city markers to drill into city scope before the city is active', () => {
    const state = getCityScopeDrillState(cities[1], {
      provinceFilter: '广东省',
      cityFilter: '',
    })

    expect(state.hasNextLevel).toBe(true)
    expect(state.target).toEqual({
      provinceFilter: '广东省',
      cityFilter: '440100',
    })
  })

  it('marks city markers as terminal when already in that city scope', () => {
    const state = getCityScopeDrillState(cities[1], {
      provinceFilter: '广东省',
      cityFilter: '440100',
    })

    expect(state.hasNextLevel).toBe(false)
    expect(state.hint).toBe('已到城市级，暂无下一级区域')
    expect(state.target).toBeUndefined()
  })

  it('groups country-level markers by province instead of city', () => {
    const provinces = buildProvinceAggregations(cities)

    expect(provinces.map((p) => p.provinceName)).toEqual(['广东省', '北京市'])
    expect(provinces[0]).toEqual(expect.objectContaining({
      markerKey: 'province:广东省',
      cityCount: 2,
      visibleMemberCount: 28,
      openToMeetCount: 17,
    }))
  })

  it('returns only province and city targets and cannot search loaded member fields', () => {
    expectTypeOf(searchFoodMapTargets).parameter(1).toEqualTypeOf<string>()
    expectTypeOf<FoodMapSearchTarget['type']>().toEqualTypeOf<'province' | 'city'>()
    expect(searchFoodMapTargets(cities, '张同学')).toEqual([])

    const results = searchFoodMapTargets(cities, '广东')
    expect(results.every((result) => result.type === 'province' || result.type === 'city')).toBe(true)
    expect(results.map((result) => result.label)).toEqual(['广东省', '深圳', '广州'])
    expect(results[0]).toEqual(expect.objectContaining({
      type: 'province',
      provinceName: '广东省',
    }))
  })

  it('keeps geography search trimming, case-insensitivity, ordering and result cap', () => {
    const latinCities = Array.from({ length: 9 }, (_, index): CityAggregation => ({
      cityCode: String(120100 + index),
      cityName: `Metro ${index}`,
      provinceName: 'Alpha Province',
      longitude: 100 + index,
      latitude: 20 + index,
      visibleMemberCount: 9 - index,
      openToMeetCount: 0,
      coffeeCount: 0,
    }))

    const results = searchFoodMapTargets(latinCities, '  ALPHA  ')

    expect(results).toHaveLength(8)
    expect(results[0]).toEqual(expect.objectContaining({
      type: 'province',
      provinceName: 'Alpha Province',
    }))
    expect(results.slice(1).map((result) => result.type)).toEqual(Array(7).fill('city'))
    expect(results.slice(1).map((result) => result.label)).toEqual(
      latinCities.slice(0, 7).map((city) => city.cityName),
    )
    expect(searchFoodMapTargets(cities, '   ')).toEqual([])
  })

  it('ignores malformed high-count codes and merges statistics only for identical canonical city identities', () => {
    const duplicateAndShuffled: CityAggregation[] = [
      { ...cities[1], cityCode: ' 440100 ', visibleMemberCount: 99, cityName: '冲突广州' },
      cities[0],
      cities[2],
      cities[1],
      { ...cities[2], visibleMemberCount: 18, openToMeetCount: 11, coffeeCount: 7 },
    ]

    const provinces = buildProvinceAggregations(duplicateAndShuffled)
    const guangdong = provinces.find((province) => province.provinceName === '广东省')
    expect(guangdong).toEqual(expect.objectContaining({
      cityCount: 2,
      visibleMemberCount: 30,
      openToMeetCount: 18,
      coffeeCount: 11,
    }))

    const results = searchFoodMapTargets(duplicateAndShuffled, '广东')
    expect(results.map((result) => `${result.type}:${result.label}`)).toEqual([
      'province:广东省',
      'city:深圳',
      'city:广州',
    ])
    expect(results.filter((result) => result.type === 'city').map((result) => result.cityCode)).toEqual([
      '440300',
      '440100',
    ])
  })

  it('drops empty, spaced, alphabetic and non-six-digit city codes without normalizing them into targets', () => {
    const malformed = ['', ' 440100 ', 'ABCDEF', '44010', '4401000'].map((cityCode, index) => ({
      ...cities[1],
      cityCode,
      cityName: `危险城市${index}`,
      visibleMemberCount: 100 + index,
    }))

    expect(searchFoodMapTargets(malformed, '危险')).toEqual([])
    expect(buildProvinceAggregations(malformed)).toEqual([])
    expect(getProvinceDrillState('广东省', malformed).nextCities).toEqual([])
  })

  it('fails closed for conflicting identities sharing a canonical city code independent of input order', () => {
    const conflicting = {
      ...cities[1],
      cityName: '伪造广州',
      longitude: cities[1].longitude + 1,
      visibleMemberCount: 999,
    }
    const forward = [cities[1], conflicting]
    const reverse = [conflicting, cities[1]]

    expect(searchFoodMapTargets(forward, '广')).toEqual([])
    expect(searchFoodMapTargets(reverse, '广')).toEqual([])
    expect(buildProvinceAggregations(forward)).toEqual([])
    expect(buildProvinceAggregations(reverse)).toEqual([])
    expect(getProvinceDrillState('广东省', forward).nextCities).toEqual([])
    expect(getProvinceDrillState('广东省', reverse).nextCities).toEqual([])
  })
})
