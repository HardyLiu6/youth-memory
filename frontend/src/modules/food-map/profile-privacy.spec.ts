import { describe, expect, it } from 'vitest'
import type {
  CityCatalogItem,
  DistrictCatalogItem,
  FoodMapOptions,
  MyFoodMapProfile,
} from '@/types'
import {
  buildFoodMapProfilePayload,
  type FoodMapProfileDraft,
} from './profile-privacy'

const city: CityCatalogItem = {
  cityCode: '310100',
  cityName: '上海',
  provinceName: '上海市',
  provinceAdcode: '310000',
  cityAdcode: '310100',
  longitude: 121.47,
  latitude: 31.23,
}

const district: DistrictCatalogItem = {
  cityCode: '310100',
  cityName: '上海',
  districtCode: '310115',
  districtName: '浦东新区',
}

const options: FoodMapOptions = {
  availabilityStatuses: ['OPEN_TO_MEET', 'LIMITED_AVAILABILITY', 'PASSING_BY'],
  foodTags: ['COFFEE'],
  privacyPolicyVersion: 'map-v2',
  privacyPolicyText: '隐私说明',
}

const baseline: MyFoodMapProfile = {
  cityCode: '310100',
  districtCode: '310115',
  locationLat: 31.2304,
  locationLng: 121.4737,
  locationText: '服务端受控文本',
  locationPrecision: 'PRECISE',
  availabilityStatus: 'OPEN_TO_MEET',
  foodTags: ['COFFEE'],
  message: '旧留言',
  visible: true,
  moderationStatus: 'NORMAL',
  privacyPolicyVersion: 'map-v2',
  privacyConfirmedAt: null,
  updatedAt: null,
}

function draft(overrides: Partial<FoodMapProfileDraft> = {}): FoodMapProfileDraft {
  return {
    cityCode: '310100',
    districtCode: '310115',
    locationLat: 31.2304,
    locationLng: 121.4737,
    markerLabel: '',
    locationPrecision: 'PRECISE',
    locationConfirmed: false,
    availabilityStatus: 'OPEN_TO_MEET',
    foodTags: ['COFFEE'],
    message: '新留言',
    visible: true,
    ...overrides,
  }
}

describe('food-map profile payload controlled location contract', () => {
  it('reuses an unchanged saved PRECISE identity without parsing its server text', () => {
    const result = buildFoodMapProfilePayload(
      draft(), baseline, options, [city], [district], false,
    )

    expect(result).toEqual({
      ok: true,
      payload: expect.objectContaining({
        cityCode: '310100',
        districtCode: '310115',
        locationLat: 31.2304,
        locationLng: 121.4737,
        markerLabel: null,
      }),
    })
    expect(result.ok && result.payload).not.toHaveProperty('locationText')
  })

  it('requires explicit confirmation when the location identity changes', () => {
    expect(buildFoodMapProfilePayload(
      draft({ locationLng: 121.48 }), baseline, options, [city], [district], false,
    )).toEqual({ ok: false, error: '请先选择并确认本次位置' })
    expect(buildFoodMapProfilePayload(
      draft({ markerLabel: '新标记点' }), baseline, options, [city], [district], false,
    )).toEqual({ ok: false, error: '请先选择并确认本次位置' })
  })

  it('requires a controlled same-city district and a 1..80 marker label for new PRECISE points', () => {
    const confirmed = draft({
      locationLat: 31.24,
      locationLng: 121.49,
      locationConfirmed: true,
      markerLabel: '  张江人工确认点  ',
    })
    const result = buildFoodMapProfilePayload(
      confirmed, baseline, options, [city], [district], false,
    )
    expect(result).toEqual({
      ok: true,
      payload: expect.objectContaining({
        districtCode: '310115',
        markerLabel: '张江人工确认点',
      }),
    })
    expect(result.ok && result.payload).not.toHaveProperty('locationText')

    expect(buildFoodMapProfilePayload(
      { ...confirmed, markerLabel: ' '.repeat(81) }, baseline, options, [city], [district], false,
    )).toEqual({ ok: false, error: '请填写 1 至 80 个字的标记点名称' })
    expect(buildFoodMapProfilePayload(
      { ...confirmed, districtCode: '310101' }, baseline, options, [city], [district], false,
    )).toEqual({ ok: false, error: '请选择受支持的区县' })
  })

  it('clears all non-city fields explicitly for CITY', () => {
    const result = buildFoodMapProfilePayload(
      draft({ locationPrecision: 'CITY', locationConfirmed: true }),
      baseline,
      options,
      [city],
      [district],
      false,
    )
    expect(result).toEqual({
      ok: true,
      payload: expect.objectContaining({
        districtCode: null,
        locationLat: null,
        locationLng: null,
        markerLabel: null,
      }),
    })
    expect(result.ok && result.payload).not.toHaveProperty('locationText')
  })
})
