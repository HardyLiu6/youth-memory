import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  applyLocatedPosition,
  buildFoodMapProfilePayload,
  confirmLocatedPosition,
  createFoodMapProfileDraft,
  locationTextForPrecision,
  needsPrivacyConfirmation,
  resolveLocatedCityCode,
  setLocationPrecision,
} from './profile-runtime'
import type { CityCatalogItem, FoodMapOptions, MyFoodMapProfile } from '@/types'

const source = readFileSync(resolve(__dirname, 'profile.vue'), 'utf8')
const city: CityCatalogItem = {
  cityCode: 'shanghai',
  cityName: '上海',
  provinceName: '上海市',
  cityAdcode: '310000',
  longitude: 121.47,
  latitude: 31.23,
}
const options: FoodMapOptions = {
  availabilityStatuses: ['OPEN_TO_MEET', 'PASSING_BY'],
  foodTags: ['COFFEE', 'CITY_WALK'],
  privacyPolicyVersion: 'map-v2',
  privacyPolicyText: '当前地图隐私说明',
}
const profile: MyFoodMapProfile = {
  cityCode: 'shanghai',
  locationLat: 31.2,
  locationLng: 121.4,
  locationText: '旧位置',
  locationPrecision: 'PRECISE',
  availabilityStatus: 'OPEN_TO_MEET',
  foodTags: ['COFFEE'],
  message: '周末可约',
  visible: true,
  moderationStatus: 'NORMAL',
  privacyPolicyVersion: 'map-v2',
  privacyConfirmedAt: '2026-07-01T00:00:00Z',
  updatedAt: '2026-07-01T00:00:00Z',
}

describe('food-map profile payload privacy', () => {
  it('resolves a located municipality back to the backend controlled city code', () => {
    expect(resolveLocatedCityCode({
      province: '上海',
      provinceCode: '310000',
      city: '上海',
      cityCode: 'shanghai',
      cityAdcode: '310000',
      district: '浦东新区',
      districtCode: '310115',
    }, [{ ...city, cityCode: '310100', cityAdcode: '310100', provinceAdcode: '310000' }]))
      .toBe('310100')
  })

  it('limits DISTRICT text to the district while PRECISE may keep the selected address', () => {
    const located = {
      formattedAddress: '上海市浦东新区张江路 100 号',
      address: {
        province: '上海', city: '上海', cityCode: 'shanghai', district: '浦东新区',
      },
    }
    expect(locationTextForPrecision('DISTRICT', located)).toBe('上海 浦东新区')
    expect(locationTextForPrecision('PRECISE', located)).toBe('上海市浦东新区张江路 100 号')
  })

  it('clears coordinates immediately and omits them from a CITY payload', () => {
    const draft = createFoodMapProfileDraft(profile)
    applyLocatedPosition(draft, {
      longitude: 121.5,
      latitude: 31.25,
      formattedAddress: '上海市浦东新区',
      cityCode: 'shanghai',
    })
    confirmLocatedPosition(draft)

    setLocationPrecision(draft, 'CITY')
    const result = buildFoodMapProfilePayload(draft, profile, options, [city], true)

    expect(result).toEqual({
      ok: true,
      payload: expect.objectContaining({
        cityCode: 'shanghai',
        locationPrecision: 'CITY',
        locationLat: undefined,
        locationLng: undefined,
        locationText: undefined,
        availabilityStatus: 'OPEN_TO_MEET',
        foodTags: ['COFFEE'],
        message: '周末可约',
        visible: true,
        privacyPolicyVersion: 'map-v2',
      }),
    })
  })

  it.each(['DISTRICT', 'PRECISE'] as const)(
    'blocks %s until this location is explicitly confirmed',
    (precision) => {
      const draft = createFoodMapProfileDraft(profile)
      setLocationPrecision(draft, precision)

      const result = buildFoodMapProfilePayload(draft, profile, options, [city], true)

      expect(result).toEqual({ ok: false, error: '请先选择并确认本次位置' })
    },
  )

  it('submits only the newly selected and confirmed location for precise modes', () => {
    const draft = createFoodMapProfileDraft(profile)
    setLocationPrecision(draft, 'DISTRICT')
    applyLocatedPosition(draft, {
      longitude: 121.507255,
      latitude: 31.245944,
      formattedAddress: '上海市浦东新区',
      cityCode: 'shanghai',
    })
    confirmLocatedPosition(draft)

    const result = buildFoodMapProfilePayload(draft, profile, options, [city], true)

    expect(result).toEqual({
      ok: true,
      payload: expect.objectContaining({
        locationPrecision: 'DISTRICT',
        locationLat: 31.245944,
        locationLng: 121.507255,
        locationText: '上海市浦东新区',
      }),
    })
  })

  it('never reuses coordinates loaded from the server without a new confirmation', () => {
    const draft = createFoodMapProfileDraft(profile)
    expect(draft.locationLat).toBeUndefined()
    expect(draft.locationLng).toBeUndefined()
    expect(buildFoodMapProfilePayload(draft, profile, options, [city], true)).toEqual({
      ok: false,
      error: '请先选择并确认本次位置',
    })
  })

  it('rejects non-finite and out-of-range coordinates', () => {
    for (const [longitude, latitude] of [[Number.NaN, 31], [72, 31], [121, 55]]) {
      const draft = createFoodMapProfileDraft(profile)
      expect(applyLocatedPosition(draft, {
        longitude,
        latitude,
        formattedAddress: '无效位置',
        cityCode: 'shanghai',
      })).toBe(false)
    }
  })
})

describe('food-map privacy confirmation rules', () => {
  it('requires current consent for first creation, false-to-true, version drift and precision upgrade', () => {
    const first = createFoodMapProfileDraft(null)
    first.cityCode = 'shanghai'
    first.visible = true
    expect(needsPrivacyConfirmation(null, first, options)).toBe(true)

    const enabling = createFoodMapProfileDraft({ ...profile, visible: false })
    enabling.visible = true
    expect(needsPrivacyConfirmation({ ...profile, visible: false }, enabling, options)).toBe(true)

    const drift = createFoodMapProfileDraft({ ...profile, privacyPolicyVersion: 'map-v1' })
    expect(needsPrivacyConfirmation({ ...profile, privacyPolicyVersion: 'map-v1' }, drift, options)).toBe(true)

    const upgrade = createFoodMapProfileDraft({ ...profile, locationPrecision: 'CITY' })
    setLocationPrecision(upgrade, 'PRECISE')
    expect(needsPrivacyConfirmation({ ...profile, locationPrecision: 'CITY' }, upgrade, options)).toBe(true)
  })

  it('blocks a required confirmation but allows closing visibility with the complete current payload', () => {
    const enabling = createFoodMapProfileDraft({ ...profile, visible: false })
    enabling.visible = true
    expect(buildFoodMapProfilePayload(enabling, { ...profile, visible: false }, options, [city], false))
      .toEqual({ ok: false, error: '请确认蹭饭地图隐私说明' })

    const closing = createFoodMapProfileDraft(profile)
    closing.visible = false
    expect(buildFoodMapProfilePayload(closing, profile, options, [city], false)).toEqual({
      ok: true,
      payload: expect.objectContaining({
        visible: false,
        locationPrecision: 'CITY',
        locationLat: undefined,
        locationLng: undefined,
        privacyPolicyVersion: 'map-v2',
      }),
    })
  })

  it('accepts only controlled cities and backend-provided statuses and tags', () => {
    const draft = createFoodMapProfileDraft(profile)
    setLocationPrecision(draft, 'CITY')
    draft.availabilityStatus = 'LIMITED_AVAILABILITY'
    expect(buildFoodMapProfilePayload(draft, profile, options, [city], true)).toEqual({
      ok: false,
      error: '请选择有效的约饭状态',
    })
    draft.availabilityStatus = 'OPEN_TO_MEET'
    draft.foodTags = ['HOT_POT']
    expect(buildFoodMapProfilePayload(draft, profile, options, [city], true)).toEqual({
      ok: false,
      error: '请选择有效的地图标签',
    })
    draft.foodTags = []
    draft.cityCode = 'free-text-city'
    expect(buildFoodMapProfilePayload(draft, profile, options, [city], true)).toEqual({
      ok: false,
      error: '请选择受支持的城市',
    })
  })

  it('keeps malformed nullable option fields gated instead of throwing', () => {
    const draft = createFoodMapProfileDraft(profile)
    setLocationPrecision(draft, 'CITY')
    expect(() => buildFoodMapProfilePayload(
      draft,
      profile,
      { ...options, availabilityStatuses: null, foodTags: null } as never,
      [city],
      true,
    )).not.toThrow()
    expect(buildFoodMapProfilePayload(
      draft,
      profile,
      { ...options, availabilityStatuses: null, foodTags: null } as never,
      [city],
      true,
    )).toEqual({ ok: false, error: '请选择有效的约饭状态' })
  })
})

describe('food-map profile page states', () => {
  it('gates save on all three real dependencies and provides retryable product states', () => {
    expect(source).toContain('loadProfileDependencies')
    expect(source).toContain('profileDependenciesReady')
    expect(source).toContain('暂时无法加载蹭饭资料')
    expect(source).toContain('@click="loadProfileDependencies"')
    expect(source).toContain(':disabled="!canSave"')
  })

  it('renders statuses and tags from options and cities from the controlled catalog', () => {
    expect(source).toContain('options.value?.availabilityStatuses')
    expect(source).toContain('options.value?.foodTags')
    expect(source).toContain('cityCatalog')
    expect(source).not.toContain("ref<AvailabilityStatus[]>([")
    expect(source).not.toContain("ref<FoodTag[]>([")
  })

  it('keeps admin moderation separate from owner visibility and uses active location only', () => {
    expect(source).toContain("myProfile?.moderationStatus === 'HIDDEN'")
    expect(source).toContain('管理员隐藏期间不会公开展示')
    expect(source).toContain('locateCurrentAddress')
    expect(source).toContain('确认使用本次位置')
    expect(source).not.toContain('defaultPrivacyText')
  })

  it('keeps drafts on failure and protects edits made while saving', () => {
    expect(source).toContain('const submittedSnapshot = serializeFoodMapDraft(form)')
    expect(source).toContain("serializeFoodMapDraft(form) === submittedSnapshot")
    expect(source).toContain('已保存，当前修改尚未提交')
    expect(source).toContain('@change="onVisibleChange"')
  })

  it('does not change visibility when a one-time location result is rejected', () => {
    const draft = createFoodMapProfileDraft({ ...profile, visible: false })
    const accepted = applyLocatedPosition(draft, {
      longitude: Number.NaN,
      latitude: 31,
      formattedAddress: '无效位置',
      cityCode: 'shanghai',
    })
    expect(accepted).toBe(false)
    expect(draft.visible).toBe(false)
  })
})
