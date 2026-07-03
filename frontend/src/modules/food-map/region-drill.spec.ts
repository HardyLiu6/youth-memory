import { describe, expect, it } from 'vitest'
import type { CityAggregation } from '@/types'
import { getCityDrillState, getProvinceDrillState } from './region-drill'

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
    expect(state.nextCities.map((c) => c.cityCode)).toEqual(['guangzhou', 'shenzhen'])
    expect(state.hint).toBe('可继续选择城市')
  })

  it('marks province-like leaf regions with no useful child level', () => {
    const state = getProvinceDrillState('北京市', cities)

    expect(state.hasNextLevel).toBe(false)
    expect(state.nextCities.map((c) => c.cityCode)).toEqual(['beijing'])
    expect(state.hint).toBe('当前区域暂无下一级城市')
  })

  it('marks city regions as terminal and provides the user-facing prompt', () => {
    const state = getCityDrillState('北京')

    expect(state.hasNextLevel).toBe(false)
    expect(state.hint).toBe('已到城市级，暂无下一级区域')
  })
})
