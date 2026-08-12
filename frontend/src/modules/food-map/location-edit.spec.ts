import { describe, expect, it, vi } from 'vitest'
import type { LocationEditDraft } from './location-edit'
import {
  applyLocatedPositionForSelection,
  changeLocationPrecision,
  isValidLocationCoordinatePair,
  requestCurrentLocationForSelection,
  resolveLocationPickerCenter,
} from './location-edit'

function draft(overrides: Partial<LocationEditDraft> = {}): LocationEditDraft {
  return {
    cityCode: '310100',
    districtCode: '310115',
    locationPrecision: 'PRECISE',
    markerLabel: '张江人工确认点',
    locationLat: 31.2304,
    locationLng: 121.4737,
    locationConfirmed: false,
    ...overrides,
  }
}

describe('controlled current-location selection', () => {
  it.each([
    ['catalog not loaded', false, '310100'],
    ['another active city', true, '110100'],
  ])('does not locate with %s even when stale district rows still match', async (
    _scenario,
    loaded,
    activeCityCode,
  ) => {
    const locate = vi.fn(async () => 'located')
    const districts = [{
      cityCode: '310100', cityName: '上海', districtCode: '310115', districtName: '浦东新区',
    }]
    const requestWithCatalogState = requestCurrentLocationForSelection as unknown as (
      state: LocationEditDraft,
      controlledDistricts: typeof districts,
      request: () => Promise<string>,
      catalogState: { loaded: boolean; activeCityCode: string | null },
    ) => Promise<unknown>

    await expect(requestWithCatalogState(draft(), districts, locate, {
      loaded,
      activeCityCode,
    })).resolves.toEqual({ ok: false, error: '请先选择受支持的城市与区县' })
    expect(locate).not.toHaveBeenCalled()
  })

  it('does not invoke location before a controlled non-CITY selection exists', async () => {
    const locate = vi.fn(async () => 'located')
    const state = draft({ districtCode: '310106' })
    const districts = [{
      cityCode: '310100', cityName: '上海', districtCode: '310115', districtName: '浦东新区',
    }]

    await expect(requestCurrentLocationForSelection(state, districts, locate))
      .resolves.toEqual({ ok: false, error: '请先选择受支持的城市与区县' })
    expect(locate).not.toHaveBeenCalled()
  })
  it('rejects another supported district in the same city without mutating the draft', () => {
    const state = draft()
    const before = { ...state }

    expect(applyLocatedPositionForSelection(state, {
      cityCode: '310100',
      districtCode: '310106',
      longitude: 121.45,
      latitude: 31.23,
    }, {
      cityCode: '310100',
      districtCode: '310115',
    })).toBe(false)
    expect(state).toEqual(before)
  })

  it('applies an exact selected city and district as an unconfirmed location', () => {
    const state = draft({ locationConfirmed: true })

    expect(applyLocatedPositionForSelection(state, {
      cityCode: '310100',
      districtCode: '310115',
      longitude: 121.5,
      latitude: 31.2,
    }, {
      cityCode: '310100',
      districtCode: '310115',
    })).toBe(true)
    expect(state).toMatchObject({
      districtCode: '310115',
      locationLng: 121.5,
      locationLat: 31.2,
      locationConfirmed: false,
    })
  })
})

describe('personal profile precision transitions', () => {
  const districts = [{
    cityCode: '310100',
    cityName: '上海',
    districtCode: '310115',
    districtName: '浦东新区',
  }]

  it.each(['DISTRICT', 'PRECISE'] as const)(
    'restores a currently controlled address district when CITY changes to %s',
    (precision) => {
      const state = draft({
        districtCode: '',
        locationPrecision: 'CITY',
        locationLng: undefined,
        locationLat: undefined,
        markerLabel: '',
      })

      expect(changeLocationPrecision(state, precision, '310115', districts)).toBe(true)
      expect(state).toMatchObject({
        districtCode: '310115',
        locationPrecision: precision,
        locationConfirmed: false,
      })
      expect(state.locationLng).toBeUndefined()
      expect(state.locationLat).toBeUndefined()
    },
  )

  it('does not restore a retained district that is absent from the current city catalog', () => {
    const state = draft({ districtCode: '', locationPrecision: 'CITY' })

    expect(changeLocationPrecision(state, 'DISTRICT', '310106', districts)).toBe(false)
    expect(state.districtCode).toBe('')
    expect(state.locationConfirmed).toBe(false)
  })
})

describe('location picker center', () => {
  const cityCenter = { longitude: 121.47, latitude: 31.23 }

  it.each([
    ['', '', cityCenter],
    [0, 0, cityCenter],
    [72.9, 31.2, cityCenter],
    [121.5, 54.1, cityCenter],
    [Number.NaN, 31.2, cityCenter],
    [121.5, '', cityCenter],
  ])('falls back from invalid saved coordinates %s/%s', (lng, lat, expected) => {
    expect(resolveLocationPickerCenter(lng, lat, cityCenter)).toEqual([
      expected.longitude, expected.latitude,
    ])
  })

  it('uses a valid saved coordinate pair', () => {
    expect(resolveLocationPickerCenter(121.5, 31.2, cityCenter)).toEqual([121.5, 31.2])
  })

  it('rejects unpaired and out-of-China coordinate pairs for location assistance', () => {
    expect(isValidLocationCoordinatePair(121.5, 31.2)).toBe(true)
    expect(isValidLocationCoordinatePair(121.5, undefined)).toBe(false)
    expect(isValidLocationCoordinatePair(0, 0)).toBe(false)
    expect(isValidLocationCoordinatePair(136.1, 31.2)).toBe(false)
  })
})
