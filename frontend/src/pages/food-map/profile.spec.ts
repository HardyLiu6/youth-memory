import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { computed, defineComponent, h, reactive, ref } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import {
  CITY_LOCATION_CONSENT,
  PRECISE_LOCATION_CONSENT,
  PRECISE_LOCATION_DISCLOSURE,
  createFoodMapProfileController,
} from './profile-controller'
import {
  getSelectableControlA11yState,
  useFoodMapProfilePageActions,
} from './profile-page-actions'
import {
  applyLocatedPosition,
  buildControlledLocationSelection,
  buildFoodMapProfilePayload,
  confirmLocatedPosition,
  createFoodMapProfileDraft,
  hasValidFoodMapOptions,
  locationTextForPrecision,
  needsPrivacyConfirmation,
  resolveLocatedCityCode,
  setLocationPrecision,
} from './profile-runtime'
import type { CityCatalogItem, FoodMapOptions, MyFoodMapProfile } from '@/types'
import type { LocatedAddress } from '@/platform/location'
import {
  CITY_CLOSE_ID,
  CITY_TRIGGER_ID,
  cityOptionId,
  createCityPickerFocusController,
  handleAccessibleActivation,
  handleDialogEscape,
} from './profile-accessibility'

const profileTemplateSource = readFileSync(resolve(__dirname, 'profile.vue'), 'utf8')

const city: CityCatalogItem = {
  cityCode: '310100',
  cityName: '上海',
  provinceName: '上海市',
  provinceAdcode: '310000',
  cityAdcode: '310100',
  longitude: 121.47,
  latitude: 31.23,
}
const options: FoodMapOptions = {
  availabilityStatuses: ['OPEN_TO_MEET', 'LIMITED_AVAILABILITY', 'PASSING_BY'],
  foodTags: [
    'COFFEE', 'MILK_TEA', 'HOT_POT', 'BBQ',
    'CANTEEN_MEMORY', 'CITY_WALK', 'WEEKEND_MEAL', 'OTHER',
  ],
  privacyPolicyVersion: 'map-v2',
  privacyPolicyText: '当前地图隐私说明',
}
const profile: MyFoodMapProfile = {
  cityCode: '310100',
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
  it.each([
    ['DISTRICT', '', '上海 浦东新区 用户确认点'],
    ['PRECISE', '张江人工确认点', '张江人工确认点'],
  ] as const)('builds a %s marker only from the controlled city, selected district and user label', (
    precision, preciseLabel, expectedText,
  ) => {
    expect(buildControlledLocationSelection({
      city,
      districtName: '浦东新区',
      precision,
      markerColumn: 2,
      markerRow: 0,
      preciseLabel,
    })).toEqual({
      cityCode: '310100',
      longitude: 121.49,
      latitude: 31.245,
      formattedAddress: expectedText,
    })
  })

  it('derives different valid coordinates from different user-selected grid points', () => {
    const west = buildControlledLocationSelection({
      city, districtName: '浦东新区', precision: 'DISTRICT', markerColumn: 0, markerRow: 1,
    })
    const east = buildControlledLocationSelection({
      city, districtName: '浦东新区', precision: 'DISTRICT', markerColumn: 2, markerRow: 1,
    })
    expect(west).toMatchObject({ longitude: 121.45, latitude: 31.23 })
    expect(east).toMatchObject({ longitude: 121.49, latitude: 31.23 })
    expect(west?.longitude).not.toBe(east?.longitude)
  })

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
      cityCode: '310100',
    })
    confirmLocatedPosition(draft)

    setLocationPrecision(draft, 'CITY')
    const result = buildFoodMapProfilePayload(draft, profile, options, [city], true)

    expect(result).toEqual({
      ok: true,
      payload: expect.objectContaining({
        cityCode: '310100',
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
      cityCode: '310100',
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
        cityCode: '310100',
      })).toBe(false)
    }
  })
})

describe('food-map privacy confirmation rules', () => {
  it('accepts only complete unique backend option enums and nonblank privacy copy', () => {
    expect(hasValidFoodMapOptions(options)).toBe(true)
    for (const invalid of [
      { ...options, availabilityStatuses: [] },
      { ...options, availabilityStatuses: ['OPEN_TO_MEET', 'OPEN_TO_MEET'] },
      { ...options, availabilityStatuses: ['OPEN_TO_MEET', 'UNKNOWN'] },
      { ...options, foodTags: [] },
      { ...options, foodTags: ['COFFEE', 'COFFEE'] },
      { ...options, foodTags: ['COFFEE', 'UNKNOWN'] },
      { ...options, privacyPolicyVersion: '   ' },
      { ...options, privacyPolicyText: '' },
    ]) {
      expect(hasValidFoodMapOptions(invalid as never)).toBe(false)
    }
  })

  it('requires current consent for first creation, false-to-true, version drift and precision upgrade', () => {
    const first = createFoodMapProfileDraft(null)
    first.cityCode = '310100'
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

  it('blocks a required confirmation before building the complete update payload', () => {
    const enabling = createFoodMapProfileDraft({ ...profile, visible: false })
    enabling.visible = true
    expect(buildFoodMapProfilePayload(enabling, { ...profile, visible: false }, options, [city], false))
      .toEqual({ ok: false, error: '请确认蹭饭地图隐私说明' })

  })

  it('accepts only controlled cities and backend-provided statuses and tags', () => {
    const draft = createFoodMapProfileDraft(profile)
    setLocationPrecision(draft, 'CITY')
    draft.availabilityStatus = 'UNKNOWN' as never
    expect(buildFoodMapProfilePayload(draft, profile, options, [city], true)).toEqual({
      ok: false,
      error: '请选择有效的约饭状态',
    })
    draft.availabilityStatus = 'OPEN_TO_MEET'
    draft.foodTags = ['UNKNOWN' as never]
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
  it('uses the exact CITY consent copy and reserves precise disclosure for precise modes', () => {
    expect(CITY_LOCATION_CONSENT).toBe('我已了解并同意仅展示城市级位置信息。')
    expect(PRECISE_LOCATION_CONSENT).toBe('我已阅读并确认本次地图隐私说明与位置精度。')
  })

  it('does not change visibility when a one-time location result is rejected', () => {
    const draft = createFoodMapProfileDraft({ ...profile, visible: false })
    const accepted = applyLocatedPosition(draft, {
      longitude: Number.NaN,
      latitude: 31,
      formattedAddress: '无效位置',
      cityCode: '310100',
    })
    expect(accepted).toBe(false)
    expect(draft.visible).toBe(false)
  })

  it('provides reusable accessible states for the production selectable controls', () => {
    expect(getSelectableControlA11yState('radio', true, '欢迎约饭')).toEqual({
      role: 'radio', 'aria-checked': 'true', 'aria-label': '欢迎约饭',
    })
    expect(getSelectableControlA11yState('checkbox', false, CITY_LOCATION_CONSENT)).toEqual({
      role: 'checkbox', 'aria-checked': 'false', 'aria-label': CITY_LOCATION_CONSENT,
    })
    expect(getSelectableControlA11yState('toggle', true, '咖啡')).toEqual({
      'aria-pressed': 'true', 'aria-label': '咖啡',
    })
  })

  it('wires every production uni-button root for explicit keyboard activation', () => {
    expect(profileTemplateSource.match(/tabindex="0"/gu)?.length || 0).toBeGreaterThanOrEqual(7)
    expect(profileTemplateSource).toContain('@keydown.enter.prevent')
    expect(profileTemplateSource).toContain('@keydown.space.prevent')
    expect(profileTemplateSource).toContain('role="switch"')
    expect(profileTemplateSource).toContain(':aria-disabled="!canSave"')
  })

  it('offers controlled district and marker selection without requiring browser geolocation', () => {
    expect(profileTemplateSource).toContain('aria-label="选择区县"')
    expect(profileTemplateSource).toContain('data-location-action="select-controlled-marker"')
    expect(profileTemplateSource).toContain('确认使用本次位置')
    expect(profileTemplateSource).toContain('selectControlledMarker')
  })

  it('invalidates a confirmed precise candidate after its label changes and clears manual highlight before location assist', () => {
    expect(profileTemplateSource).toContain('@input="handlePreciseMarkerLabelInput"')
    expect(profileTemplateSource).toMatch(/function handlePreciseMarkerLabelInput\(\)[\s\S]*setLocationPrecision\(form, 'PRECISE'\)[\s\S]*selectedMarkerId\.value = ''/u)
    expect(profileTemplateSource).toContain('@click="locateOnceFromPage"')
    expect(profileTemplateSource).toMatch(/async function locateOnceFromPage\(\)[\s\S]*selectedMarkerId\.value = ''[\s\S]*await locateOnceFromActions\(\)/u)
  })

  it('keeps district and marker controls at the 44 CSS pixel H5 touch-target baseline', () => {
    expect(profileTemplateSource).toMatch(/\.fmp-district-option\s*\{[\s\S]*min-height: 88rpx;/u)
    expect(profileTemplateSource).toMatch(/\.fmp-marker-option\s*\{[\s\S]*min-height: 88rpx;/u)
  })

  it('wires city popup focus entry, Escape close and focus restoration through one controller', () => {
    expect(profileTemplateSource).toContain('id="food-map-city-trigger"')
    expect(profileTemplateSource).toContain('id="food-map-city-close"')
    expect(profileTemplateSource).toContain('@keydown.esc.prevent="handleCityDialogEscape"')
    expect(profileTemplateSource).toContain('@close="closeCityPicker"')
    expect(profileTemplateSource).toContain('cityPickerFocus.open')
    expect(profileTemplateSource).toContain('cityPickerFocus.close')
  })
})

describe('food-map profile keyboard and focus runtime', () => {
  it.each(['Enter', ' '])('activates %j once and prevents its default keyboard behavior', (key) => {
    const action = vi.fn()
    const event = { key, preventDefault: vi.fn() }

    expect(handleAccessibleActivation(event, action)).toBe(true)
    expect(event.preventDefault).toHaveBeenCalledTimes(1)
    expect(action).toHaveBeenCalledTimes(1)
  })

  it('does not toggle a disabled switch or a key event bubbled from its child control', () => {
    const action = vi.fn()
    const root = {}
    const child = {}
    const disabledEvent = { key: 'Enter', target: root, currentTarget: root, preventDefault: vi.fn() }
    const childEvent = { key: ' ', target: child, currentTarget: root, preventDefault: vi.fn() }

    expect(handleAccessibleActivation(disabledEvent, action, { disabled: true, selfOnly: true })).toBe(false)
    expect(handleAccessibleActivation(childEvent, action, { selfOnly: true })).toBe(false)
    expect(action).not.toHaveBeenCalled()
  })

  it('focuses the selected city on open, closes on request and restores the trigger focus', async () => {
    const focused: string[] = []
    let open = false
    const elements = new Map([
      [CITY_TRIGGER_ID, { focus: () => focused.push(CITY_TRIGGER_ID) }],
      [CITY_CLOSE_ID, { focus: () => focused.push(CITY_CLOSE_ID) }],
      [cityOptionId('310100'), { focus: () => focused.push(cityOptionId('310100')) }],
    ])
    const focus = createCityPickerFocusController({
      setOpen: (value) => { open = value },
      nextTick: async () => {},
      resolveElement: (id) => elements.get(id) || null,
    })

    await focus.open('310100')
    expect(open).toBe(true)
    expect(focused).toEqual([cityOptionId('310100')])

    await focus.close()
    expect(open).toBe(false)
    expect(focused).toEqual([cityOptionId('310100'), CITY_TRIGGER_ID])
  })

  it('routes Escape through close and restores trigger focus', async () => {
    const triggerFocus = vi.fn()
    let open = true
    const focus = createCityPickerFocusController({
      setOpen: (value) => { open = value },
      nextTick: async () => {},
      resolveElement: (id) => id === CITY_TRIGGER_ID ? { focus: triggerFocus } : null,
    })
    const event = { key: 'Escape', preventDefault: vi.fn() }

    await expect(handleDialogEscape(event, focus.close)).resolves.toBe(true)

    expect(open).toBe(false)
    expect(event.preventDefault).toHaveBeenCalledTimes(1)
    expect(triggerFocus).toHaveBeenCalledTimes(1)
  })

  it('falls back to focusing the close control when the selected city is unavailable', async () => {
    const closeFocus = vi.fn()
    const focus = createCityPickerFocusController({
      setOpen: vi.fn(),
      nextTick: async () => {},
      resolveElement: (id) => id === CITY_CLOSE_ID ? { focus: closeFocus } : null,
    })

    await focus.open('missing')

    expect(closeFocus).toHaveBeenCalledTimes(1)
  })
})

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise
    reject = rejectPromise
  })
  return { promise, resolve, reject }
}

function controllerDependencies(overrides: Record<string, unknown> = {}) {
  return {
    getProfile: vi.fn(async () => profile),
    getOptions: vi.fn(async () => options),
    listCities: vi.fn(async () => [city]),
    updateProfile: vi.fn(async () => profile),
    updateVisibility: vi.fn(async () => ({ ...profile, visible: false })),
    ...overrides,
  }
}

describe('food-map profile production controller', () => {
  it('keeps all dependencies gated after failure and makes a real retry ready', async () => {
    const dependencies = controllerDependencies({
      getProfile: vi.fn()
        .mockRejectedValueOnce(new Error('network'))
        .mockResolvedValueOnce(profile),
    })
    const controller = createFoodMapProfileController(dependencies)
    const draft = createFoodMapProfileDraft(null)

    await expect(controller.load(draft)).resolves.toBe(false)
    expect(controller.ready.value).toBe(false)
    expect(controller.error.value).toBe('暂时无法加载蹭饭资料，请稍后重试')

    await expect(controller.load(draft)).resolves.toBe(true)
    expect(controller.ready.value).toBe(true)
    expect(draft.cityCode).toBe('310100')
  })

  it('keeps an empty controlled city catalog gated with an explicit retryable error', async () => {
    const dependencies = controllerDependencies({
      listCities: vi.fn().mockResolvedValueOnce([]).mockResolvedValueOnce([city]),
    })
    const controller = createFoodMapProfileController(dependencies)
    const draft = createFoodMapProfileDraft(null)

    await expect(controller.load(draft)).resolves.toBe(false)

    expect(controller.ready.value).toBe(false)
    expect(controller.cities.value).toEqual([])
    expect(controller.error.value).toBe('暂未开放城市')

    await expect(controller.load(draft)).resolves.toBe(true)
    expect(controller.ready.value).toBe(true)
    expect(controller.error.value).toBe('')
  })

  it('ignores a first batch that finishes after retry and never overwrites the newer edit', async () => {
    const oldProfile = deferred<MyFoodMapProfile>()
    const oldOptions = deferred<FoodMapOptions>()
    const oldCities = deferred<CityCatalogItem[]>()
    const dependencies = controllerDependencies({
      getProfile: vi.fn().mockReturnValueOnce(oldProfile.promise).mockResolvedValueOnce({ ...profile, message: '新批次' }),
      getOptions: vi.fn().mockReturnValueOnce(oldOptions.promise).mockResolvedValueOnce(options),
      listCities: vi.fn().mockReturnValueOnce(oldCities.promise).mockResolvedValueOnce([city]),
    })
    const controller = createFoodMapProfileController(dependencies)
    const draft = createFoodMapProfileDraft(null)

    const first = controller.load(draft)
    await controller.load(draft)
    draft.message = '用户在新批次后的编辑'
    oldProfile.resolve({ ...profile, message: '迟到旧批次' })
    oldOptions.resolve(options)
    oldCities.resolve([city])
    await first

    expect(controller.profile.value?.message).toBe('新批次')
    expect(draft.message).toBe('用户在新批次后的编辑')
  })

  it('invalidates a pending load on dispose without writing controller refs or draft', async () => {
    const pendingProfile = deferred<MyFoodMapProfile>()
    const pendingOptions = deferred<FoodMapOptions>()
    const pendingCities = deferred<CityCatalogItem[]>()
    const dependencies = controllerDependencies({
      getProfile: vi.fn(() => pendingProfile.promise),
      getOptions: vi.fn(() => pendingOptions.promise),
      listCities: vi.fn(() => pendingCities.promise),
    })
    const controller = createFoodMapProfileController(dependencies)
    const draft = createFoodMapProfileDraft(null)
    const loading = controller.load(draft)

    controller.dispose()
    pendingProfile.resolve(profile)
    pendingOptions.resolve(options)
    pendingCities.resolve([city])
    await loading

    expect(controller.profile.value).toBeNull()
    expect(controller.options.value).toBeNull()
    expect(controller.cities.value).toEqual([])
    expect(controller.error.value).toBe('')
    expect(draft).toEqual(createFoodMapProfileDraft(null))
  })

  it('does not send PUT when current privacy confirmation is required but absent', async () => {
    const dependencies = controllerDependencies({
      getProfile: vi.fn(async () => ({ ...profile, visible: false, locationPrecision: 'CITY' })),
    })
    const controller = createFoodMapProfileController(dependencies)
    const draft = createFoodMapProfileDraft(null)
    await controller.load(draft)
    draft.visible = true

    const result = await controller.save(draft, false)

    expect(result).toEqual({ ok: false, error: '请确认蹭饭地图隐私说明' })
    expect(dependencies.updateProfile).not.toHaveBeenCalled()
    expect(dependencies.updateVisibility).not.toHaveBeenCalled()
  })

  it('closes through visibility PATCH and keeps stored precision, position and moderation response', async () => {
    const hidden = { ...profile, visible: false, moderationStatus: 'HIDDEN' as const }
    const dependencies = controllerDependencies({
      getProfile: vi.fn().mockResolvedValueOnce(profile).mockResolvedValueOnce(hidden),
      updateVisibility: vi.fn(async () => hidden),
    })
    const controller = createFoodMapProfileController(dependencies)
    const draft = createFoodMapProfileDraft(null)
    await controller.load(draft)
    draft.visible = false

    const result = await controller.save(draft, false)

    expect(result.ok).toBe(true)
    expect(dependencies.updateVisibility).toHaveBeenCalledWith(false)
    expect(dependencies.updateProfile).not.toHaveBeenCalled()
    expect(controller.profile.value).toMatchObject({
      visible: false,
      locationPrecision: 'PRECISE',
      locationLat: 31.2,
      locationLng: 121.4,
      moderationStatus: 'HIDDEN',
    })
    expect(draft.locationPrecision).toBe('PRECISE')
  })

  it('keeps other draft edits unsaved when visibility PATCH only closes the stored profile', async () => {
    const dependencies = controllerDependencies({
      getProfile: vi.fn()
        .mockResolvedValueOnce(profile)
        .mockResolvedValueOnce({ ...profile, visible: false }),
    })
    const controller = createFoodMapProfileController(dependencies)
    const draft = createFoodMapProfileDraft(null)
    await controller.load(draft)
    draft.message = '关闭后仍待保存的新留言'
    draft.visible = false

    const result = await controller.save(draft, false)

    expect(result).toEqual({ ok: true, dirty: true })
    expect(controller.profile.value?.message).toBe('周末可约')
    expect(controller.profile.value?.visible).toBe(false)
    expect(draft.message).toBe('关闭后仍待保存的新留言')
  })

  it('uses the authoritative refresh as baseline without overwriting edits made during the request', async () => {
    const pending = deferred<MyFoodMapProfile>()
    const cityProfile = { ...profile, locationPrecision: 'CITY' as const, locationLat: null, locationLng: null }
    const dependencies = controllerDependencies({
      getProfile: vi.fn()
        .mockResolvedValueOnce(cityProfile)
        .mockResolvedValueOnce({ ...cityProfile, message: '提交快照' }),
      updateProfile: vi.fn(() => pending.promise),
    })
    const controller = createFoodMapProfileController(dependencies)
    const draft = createFoodMapProfileDraft(null)
    await controller.load(draft)
    draft.message = '提交快照'

    const saving = controller.save(draft, true)
    draft.message = '请求期间的新编辑'
    pending.resolve({ ...cityProfile, message: '提交快照' })

    await expect(saving).resolves.toEqual({ ok: true, dirty: true })
    expect(controller.profile.value?.message).toBe('提交快照')
    expect(draft.message).toBe('请求期间的新编辑')
  })

  it('keeps the draft and baseline after save failure and deduplicates a pending save', async () => {
    const pending = deferred<MyFoodMapProfile>()
    const cityProfile = { ...profile, locationPrecision: 'CITY' as const, locationLat: null, locationLng: null }
    const dependencies = controllerDependencies({
      getProfile: vi.fn(async () => cityProfile),
      updateProfile: vi.fn(() => pending.promise),
    })
    const controller = createFoodMapProfileController(dependencies)
    const draft = createFoodMapProfileDraft(null)
    await controller.load(draft)
    draft.message = '保留的草稿'

    const first = controller.save(draft, true)
    await expect(controller.save(draft, true)).resolves.toEqual({ ok: false, error: '正在保存，请稍候' })
    expect(dependencies.updateProfile).toHaveBeenCalledTimes(1)
    pending.reject(new Error('network'))
    await expect(first).resolves.toEqual({ ok: false, error: '保存资料失败，请稍后重试' })
    expect(draft.message).toBe('保留的草稿')
    expect(controller.profile.value?.message).toBe('周末可约')
  })

  it('serializes a pending mutation through load and reconciles success authoritatively', async () => {
    const pendingMutation = deferred<MyFoodMapProfile>()
    const cityProfile = {
      ...profile, locationPrecision: 'CITY' as const, locationLat: null, locationLng: null,
    }
    const reconciled = { ...cityProfile, message: '服务端权威结果' }
    const dependencies = controllerDependencies({
      getProfile: vi.fn()
        .mockResolvedValueOnce(cityProfile)
        .mockResolvedValueOnce(reconciled),
      updateProfile: vi.fn(() => pendingMutation.promise),
    })
    const controller = createFoodMapProfileController(dependencies)
    const draft = createFoodMapProfileDraft(null)
    await controller.load(draft)
    draft.message = '保存 A'
    const saveA = controller.save(draft, true)

    await expect(controller.load(draft)).resolves.toBe(false)
    draft.message = '请求期间用户新编辑'
    await expect(controller.save(draft, true)).resolves.toEqual({
      ok: false, error: '正在保存，请稍候',
    })
    expect(dependencies.updateProfile).toHaveBeenCalledTimes(1)
    expect(dependencies.getProfile).toHaveBeenCalledTimes(1)
    expect(controller.saving.value).toBe(true)

    pendingMutation.resolve({ ...cityProfile, message: '非权威 mutation response' })
    await expect(saveA).resolves.toEqual({ ok: true, dirty: true })

    expect(dependencies.getProfile).toHaveBeenCalledTimes(2)
    expect(controller.profile.value).toEqual(reconciled)
    expect(draft.message).toBe('请求期间用户新编辑')
    expect(controller.saving.value).toBe(false)
  })

  it('reconciles a rejected mutation without allowing a second PUT or overwriting edits', async () => {
    const pendingMutation = deferred<MyFoodMapProfile>()
    const cityProfile = {
      ...profile, locationPrecision: 'CITY' as const, locationLat: null, locationLng: null,
    }
    const reconciled = { ...cityProfile, message: '服务端可能已写入 A' }
    const dependencies = controllerDependencies({
      getProfile: vi.fn()
        .mockResolvedValueOnce(cityProfile)
        .mockResolvedValueOnce(reconciled),
      updateProfile: vi.fn(() => pendingMutation.promise),
    })
    const controller = createFoodMapProfileController(dependencies)
    const draft = createFoodMapProfileDraft(null)
    await controller.load(draft)
    draft.message = '保存 A'
    const saveA = controller.save(draft, true)

    await expect(controller.load(draft)).resolves.toBe(false)
    draft.message = '未保存的 B'
    await expect(controller.save(draft, true)).resolves.toEqual({
      ok: false, error: '正在保存，请稍候',
    })
    pendingMutation.reject(new Error('network outcome unknown'))
    await expect(saveA).resolves.toEqual({ ok: false, error: '保存资料失败，请稍后重试' })

    expect(dependencies.updateProfile).toHaveBeenCalledTimes(1)
    expect(dependencies.getProfile).toHaveBeenCalledTimes(2)
    expect(controller.profile.value).toEqual(reconciled)
    expect(draft.message).toBe('未保存的 B')
    expect(controller.saving.value).toBe(false)
  })

  it.each([
    ['rejected', new Error('GET failed')],
    ['malformed', { unexpected: true }],
  ])('releases the mutation lock when authoritative GET is %s and allows a retry load', async (_, failedGet) => {
    const cityProfile = {
      ...profile, locationPrecision: 'CITY' as const, locationLat: null, locationLng: null,
    }
    const refreshed = { ...cityProfile, message: '重试后权威资料' }
    const getProfile = vi.fn()
      .mockResolvedValueOnce(cityProfile)
      .mockImplementationOnce(() => failedGet instanceof Error
        ? Promise.reject(failedGet)
        : Promise.resolve(failedGet))
      .mockResolvedValueOnce(refreshed)
    const dependencies = controllerDependencies({ getProfile })
    const controller = createFoodMapProfileController(dependencies)
    const draft = createFoodMapProfileDraft(null)
    await controller.load(draft)
    draft.message = '已提交的草稿'

    await expect(controller.save(draft, true)).resolves.toEqual({
      ok: false, error: '资料已提交，但暂时无法刷新，请稍后重试',
    })
    expect(controller.profile.value).toEqual(cityProfile)
    expect(draft.message).toBe('已提交的草稿')
    expect(controller.saving.value).toBe(false)
    expect(controller.error.value).toBe('资料已提交，但暂时无法刷新，请稍后重试')

    await expect(controller.load(draft)).resolves.toBe(true)
    expect(controller.profile.value).toEqual(refreshed)
    expect(controller.error.value).toBe('')
  })

  it('shows the exact additional disclosure only for DISTRICT and PRECISE', () => {
    expect(PRECISE_LOCATION_DISCLOSURE).toBe(
      '开启精确地址后，已验证同学可以在地图上看到你选定的位置点。系统不会持续获取你的实时定位；当前位置辅助仅在你主动点击时用于本次填充，可随时关闭或调整精度。',
    )
  })
})

function mountProfilePageActions({
  active = true,
  loadedProfile = profile,
  locate = vi.fn(async () => { throw new Error('location denied') }),
  confirmExit = true,
  updateProfile,
  profileRequest,
  deferModal = false,
  getProfile,
}: {
  active?: boolean
  loadedProfile?: MyFoodMapProfile
  locate?: () => Promise<LocatedAddress>
  confirmExit?: boolean
  updateProfile?: () => Promise<MyFoodMapProfile>
  profileRequest?: Promise<MyFoodMapProfile>
  deferModal?: boolean
  getProfile?: () => Promise<unknown>
} = {}) {
  const dependencies = controllerDependencies({
    getProfile: vi.fn(getProfile || (async () => profileRequest ? await profileRequest : loadedProfile)),
    ...(updateProfile ? { updateProfile: vi.fn(updateProfile) } : {}),
    updateVisibility: vi.fn(async () => ({ ...loadedProfile, visible: false })),
  })
  const controller = createFoodMapProfileController(dependencies)
  const form = reactive(createFoodMapProfileDraft(null))
  const consentChecked = ref(false)
  const canSave = computed(() => controller.ready.value
    && !controller.loading.value
    && !controller.saving.value)
  const initializePageAccess = vi.fn(async (loader: () => void | Promise<void>) => {
    if (!active) return false
    await loader()
    return true
  })
  const showToast = vi.fn()
  let modalSuccess: ((result: { confirm: boolean }) => void | Promise<void>) | null = null
  const showModal = vi.fn((modal: { success: (result: { confirm: boolean }) => void | Promise<void> }) => {
    if (deferModal) {
      modalSuccess = modal.success
      return
    }
    void modal.success({ confirm: confirmExit })
  })

  let actions!: ReturnType<typeof useFoodMapProfilePageActions>
  const wrapper = mount(defineComponent({
    setup() {
      actions = useFoodMapProfilePageActions({
        controller,
        form,
        consentChecked,
        canSave,
        cityCatalog: controller.cities,
        initializePageAccess,
        locateCurrentAddress: locate,
        formatLocationError: () => '定位失败，请手动选择地址',
        showToast,
        showModal,
      })
      return () => h('div', [
        h('button', { 'data-action': 'locate', onClick: actions.locateOnce }, '定位'),
        h('button', { 'data-action': 'save', onClick: actions.onSave }, '保存'),
        h('button', { 'data-action': 'exit', onClick: actions.onExit }, '退出'),
        h('button', {
          'data-action': 'consent',
          ...getSelectableControlA11yState(
            'checkbox', consentChecked.value, CITY_LOCATION_CONSENT,
          ),
        }, CITY_LOCATION_CONSENT),
      ])
    },
  }))

  return {
    wrapper,
    dependencies,
    controller,
    form,
    consentChecked,
    initializePageAccess,
    showToast,
    actions,
    confirmDeferredModal: async () => {
      await modalSuccess?.({ confirm: true })
    },
  }
}

describe('food-map profile mounted page glue', () => {
  it('does not request options, cities or profile when ACTIVE access is denied', async () => {
    const page = mountProfilePageActions({ active: false })
    await flushPromises()

    expect(page.initializePageAccess).toHaveBeenCalledTimes(1)
    expect(page.dependencies.getProfile).not.toHaveBeenCalled()
    expect(page.dependencies.getOptions).not.toHaveBeenCalled()
    expect(page.dependencies.listCities).not.toHaveBeenCalled()
  })

  it('mounts the same checkbox accessibility contract used by the production page', async () => {
    const page = mountProfilePageActions()
    await flushPromises()

    const consent = page.wrapper.get('[data-action="consent"]')
    expect(consent.element.tagName).toBe('BUTTON')
    expect(consent.attributes()).toMatchObject({
      role: 'checkbox',
      'aria-checked': 'false',
      'aria-label': CITY_LOCATION_CONSENT,
    })
  })

  it('keeps visibility and confirmation unchanged when one-time location fails', async () => {
    const page = mountProfilePageActions({
      loadedProfile: { ...profile, visible: false },
    })
    await flushPromises()
    page.form.locationPrecision = 'PRECISE'
    const before = {
      visible: page.form.visible,
      locationConfirmed: page.form.locationConfirmed,
    }

    await page.wrapper.get('[data-action="locate"]').trigger('click')
    await flushPromises()

    expect({
      visible: page.form.visible,
      locationConfirmed: page.form.locationConfirmed,
    }).toEqual(before)
  })

  it('confirms exit through visibility PATCH instead of profile PUT', async () => {
    const page = mountProfilePageActions()
    await flushPromises()

    await page.wrapper.get('[data-action="exit"]').trigger('click')
    await flushPromises()

    expect(page.dependencies.updateVisibility).toHaveBeenCalledWith(false)
    expect(page.dependencies.updateProfile).not.toHaveBeenCalled()
  })

  it('does not PUT when the mounted page refuses missing privacy confirmation', async () => {
    const cityProfile = {
      ...profile,
      visible: false,
      locationPrecision: 'CITY' as const,
      locationLat: null,
      locationLng: null,
    }
    const page = mountProfilePageActions({ loadedProfile: cityProfile })
    await flushPromises()
    page.form.visible = true

    await page.wrapper.get('[data-action="save"]').trigger('click')
    await flushPromises()

    expect(page.dependencies.updateProfile).not.toHaveBeenCalled()
    expect(page.showToast).toHaveBeenCalledWith({
      title: '请确认蹭饭地图隐私说明',
      icon: 'none',
    })
  })

  it('reports authoritative GET failure without showing a false save success toast', async () => {
    const cityProfile = {
      ...profile, locationPrecision: 'CITY' as const, locationLat: null, locationLng: null,
    }
    const getProfile = vi.fn()
      .mockResolvedValueOnce(cityProfile)
      .mockRejectedValueOnce(new Error('GET failed'))
    const page = mountProfilePageActions({ getProfile })
    await flushPromises()

    await page.wrapper.get('[data-action="save"]').trigger('click')
    await flushPromises()

    expect(page.showToast).toHaveBeenCalledWith({
      title: '资料已提交，但暂时无法刷新，请稍后重试',
      icon: 'none',
    })
    expect(page.showToast).not.toHaveBeenCalledWith({ title: '保存成功', icon: 'success' })
  })

  it('does not write page state when a pending initial load resolves after unmount', async () => {
    const pending = deferred<MyFoodMapProfile>()
    const page = mountProfilePageActions({ profileRequest: pending.promise })
    const initialDraft = { ...page.form, foodTags: [...page.form.foodTags] }

    page.wrapper.unmount()
    pending.resolve(profile)
    await flushPromises()

    expect(page.form).toEqual(initialDraft)
    expect(page.consentChecked.value).toBe(false)
    expect(page.showToast).not.toHaveBeenCalled()
    expect(page.controller.profile.value).toBeNull()
  })

  it('does not report a pending initial load rejection after unmount', async () => {
    const pending = deferred<MyFoodMapProfile>()
    const page = mountProfilePageActions({ profileRequest: pending.promise })

    page.wrapper.unmount()
    pending.reject(new Error('network'))
    await flushPromises()

    expect(page.controller.error.value).toBe('')
    expect(page.showToast).not.toHaveBeenCalled()
    expect(page.form).toEqual(createFoodMapProfileDraft(null))
  })

  it('does not apply or finish a pending location after unmount', async () => {
    const pending = deferred<LocatedAddress>()
    const page = mountProfilePageActions({
      locate: () => pending.promise,
      loadedProfile: { ...profile, visible: false },
    })
    await flushPromises()
    page.form.locationPrecision = 'PRECISE'
    await page.wrapper.get('[data-action="locate"]').trigger('click')
    expect(page.actions.locating.value).toBe(true)

    page.wrapper.unmount()
    pending.resolve({
      source: 'amap',
      longitude: 121.5,
      latitude: 31.2,
      formattedAddress: '上海市浦东新区',
      address: {
        province: '上海市', provinceCode: '310000', city: '上海市',
        cityCode: '310100', cityAdcode: '310100', district: '浦东新区', districtCode: '310115',
      },
    })
    await flushPromises()

    expect(page.form.locationText).toBeUndefined()
    expect(page.form.locationConfirmed).toBe(false)
    expect(page.form.visible).toBe(false)
    expect(page.actions.locating.value).toBe(true)
    expect(page.showToast).not.toHaveBeenCalled()
  })

  it('does not toast or release locating when a pending location rejects after unmount', async () => {
    const pending = deferred<LocatedAddress>()
    const page = mountProfilePageActions({ locate: () => pending.promise })
    await flushPromises()
    page.form.locationPrecision = 'PRECISE'
    await page.wrapper.get('[data-action="locate"]').trigger('click')

    page.wrapper.unmount()
    pending.reject(new Error('permission denied'))
    await flushPromises()

    expect(page.actions.locating.value).toBe(true)
    expect(page.showToast).not.toHaveBeenCalled()
  })

  it('does not toast or rewrite consent when a pending save settles after unmount', async () => {
    const pending = deferred<MyFoodMapProfile>()
    const cityProfile = {
      ...profile, locationPrecision: 'CITY' as const, locationLat: null, locationLng: null,
    }
    const page = mountProfilePageActions({
      loadedProfile: cityProfile,
      updateProfile: () => pending.promise,
    })
    await flushPromises()
    page.consentChecked.value = true
    await page.wrapper.get('[data-action="save"]').trigger('click')

    page.wrapper.unmount()
    pending.resolve({ ...cityProfile, message: '已写服务端' })
    await flushPromises()

    expect(page.consentChecked.value).toBe(true)
    expect(page.showToast).not.toHaveBeenCalled()
    expect(page.controller.profile.value).toEqual(cityProfile)
    expect(page.dependencies.getProfile).toHaveBeenCalledTimes(1)
  })

  it('does not reconcile or report a pending save rejection after unmount', async () => {
    const pending = deferred<MyFoodMapProfile>()
    const cityProfile = {
      ...profile, locationPrecision: 'CITY' as const, locationLat: null, locationLng: null,
    }
    const page = mountProfilePageActions({
      loadedProfile: cityProfile,
      updateProfile: () => pending.promise,
    })
    await flushPromises()
    await page.wrapper.get('[data-action="save"]').trigger('click')

    page.wrapper.unmount()
    pending.reject(new Error('network'))
    await flushPromises()

    expect(page.showToast).not.toHaveBeenCalled()
    expect(page.controller.error.value).toBe('')
    expect(page.dependencies.getProfile).toHaveBeenCalledTimes(1)
  })

  it('ignores a deferred exit modal callback after unmount', async () => {
    const page = mountProfilePageActions({ deferModal: true })
    await flushPromises()
    await page.wrapper.get('[data-action="exit"]').trigger('click')

    page.wrapper.unmount()
    await page.confirmDeferredModal()
    await flushPromises()

    expect(page.form.visible).toBe(true)
    expect(page.dependencies.updateVisibility).not.toHaveBeenCalled()
    expect(page.dependencies.updateProfile).not.toHaveBeenCalled()
  })
})
