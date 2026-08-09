import { describe, expect, it } from 'vitest'
import type { CityAggregation } from '@/types'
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

  it('searches geography and loaded classmates together', () => {
    const results = searchFoodMapTargets(cities, [
      {
        userId: 'u1',
        nickname: '张同学',
        realName: null,
        avatarAssetId: null,
        cityCode: 'guangzhou',
        districtCode: null,
        locationLat: null,
        locationLng: null,
        locationText: null,
        availabilityStatus: 'OPEN_TO_MEET',
        foodTags: ['COFFEE'],
        message: null,
        contacts: [],
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    ], '张')

    expect(results).toEqual([
      expect.objectContaining({
        type: 'member',
        label: '张同学',
        cityCode: 'guangzhou',
      }),
    ])

    expect(searchFoodMapTargets(cities, [], '广东')[0]).toEqual(expect.objectContaining({
      type: 'province',
      provinceName: '广东省',
    }))
  })
})
