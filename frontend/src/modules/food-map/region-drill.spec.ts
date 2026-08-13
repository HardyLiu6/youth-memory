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
    cityCode: 'beijing',
    cityName: '北京',
    provinceName: '北京市',
    longitude: 116.4074,
    latitude: 39.9042,
    visibleMemberCount: 31,
    openToMeetCount: 18,
    coffeeCount: 9,
  },
  {
    cityCode: 'guangzhou',
    cityName: '广州',
    provinceName: '广东省',
    longitude: 113.2644,
    latitude: 23.1291,
    visibleMemberCount: 12,
    openToMeetCount: 7,
    coffeeCount: 4,
  },
  {
    cityCode: 'shenzhen',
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
    expect(state.nextCities.map((c) => c.cityCode)).toEqual(['shenzhen', 'guangzhou'])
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
    expect(state.nextCities.map((c) => c.cityCode)).toEqual(['beijing'])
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
      cityFilter: 'guangzhou',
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
      cityFilter: 'guangzhou',
    })
  })

  it('marks city markers as terminal when already in that city scope', () => {
    const state = getCityScopeDrillState(cities[1], {
      provinceFilter: '广东省',
      cityFilter: 'guangzhou',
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
      cityCode: `metro-${index}`,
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

  it('deduplicates normalized city codes before province totals and returns a stable member-count order', () => {
    const duplicateAndShuffled: CityAggregation[] = [
      { ...cities[1], cityCode: ' GUANGZHOU ', visibleMemberCount: 99, cityName: '冲突广州' },
      cities[0],
      cities[2],
      cities[1],
      { ...cities[2], cityCode: 'SHENZHEN', visibleMemberCount: 16 },
    ]

    const provinces = buildProvinceAggregations(duplicateAndShuffled)
    const guangdong = provinces.find((province) => province.provinceName === '广东省')
    expect(guangdong).toEqual(expect.objectContaining({
      cityCount: 2,
      visibleMemberCount: 115,
    }))

    const results = searchFoodMapTargets(duplicateAndShuffled, '广东')
    expect(results.map((result) => `${result.type}:${result.label}`)).toEqual([
      'province:广东省',
      'city:冲突广州',
      'city:深圳',
    ])
    expect(results.filter((result) => result.type === 'city').map((result) => result.cityCode)).toEqual([
      ' GUANGZHOU ',
      'shenzhen',
    ])
  })
})
