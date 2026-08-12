import { describe, expect, it, vi } from 'vitest'
import type { MapPointCandidate } from '@/platform/map/point-picker-types'
import type { LocationEditDraft } from './location-edit'
import {
  applyLocatedPositionForSelection,
  changeLocationPrecision,
  clearLocationForCity,
  commitConfirmedLocation,
  createLocationEditCoordinator,
  locationEditFingerprint,
  isValidLocationCoordinatePair,
  resolveLocationPickerCenter,
} from './location-edit'

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise
    reject = rejectPromise
  })
  return { promise, reject, resolve }
}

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

function candidate(overrides: Partial<MapPointCandidate> = {}): MapPointCandidate {
  return {
    longitude: 121.49,
    latitude: 31.24,
    address: {
      province: '上海市',
      provinceCode: '310000',
      city: '上海市',
      cityCode: '310100',
      cityAdcode: '310100',
      district: '浦东新区',
      districtCode: '310115',
    },
    ...overrides,
  }
}

describe('location edit coordinator', () => {
  it('drops an old location result after a newer confirmed point changes the fingerprint', async () => {
    const state = draft()
    const pending = deferred<MapPointCandidate>()
    const applyOld = vi.fn((value: MapPointCandidate) => {
      state.locationLng = value.longitude
      state.locationLat = value.latitude
    })
    const coordinator = createLocationEditCoordinator(() => locationEditFingerprint(state))
    const oldLocation = coordinator.runLatest(() => pending.promise, applyOld)

    expect(commitConfirmedLocation(state, candidate())).toEqual({ ok: true })
    coordinator.invalidate()
    pending.resolve(candidate({ longitude: 121.6 }))

    await expect(oldLocation).resolves.toEqual({ status: 'stale' })
    expect(applyOld).not.toHaveBeenCalled()
    expect(state.locationLng).toBe(121.49)
  })

  it('applies B before A and never lets the late A directory result overwrite it', async () => {
    const state = draft()
    const a = deferred<string>()
    const b = deferred<string>()
    const applied: string[] = []
    const coordinator = createLocationEditCoordinator(() => locationEditFingerprint(state))
    const requestA = coordinator.runLatest(() => a.promise, value => applied.push(value))
    const requestB = coordinator.runLatest(() => b.promise, value => applied.push(value))

    b.resolve('B')
    await expect(requestB).resolves.toEqual({ status: 'applied', value: 'B' })
    a.resolve('A')
    await expect(requestA).resolves.toEqual({ status: 'stale' })
    expect(applied).toEqual(['B'])
  })

  it('does not apply or report an async result after dispose', async () => {
    const state = draft()
    const pending = deferred<string>()
    const apply = vi.fn()
    const report = vi.fn()
    const coordinator = createLocationEditCoordinator(() => locationEditFingerprint(state))
    const request = coordinator.runLatest(() => pending.promise, apply, report)

    coordinator.dispose()
    pending.resolve('late')

    await expect(request).resolves.toEqual({ status: 'stale' })
    expect(apply).not.toHaveBeenCalled()
    expect(report).not.toHaveBeenCalled()
  })

  it('retains the last valid point when the current request fails', async () => {
    const state = draft({ locationConfirmed: true })
    const apply = vi.fn()
    const report = vi.fn()
    const coordinator = createLocationEditCoordinator(() => locationEditFingerprint(state))

    await expect(coordinator.runLatest(
      async () => { throw new Error('network') }, apply, report,
    )).resolves.toMatchObject({ status: 'failed' })
    expect(apply).not.toHaveBeenCalled()
    expect(report).toHaveBeenCalledOnce()
    expect(state).toMatchObject({
      locationLng: 121.4737,
      locationLat: 31.2304,
      locationConfirmed: true,
    })
  })

  it('detects marker fingerprint changes and clears only map fields for CITY', () => {
    const state = Object.assign(draft(), { addressDistrictCode: '310115' })
    const before = locationEditFingerprint(state)
    state.markerLabel = '新标记点'
    state.locationConfirmed = false
    expect(locationEditFingerprint(state)).not.toBe(before)

    clearLocationForCity(state)
    expect(state).toMatchObject({
      districtCode: '',
      markerLabel: '',
      locationConfirmed: false,
    })
    expect(state.locationLat).toBeUndefined()
    expect(state.locationLng).toBeUndefined()
    expect(state.addressDistrictCode).toBe('310115')
  })
})

describe('controlled current-location selection', () => {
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
