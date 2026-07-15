import { computed, defineComponent, h, reactive, ref } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import {
  CITY_LOCATION_CONSENT,
  PRECISE_LOCATION_CONSENT,
  PRECISE_LOCATION_DISCLOSURE,
  createFoodMapProfileController,
} from './profile-controller'
import { useFoodMapProfilePageActions } from './profile-page-actions'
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
  availabilityStatuses: ['OPEN_TO_MEET', 'PASSING_BY'],
  foodTags: ['COFFEE', 'CITY_WALK'],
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
    const dependencies = controllerDependencies({ updateVisibility: vi.fn(async () => hidden) })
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
    const dependencies = controllerDependencies()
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

  it('uses the PUT response as baseline without overwriting edits made during the request', async () => {
    const pending = deferred<MyFoodMapProfile>()
    const cityProfile = { ...profile, locationPrecision: 'CITY' as const, locationLat: null, locationLng: null }
    const dependencies = controllerDependencies({
      getProfile: vi.fn(async () => cityProfile),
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

  it('ignores an old save resolution after a newer load succeeds', async () => {
    const pendingSave = deferred<MyFoodMapProfile>()
    const cityProfile = {
      ...profile, locationPrecision: 'CITY' as const, locationLat: null, locationLng: null,
    }
    const newerProfile = { ...cityProfile, message: '新加载基线', visible: false }
    const dependencies = controllerDependencies({
      getProfile: vi.fn()
        .mockResolvedValueOnce(cityProfile)
        .mockResolvedValueOnce(newerProfile),
      updateProfile: vi.fn(() => pendingSave.promise),
    })
    const controller = createFoodMapProfileController(dependencies)
    const draft = createFoodMapProfileDraft(null)
    await controller.load(draft)
    draft.message = '旧保存快照'
    const oldSave = controller.save(draft, true)

    await controller.load(draft)
    const loadedDraft = { ...draft, foodTags: [...draft.foodTags] }
    pendingSave.resolve({ ...profile, message: '迟到保存结果' })
    await expect(oldSave).resolves.toEqual({
      ok: false, error: '蹭饭资料已重新加载', stale: true,
    })

    expect(controller.profile.value).toEqual(newerProfile)
    expect(draft).toEqual(loadedDraft)
    expect(controller.error.value).toBe('')
    expect(controller.saving.value).toBe(false)
  })

  it('ignores an old save rejection after a newer load succeeds', async () => {
    const pendingSave = deferred<MyFoodMapProfile>()
    const cityProfile = {
      ...profile, locationPrecision: 'CITY' as const, locationLat: null, locationLng: null,
    }
    const newerProfile = { ...cityProfile, message: '新加载基线', visible: false }
    const dependencies = controllerDependencies({
      getProfile: vi.fn()
        .mockResolvedValueOnce(cityProfile)
        .mockResolvedValueOnce(newerProfile),
      updateProfile: vi.fn(() => pendingSave.promise),
    })
    const controller = createFoodMapProfileController(dependencies)
    const draft = createFoodMapProfileDraft(null)
    await controller.load(draft)
    draft.message = '旧保存快照'
    const oldSave = controller.save(draft, true)

    await controller.load(draft)
    const loadedDraft = { ...draft, foodTags: [...draft.foodTags] }
    pendingSave.reject(new Error('old request failed'))
    await expect(oldSave).resolves.toEqual({
      ok: false, error: '蹭饭资料已重新加载', stale: true,
    })

    expect(controller.profile.value).toEqual(newerProfile)
    expect(draft).toEqual(loadedDraft)
    expect(controller.error.value).toBe('')
    expect(controller.saving.value).toBe(false)
  })

  it('does not let an invalidated save release saving ownership from a newer save', async () => {
    const oldSaveResponse = deferred<MyFoodMapProfile>()
    const newSaveResponse = deferred<MyFoodMapProfile>()
    const cityProfile = {
      ...profile, locationPrecision: 'CITY' as const, locationLat: null, locationLng: null,
    }
    const dependencies = controllerDependencies({
      getProfile: vi.fn().mockResolvedValue(cityProfile),
      updateProfile: vi.fn()
        .mockReturnValueOnce(oldSaveResponse.promise)
        .mockReturnValueOnce(newSaveResponse.promise),
    })
    const controller = createFoodMapProfileController(dependencies)
    const draft = createFoodMapProfileDraft(null)
    await controller.load(draft)
    const oldSave = controller.save(draft, true)
    await controller.load(draft)
    const newSave = controller.save(draft, true)

    oldSaveResponse.resolve(cityProfile)
    await oldSave
    expect(controller.saving.value).toBe(true)

    newSaveResponse.resolve(cityProfile)
    await newSave
    expect(controller.saving.value).toBe(false)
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
}: {
  active?: boolean
  loadedProfile?: MyFoodMapProfile
  locate?: () => Promise<never>
  confirmExit?: boolean
  updateProfile?: () => Promise<MyFoodMapProfile>
} = {}) {
  const dependencies = controllerDependencies({
    getProfile: vi.fn(async () => loadedProfile),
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
  const showModal = vi.fn((modal: { success: (result: { confirm: boolean }) => void | Promise<void> }) => {
    void modal.success({ confirm: confirmExit })
  })

  const wrapper = mount(defineComponent({
    setup() {
      const actions = useFoodMapProfilePageActions({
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

  it('does not show a stale save result after the page establishes a newer load baseline', async () => {
    const pending = deferred<MyFoodMapProfile>()
    const cityProfile = {
      ...profile,
      locationPrecision: 'CITY' as const,
      locationLat: null,
      locationLng: null,
    }
    const page = mountProfilePageActions({
      loadedProfile: cityProfile,
      updateProfile: () => pending.promise,
    })
    await flushPromises()

    await page.wrapper.get('[data-action="save"]').trigger('click')
    await page.controller.load(page.form)
    pending.resolve(cityProfile)
    await flushPromises()

    expect(page.showToast).not.toHaveBeenCalled()
  })
})
