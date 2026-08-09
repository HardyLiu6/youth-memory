import { describe, expect, it, vi } from 'vitest'
import {
  createProfilePageSaveController,
  executeProfilePageSave,
  getProfileFoodMapVisibilityState,
  normalizeFoodMapTransientFields,
  prepareProfilePageFoodMapSave,
} from './profile-page-save'
import * as profilePageSave from './profile-page-save'
import { countDirtyFields, toDirtySnapshot } from './dirty-state'
import type {
  ContactDraftInput,
} from './profile-contract'
import type {
  CityCatalogItem,
  UpdateMyProfilePayload,
  FoodMapOptions,
  MyFoodMapProfile,
  MyProfile,
  UpdateFoodMapProfilePayload,
  UserContact,
} from '@/types'
import type { FoodMapProfileDraft } from '@/modules/food-map/profile-privacy'

const profileForm = {
  nickname: '小林',
  realName: '林小满',
  className: '计科 2 班',
  major: '计算机科学与技术',
  graduationYear: 2026,
  currentCityCode: '310100',
  currentStatus: 'WORKING' as const,
  bio: '新到上海',
  directoryVisible: true,
  showRealName: false,
  showAvatar: true,
  avatarUrl: '/memory-only/avatar.jpg',
}

const expectedProfilePayload = {
  nickname: '小林',
  realName: '林小满',
  className: '计科 2 班',
  major: '计算机科学与技术',
  graduationYear: 2026,
  currentCityCode: '310100',
  currentStatus: 'WORKING',
  bio: '新到上海',
  directoryVisible: true,
  showRealName: false,
  showAvatar: true,
} satisfies UpdateMyProfilePayload

const plaintextDraft = {
  type: 'wechat',
  value: 'new-wechat-id',
  maskedValue: 'old****',
  visible: true,
  saved: true,
} satisfies ContactDraftInput

const savedContacts = [{
  type: 'WECHAT',
  maskedValue: 'new****',
  visibleToActiveUsers: true,
}] satisfies UserContact[]

const savedProfile = {
  nickname: '服务端昵称',
  realName: '林小满',
  className: '计科 2 班',
  major: '计算机科学与技术',
  graduationYear: 2026,
  currentCityCode: '310100',
  currentStatus: 'WORKING',
  bio: '服务端规范化介绍',
  avatarAssetId: null,
  directoryVisible: true,
  showRealName: false,
  showAvatar: true,
  contacts: savedContacts,
} satisfies MyProfile

const foodMapPayload: UpdateFoodMapProfilePayload = {
  cityCode: '310100',
  locationPrecision: 'CITY',
  availabilityStatus: 'OPEN_TO_MEET',
  foodTags: ['COFFEE'],
  message: '周末有空',
  visible: true,
  privacyPolicyVersion: 'v2',
}

const mapCity: CityCatalogItem = {
  cityCode: '310100', cityName: '上海', provinceName: '上海市',
  provinceAdcode: '310000', cityAdcode: '310100', longitude: 121.47, latitude: 31.23,
}
const mapOptions: FoodMapOptions = {
  availabilityStatuses: ['OPEN_TO_MEET', 'LIMITED_AVAILABILITY', 'PASSING_BY'],
  foodTags: [
    'COFFEE', 'MILK_TEA', 'HOT_POT', 'BBQ',
    'CANTEEN_MEMORY', 'CITY_WALK', 'WEEKEND_MEAL', 'OTHER',
  ],
  privacyPolicyVersion: 'policy-current',
  privacyPolicyText: '当前地图隐私说明',
}
const existingMapProfile: MyFoodMapProfile = {
  cityCode: '310100', districtCode: null, locationLat: null, locationLng: null, locationText: null,
  locationPrecision: 'CITY', availabilityStatus: 'OPEN_TO_MEET', foodTags: ['COFFEE'],
  message: '周末有空', visible: true, moderationStatus: 'NORMAL',
  privacyPolicyVersion: 'policy-current', privacyConfirmedAt: null, updatedAt: null,
}
const mapDraft: FoodMapProfileDraft = {
  cityCode: '310100', locationLat: 31.23, locationLng: 121.47,
  locationText: '上海市浦东新区', locationPrecision: 'CITY', locationConfirmed: true,
  availabilityStatus: 'OPEN_TO_MEET', foodTags: ['COFFEE'], message: '周末有空', visible: true,
}

describe('profile page food-map privacy adapter', () => {
  it('strips coordinates from CITY and submits the current backend policy version', () => {
    expect(prepareProfilePageFoodMapSave(
      mapDraft, existingMapProfile, mapOptions, [mapCity], false,
    )).toEqual({
      ok: true,
      action: 'update',
      payload: expect.objectContaining({
        locationPrecision: 'CITY',
        locationLat: undefined,
        locationLng: undefined,
        locationText: undefined,
        privacyPolicyVersion: 'policy-current',
      }),
    })
  })

  it.each(['DISTRICT', 'PRECISE'] as const)(
    'rejects %s coordinates until the user explicitly confirms this location',
    (locationPrecision) => {
      expect(prepareProfilePageFoodMapSave(
        { ...mapDraft, locationPrecision, locationConfirmed: false },
        existingMapProfile,
        mapOptions,
        [mapCity],
        true,
      )).toEqual({ ok: false, error: '请先选择并确认本次位置' })
    },
  )

  it.each(['DISTRICT', 'PRECISE'] as const)(
    'skips an unchanged server-filled %s map profile without asking for location confirmation',
    (locationPrecision) => {
      const baseline = {
        ...existingMapProfile,
        locationPrecision,
        locationLat: 31.2304,
        locationLng: 121.4737,
        locationText: '上海市浦东新区张江路',
      }
      const unchangedDraft = {
        ...mapDraft,
        locationPrecision,
        locationLat: 31.2304,
        locationLng: 121.4737,
        locationText: '上海市浦东新区张江路',
        locationConfirmed: false,
      }

      expect(prepareProfilePageFoodMapSave(
        unchangedDraft,
        baseline,
        mapOptions,
        [mapCity],
        false,
      )).toEqual({ ok: true, action: 'skip' })
    },
  )

  it.each([
    ['coordinates', { locationLat: 31.2404 }],
    ['location text', { locationText: '上海市浦东新区金科路' }],
    ['map message', { message: '地图留言已修改' }],
  ] as const)(
    'still requires confirmation when a server-filled precise profile changes its %s',
    (_field, changedFields) => {
      const baseline = {
        ...existingMapProfile,
        locationPrecision: 'PRECISE' as const,
        locationLat: 31.2304,
        locationLng: 121.4737,
        locationText: '上海市浦东新区张江路',
      }
      const changedDraft = {
        ...mapDraft,
        locationPrecision: 'PRECISE' as const,
        locationLat: 31.2304,
        locationLng: 121.4737,
        locationText: '上海市浦东新区张江路',
        locationConfirmed: false,
        ...changedFields,
      }

      expect(prepareProfilePageFoodMapSave(
        changedDraft,
        baseline,
        mapOptions,
        [mapCity],
        false,
      )).toEqual({ ok: false, error: '请先选择并确认本次位置' })
    },
  )

  it('requires consent when visibility changes from false to true', () => {
    expect(prepareProfilePageFoodMapSave(
      { ...mapDraft, visible: true },
      { ...existingMapProfile, visible: false },
      mapOptions,
      [mapCity],
      false,
    )).toEqual({ ok: false, error: '请确认蹭饭地图隐私说明' })
  })

  it('uses the dedicated hide action without requiring historical precise coordinates', () => {
    expect(prepareProfilePageFoodMapSave(
      { ...mapDraft, locationPrecision: 'PRECISE', locationConfirmed: false, visible: false },
      { ...existingMapProfile, locationPrecision: 'PRECISE', visible: true },
      mapOptions,
      [mapCity],
      false,
    )).toEqual({ ok: true, action: 'hide' })
  })

  it('keeps false-to-false edits on the complete update path', () => {
    expect(prepareProfilePageFoodMapSave(
      {
        ...mapDraft,
        cityCode: '310100',
        foodTags: ['HOT_POT'],
        message: '更新后的地图留言',
        visible: false,
      },
      { ...existingMapProfile, visible: false },
      mapOptions,
      [mapCity],
      false,
    )).toEqual({
      ok: true,
      action: 'update',
      payload: expect.objectContaining({
        cityCode: '310100',
        foodTags: ['HOT_POT'],
        message: '更新后的地图留言',
        visible: false,
      }),
    })
  })

  it.each([
    {
      name: 'keeps a persisted visible profile public while closing is pending',
      profile: { ...existingMapProfile, visible: true },
      draftVisible: false,
      expected: {
        publiclyVisible: true,
        visibleAfterSave: false,
        pending: 'CLOSE',
        label: '待关闭',
        description: '当前仍在地图公开；保存后才会关闭展示',
      },
    },
    {
      name: 'keeps a persisted hidden profile private while opening is pending',
      profile: { ...existingMapProfile, visible: false },
      draftVisible: true,
      expected: {
        publiclyVisible: false,
        visibleAfterSave: true,
        pending: 'OPEN',
        label: '待开启',
        description: '当前尚未公开；保存后才会加入地图展示',
      },
    },
    {
      name: 'keeps a new profile private while its first opening is pending',
      profile: null,
      draftVisible: true,
      expected: {
        publiclyVisible: false,
        visibleAfterSave: true,
        pending: 'OPEN',
        label: '待开启',
        description: '当前尚未公开；保存后才会加入地图展示',
      },
    },
    {
      name: 'reports a persisted visible profile with no pending change',
      profile: { ...existingMapProfile, visible: true },
      draftVisible: true,
      expected: {
        publiclyVisible: true,
        visibleAfterSave: true,
        pending: 'NONE',
        label: '地图可见',
        description: '当前已按所选位置精度公开展示',
      },
    },
    {
      name: 'reports a persisted private profile with no pending change',
      profile: { ...existingMapProfile, visible: false },
      draftVisible: false,
      expected: {
        publiclyVisible: false,
        visibleAfterSave: false,
        pending: 'NONE',
        label: '未展示',
        description: '当前未在蹭饭地图公开',
      },
    },
  ] as const)('$name', ({ profile, draftVisible, expected }) => {
    expect(getProfileFoodMapVisibilityState(profile, draftVisible)).toEqual(expected)
  })

  it.each([false, true])(
    'keeps an administrator-hidden profile private for draft visible=%s',
    (draftVisible) => {
      expect(getProfileFoodMapVisibilityState(
        { ...existingMapProfile, visible: true, moderationStatus: 'HIDDEN' },
        draftVisible,
      )).toEqual({
        publiclyVisible: false,
        visibleAfterSave: false,
        pending: 'NONE',
        label: '治理隐藏',
        description: '管理员隐藏期间不会公开展示；此开关仅保留你的个人意愿',
      })
    },
  )
})

describe('profile page selective baselines', () => {
  it('normalizes transient food-map confirmations before rebuilding a baseline', () => {
    const normalize = profilePageSave.normalizeFoodMapTransientFields
    expect(normalize).toBeTypeOf('function')
    if (typeof normalize !== 'function') return
    const current = toDirtySnapshot({
      'food.consent': true,
      'food.locationConfirmed': true,
      'food.message': '',
    })

    const normalized = normalize(current)

    expect(normalized['food.consent']).toBe('false')
    expect(normalized['food.locationConfirmed']).toBe('false')
    expect(normalized['food.message']).toBe(current['food.message'])
  })

  it('maps server null and empty map fields to explicit empty form values', () => {
    const patch = profilePageSave.buildProfileFoodMapFormPatch
    expect(patch).toBeTypeOf('function')
    if (typeof patch !== 'function') return

    const mapped = patch({
      ...existingMapProfile,
      cityCode: null,
      availabilityStatus: null,
      locationText: '',
      message: null,
      foodTags: [],
    })

    expect(mapped).toEqual({
      cityCode: null,
      locationPrecision: 'CITY',
      locationText: '',
      locationLat: '',
      locationLng: '',
      availabilityStatus: 'OPEN_TO_MEET',
      foodTags: [],
      message: '',
      visible: true,
    })
  })

  it('maps server coordinates to form strings and clears them for city-level profiles', () => {
    const patch = profilePageSave.buildProfileFoodMapFormPatch
    expect(patch).toBeTypeOf('function')
    if (typeof patch !== 'function') return

    const precise = patch({
      ...existingMapProfile,
      locationPrecision: 'PRECISE',
      locationLat: 31.2304,
      locationLng: 121.4737,
    })
    expect(precise.locationLat).toBe('31.2304')
    expect(precise.locationLng).toBe('121.4737')

    const city = patch({
      ...existingMapProfile,
      locationPrecision: 'CITY',
      locationLat: 31.2304,
      locationLng: 121.4737,
    })
    expect(city.locationLat).toBe('')
    expect(city.locationLng).toBe('')
  })

  it('returns an empty address for a null city without fabricating a default location', () => {
    const buildAddress = profilePageSave.buildProfileFoodMapAddressPatch
    expect(buildAddress).toBeTypeOf('function')
    if (typeof buildAddress !== 'function') return

    const empty = buildAddress(null, () => ({
      province: '上海市', provinceCode: '310000', city: '上海', cityCode: '310100',
      cityAdcode: '310100', district: '浦东新区', districtCode: '310115',
    }))

    expect(empty).toEqual({
      province: '', provinceCode: '', city: '', cityCode: '',
      cityAdcode: '', district: '', districtCode: '',
    })

    const mapped = buildAddress('310100', cityCode => ({
      province: '上海市', provinceCode: '310000', city: '上海', cityCode,
      cityAdcode: '310100', district: '浦东新区', districtCode: '310115',
    }))
    expect(mapped.cityCode).toBe('310100')
    expect(mapped.province).toBe('上海市')
  })

  it('ignores transient map confirmations when deciding whether a hide is mixed with other edits', () => {
    const merge = profilePageSave.mergeDirtyBaselineAfterFoodMapHide
    expect(merge).toBeTypeOf('function')
    if (typeof merge !== 'function') return

    const baseline = normalizeFoodMapTransientFields(toDirtySnapshot({
      'food.visible': true,
      'food.consent': false,
      'food.locationConfirmed': false,
      'food.message': '旧留言',
    }))
    const current = normalizeFoodMapTransientFields(toDirtySnapshot({
      'food.visible': false,
      'food.consent': true,
      'food.locationConfirmed': true,
      'food.message': '旧留言',
    }))

    const merged = merge(baseline, current)

    expect(countDirtyFields(current, merged)).toBe(0)
  })

  it('commits profile, contacts and visibility while preserving other map edits after hide', () => {
    const merge = profilePageSave.mergeDirtyBaselineAfterFoodMapHide
    expect(merge).toBeTypeOf('function')
    if (typeof merge !== 'function') return
    const baseline = toDirtySnapshot({
      'form.nickname': '旧昵称',
      contacts: [{ maskedValue: 'old****' }],
      'food.message': '旧留言',
      'food.tags': ['COFFEE'],
      'food.visible': true,
    })
    const current = toDirtySnapshot({
      'form.nickname': '新昵称',
      contacts: [{ maskedValue: 'new****' }],
      'food.message': '新留言',
      'food.tags': ['HOT_POT'],
      'food.visible': false,
    })

    const merged = merge(baseline, current)

    expect(merged['form.nickname']).toBe(current['form.nickname'])
    expect(merged.contacts).toBe(current.contacts)
    expect(merged['food.visible']).toBe(current['food.visible'])
    expect(merged['food.message']).toBe(baseline['food.message'])
    expect(merged['food.tags']).toBe(baseline['food.tags'])
    expect(countDirtyFields(current, merged)).toBe(2)
  })

  it('commits a retried server map fill without clearing profile or contact edits', () => {
    const merge = profilePageSave.mergeDirtyBaselineAfterFoodMapReload
    expect(merge).toBeTypeOf('function')
    if (typeof merge !== 'function') return
    const baseline = toDirtySnapshot({
      'form.nickname': '旧昵称',
      contacts: [{ value: '' }],
      'food.message': '加载前默认留言',
      'food.tags': ['COFFEE'],
      'food.visible': true,
    })
    const current = toDirtySnapshot({
      'form.nickname': '用户编辑后的昵称',
      contacts: [{ value: '用户编辑后的联系方式' }],
      'food.message': '服务端地图留言',
      'food.tags': ['HOT_POT'],
      'food.visible': false,
    })

    const merged = merge(baseline, current)

    expect(merged['form.nickname']).toBe(baseline['form.nickname'])
    expect(merged.contacts).toBe(baseline.contacts)
    expect(merged['food.message']).toBe(current['food.message'])
    expect(merged['food.tags']).toBe(current['food.tags'])
    expect(merged['food.visible']).toBe(current['food.visible'])
    expect(countDirtyFields(current, merged)).toBe(2)
  })
})

describe('profile page food-map dependency controller', () => {
  it('gates saving through failure and retry without overwriting profile or contact edits', async () => {
    const createController = profilePageSave.createProfileFoodMapDependenciesController
    expect(createController).toBeTypeOf('function')
    if (typeof createController !== 'function') return

    let shouldFail = true
    let loadedOptions: FoodMapOptions | null = null
    let loadedCities: CityCatalogItem[] = []
    let loadedMapProfile: MyFoodMapProfile | null = null
    let dependencyError = ''
    let profileEdit = '用户编辑后的昵称'
    let contactEdit = '用户编辑后的联系方式'
    let appliedMapMessage = ''
    let mapBaselineCommits = 0
    const loadOptions = vi.fn(async () => {
      loadedOptions = shouldFail ? null : mapOptions
      dependencyError = shouldFail ? '暂时无法加载地图选项，请稍后重试' : ''
    })
    const loadCities = vi.fn(async () => {
      loadedCities = shouldFail ? [] : [mapCity]
    })
    const loadMapProfile = vi.fn(async () => {
      loadedMapProfile = shouldFail ? null : existingMapProfile
    })
    const controller = createController({
      loadOptions,
      loadCities,
      loadProfile: loadMapProfile,
      getOptions: () => loadedOptions,
      getCities: () => loadedCities,
      getProfile: () => loadedMapProfile,
      getError: () => dependencyError,
      applyProfile: profile => { appliedMapMessage = profile.message || '' },
      commitFoodMapBaseline: () => { mapBaselineCommits += 1 },
    })

    const failedLoad = controller.load()
    expect(controller.loading.value).toBe(true)
    expect(controller.canSave.value).toBe(false)
    await expect(failedLoad).resolves.toBe(false)
    expect(controller.ready.value).toBe(false)
    expect(controller.canSave.value).toBe(false)
    expect(controller.error.value).toBe('暂时无法加载地图选项，请稍后重试')

    profileEdit = '重试前继续编辑的昵称'
    contactEdit = '重试前继续编辑的联系方式'
    shouldFail = false
    await expect(controller.retry()).resolves.toBe(true)

    expect(loadOptions).toHaveBeenCalledTimes(2)
    expect(loadCities).toHaveBeenCalledTimes(2)
    expect(loadMapProfile).toHaveBeenCalledTimes(2)
    expect(controller.loading.value).toBe(false)
    expect(controller.ready.value).toBe(true)
    expect(controller.canSave.value).toBe(true)
    expect(controller.error.value).toBe('')
    expect(appliedMapMessage).toBe('周末有空')
    expect(mapBaselineCommits).toBe(1)
    expect(profileEdit).toBe('重试前继续编辑的昵称')
    expect(contactEdit).toBe('重试前继续编辑的联系方式')
  })
})

function createHarness(options: {
  contactsChanged?: boolean
  profileSaved?: boolean
  profilePersisted?: boolean
  persistedProfile?: MyProfile
  profileSavePromise?: Promise<
    | { ok: true; profile: MyProfile }
    | { ok: false; profilePersisted: boolean; profile?: MyProfile }
  >
  foodMapSaved?: boolean
  hideFoodMap?: boolean
  /** 模拟页面未注入 hideFoodMapProfile 依赖，用于覆盖实现里的 `?? false` 兜底分支。 */
  omitHideFoodMapProfile?: boolean
  skipFoodMap?: boolean
  hideHasOtherFoodMapEdits?: boolean
} = {}) {
  const initialContact = options.contactsChanged === false
    ? { ...plaintextDraft, value: '' }
    : { ...plaintextDraft }
  const pageContacts: ContactDraftInput[] = [initialContact]
  let baselineVersion = 0
  let partialBaselineVersion = 0
  let successCount = 0
  let failureCount = 0
  const successStates: boolean[] = []
  const partialSuccessMessages: string[] = []
  let submissionCurrent = true
  let liveNickname: string | null = profileForm.nickname
  const submittedFoodMapPayload = { ...foodMapPayload, foodTags: [...foodMapPayload.foodTags] }
  const saveProfileAndContacts = vi.fn((
    _profile: UpdateMyProfilePayload,
    _contacts?: ContactDraftInput[],
  ) => options.profileSavePromise ?? Promise.resolve(
    options.profileSaved === false
      ? {
        ok: false as const,
        profilePersisted: options.profilePersisted ?? false,
        profile: options.persistedProfile,
      }
      : { ok: true as const, profile: savedProfile },
  ))
  const saveFoodMapProfile = vi.fn(async (_payload: UpdateFoodMapProfilePayload) => (
    options.foodMapSaved ?? true
  ))
  const hideFoodMapProfile = vi.fn(async () => options.foodMapSaved ?? true)
  const replaceContactsWithSavedMasks = vi.fn((contacts: UserContact[]) => {
    pageContacts.splice(0, pageContacts.length, ...contacts.map((contact) => ({
      type: 'wechat' as const,
      value: '',
      maskedValue: contact.maskedValue,
      visible: contact.visibleToActiveUsers,
      saved: true,
    })))
  })
  const syncProfileFields = vi.fn((profile: MyProfile) => {
    liveNickname = profile.nickname
  })

  return {
    pageContacts,
    get baselineVersion() {
      return baselineVersion
    },
    get successCount() {
      return successCount
    },
    get partialBaselineVersion() {
      return partialBaselineVersion
    },
    get failureCount() {
      return failureCount
    },
    get liveNickname() {
      return liveNickname
    },
    successStates,
    partialSuccessMessages,
    saveProfileAndContacts,
    saveFoodMapProfile,
    hideFoodMapProfile,
    replaceContactsWithSavedMasks,
    syncProfileFields,
    foodMapPayload: submittedFoodMapPayload,
    markSubmissionStale() {
      submissionCurrent = false
    },
    replaceLivePlaintext(value: string) {
      pageContacts[0]!.value = value
    },
    replaceLiveNickname(value: string) {
      liveNickname = value
    },
    run: () => executeProfilePageSave({
      profileForm,
      contactDrafts: pageContacts.map((contact) => ({ ...contact })),
      contactsChanged: options.contactsChanged ?? true,
      saveProfileAndContacts,
      foodMapPayload: options.hideFoodMap || options.skipFoodMap ? undefined : submittedFoodMapPayload,
      hideFoodMap: options.hideFoodMap,
      hideHasOtherFoodMapEdits: options.hideHasOtherFoodMapEdits,
      saveFoodMapProfile,
      hideFoodMapProfile: options.omitHideFoodMapProfile ? undefined : hideFoodMapProfile,
      isSubmissionCurrent: () => submissionCurrent,
      syncProfileFields,
      replaceContactsWithSavedMasks,
      resetBaseline: () => {
        baselineVersion += 1
      },
      resetBaselineAfterHide: () => {
        partialBaselineVersion += 1
      },
      showSuccess: (hasNewChanges: boolean) => {
        successStates.push(hasNewChanges)
        successCount += 1
      },
      showPartialSuccess: (message: string) => {
        partialSuccessMessages.push(message)
      },
      showFailure: () => {
        failureCount += 1
      },
    }),
  }
}

it('个人资料无地图资料时仍可保存个人资料和联系方式', async () => {
  const harness = createHarness({ skipFoodMap: true })

  expect(await harness.run()).toBe(true)
  expect(harness.saveProfileAndContacts).toHaveBeenCalledTimes(1)
  expect(harness.saveFoodMapProfile).not.toHaveBeenCalled()
  expect(harness.successCount).toBe(1)
  expect(harness.failureCount).toBe(0)
})

describe('executeProfilePageSave', () => {
  it('keeps server-filled district and precise locations while two non-map saves both skip map PUT', async () => {
    for (const locationPrecision of ['DISTRICT', 'PRECISE'] as const) {
      const baseline = {
        ...existingMapProfile,
        locationPrecision,
        locationLat: 31.2304,
        locationLng: 121.4737,
        locationText: '上海市浦东新区张江路',
      }
      const serverPatch = profilePageSave.buildProfileFoodMapFormPatch(baseline)
      const liveMapForm = {
        ...serverPatch,
        locationConfirmed: false,
      }
      const nonMapProfile = {
        ...profileForm,
        nickname: `${locationPrecision} 第一次修改`,
      }
      const saveProfileAndContacts = vi.fn(async () => ({
        ok: true as const,
        profile: savedProfile,
      }))
      const saveFoodMapProfile = vi.fn(async () => true)

      const saveNonMapOnly = async () => {
        const preparation = prepareProfilePageFoodMapSave({
          cityCode: liveMapForm.cityCode ?? '',
          locationPrecision: liveMapForm.locationPrecision,
          locationLat: liveMapForm.locationLat ? Number(liveMapForm.locationLat) : undefined,
          locationLng: liveMapForm.locationLng ? Number(liveMapForm.locationLng) : undefined,
          locationText: liveMapForm.locationText,
          locationConfirmed: liveMapForm.locationConfirmed,
          availabilityStatus: liveMapForm.availabilityStatus,
          foodTags: [...liveMapForm.foodTags],
          message: liveMapForm.message,
          visible: liveMapForm.visible,
        }, baseline, mapOptions, [mapCity], false)
        expect(preparation).toEqual({ ok: true, action: 'skip' })
        if (!preparation.ok) throw new Error(preparation.error)

        return executeProfilePageSave({
          profileForm: nonMapProfile,
          contactDrafts: [],
          contactsChanged: false,
          saveProfileAndContacts,
          foodMapPayload: preparation.action === 'update' ? preparation.payload : undefined,
          saveFoodMapProfile,
          isSubmissionCurrent: () => true,
          syncProfileFields: vi.fn(),
          replaceContactsWithSavedMasks: vi.fn(),
          resetBaseline: () => {
            liveMapForm.locationConfirmed = false
          },
          showSuccess: vi.fn(),
          showFailure: vi.fn(),
        })
      }

      await expect(saveNonMapOnly()).resolves.toBe(true)
      expect(liveMapForm).toMatchObject({
        locationText: '上海市浦东新区张江路',
        locationLat: '31.2304',
        locationLng: '121.4737',
      })

      nonMapProfile.nickname = `${locationPrecision} 第二次修改`
      await expect(saveNonMapOnly()).resolves.toBe(true)

      expect(saveProfileAndContacts).toHaveBeenCalledTimes(2)
      expect(saveFoodMapProfile).not.toHaveBeenCalled()
      expect(liveMapForm).toMatchObject({
        locationText: '上海市浦东新区张江路',
        locationLat: '31.2304',
        locationLng: '121.4737',
      })
    }
  })

  it('constructs and sends the exact complete eleven-field profile payload', async () => {
    const harness = createHarness()

    await harness.run()

    expect(harness.saveProfileAndContacts).toHaveBeenCalledWith(
      expectedProfilePayload,
      [plaintextDraft],
    )
    expect(Object.keys(harness.saveProfileAndContacts.mock.calls[0][0])).toHaveLength(11)
    expect(harness.saveFoodMapProfile).toHaveBeenCalledWith(foodMapPayload)
  })

  it('passes undefined contacts and does not replace them when the contact baseline is unchanged', async () => {
    const harness = createHarness({ contactsChanged: false })

    const result = await harness.run()

    expect(result).toBe(true)
    expect(harness.saveProfileAndContacts).toHaveBeenCalledWith(expectedProfilePayload, undefined)
    expect(harness.replaceContactsWithSavedMasks).not.toHaveBeenCalled()
    expect(harness.pageContacts).toEqual([{ ...plaintextDraft, value: '' }])
    expect(harness.baselineVersion).toBe(1)
  })

  it('preserves plaintext drafts and baseline after the profile/contact stage reports failure', async () => {
    const harness = createHarness({ profileSaved: false })

    const result = await harness.run()

    expect(result).toBe(false)
    expect(harness.pageContacts).toEqual([plaintextDraft])
    expect(harness.replaceContactsWithSavedMasks).not.toHaveBeenCalled()
    expect(harness.saveFoodMapProfile).not.toHaveBeenCalled()
    expect(harness.baselineVersion).toBe(0)
    expect(harness.successCount).toBe(0)
    expect(harness.failureCount).toBe(1)
  })

  it('syncs persisted server profile fields after contact failure without touching plaintext drafts or baseline', async () => {
    const reloaded = { ...savedProfile, nickname: '重载后的昵称', contacts: [] }
    const harness = createHarness({
      profileSaved: false,
      profilePersisted: true,
      persistedProfile: reloaded,
    })

    const result = await harness.run()

    expect(result).toBe(false)
    expect(harness.syncProfileFields).toHaveBeenCalledWith(reloaded)
    expect(harness.pageContacts).toEqual([plaintextDraft])
    expect(harness.replaceContactsWithSavedMasks).not.toHaveBeenCalled()
    expect(harness.baselineVersion).toBe(0)
    expect(harness.saveFoodMapProfile).not.toHaveBeenCalled()
  })

  it('preserves plaintext drafts and baseline when food-map saving fails after profile/contact succeeds', async () => {
    const harness = createHarness({ foodMapSaved: false })

    const result = await harness.run()

    expect(result).toBe(false)
    expect(harness.pageContacts).toEqual([plaintextDraft])
    expect(harness.replaceContactsWithSavedMasks).not.toHaveBeenCalled()
    expect(harness.baselineVersion).toBe(0)
    expect(harness.successCount).toBe(0)
    expect(harness.failureCount).toBe(1)
  })

  it('uses the dedicated hide operation without submitting a full location payload', async () => {
    const harness = createHarness({ hideFoodMap: true })

    await expect(harness.run()).resolves.toBe(true)
    expect(harness.hideFoodMapProfile).toHaveBeenCalledOnce()
    expect(harness.saveFoodMapProfile).not.toHaveBeenCalled()
    expect(harness.baselineVersion).toBe(1)
    expect(harness.partialSuccessMessages).toEqual([])
  })

  it.each([
    ['DISTRICT', 31.245, 121.49, '上海市浦东新区'],
    ['PRECISE', 31.251, 121.501, '上海 浦东新区 张江人工确认点'],
  ] as const)(
    'uses only the visibility PATCH when hiding an old server location after confirming a new %s candidate',
    async (locationPrecision, locationLat, locationLng, locationText) => {
      const persisted = {
        ...existingMapProfile,
        visible: true,
        locationPrecision: 'PRECISE' as const,
        locationLat: 31.2304,
        locationLng: 121.4737,
        locationText: '上海 浦东新区 旧服务端标记点',
      }
      const candidate: FoodMapProfileDraft = {
        ...mapDraft,
        visible: false,
        locationPrecision,
        locationLat,
        locationLng,
        locationText,
        locationConfirmed: true,
      }
      const preparation = prepareProfilePageFoodMapSave(
        candidate,
        persisted,
        mapOptions,
        [mapCity],
        true,
      )
      expect(preparation).toEqual({ ok: true, action: 'hide' })
      if (!preparation.ok) throw new Error(preparation.error)

      const oldServerBaseline = normalizeFoodMapTransientFields(toDirtySnapshot({
        'food.locationPrecision': persisted.locationPrecision,
        'food.locationLat': persisted.locationLat,
        'food.locationLng': persisted.locationLng,
        'food.locationText': persisted.locationText,
        'food.locationConfirmed': false,
        'food.consent': false,
        'food.visible': true,
      }))
      const submittedCandidate = normalizeFoodMapTransientFields(toDirtySnapshot({
        'food.locationPrecision': candidate.locationPrecision,
        'food.locationLat': candidate.locationLat,
        'food.locationLng': candidate.locationLng,
        'food.locationText': candidate.locationText,
        'food.locationConfirmed': candidate.locationConfirmed,
        'food.consent': true,
        'food.visible': candidate.visible,
      }))
      const baselineAfterVisibilityPatch = profilePageSave.mergeDirtyBaselineAfterFoodMapHide(
        oldServerBaseline,
        submittedCandidate,
      )
      const hideHasOtherFoodMapEdits = countDirtyFields(
        submittedCandidate,
        baselineAfterVisibilityPatch,
      ) > 0
      expect(hideHasOtherFoodMapEdits).toBe(true)

      const saveFoodMapProfile = vi.fn(async () => true)
      const hideFoodMapProfile = vi.fn(async () => true)
      const resetBaseline = vi.fn()
      const resetBaselineAfterHide = vi.fn()
      const showPartialSuccess = vi.fn()

      await expect(executeProfilePageSave({
        profileForm,
        contactDrafts: [],
        contactsChanged: false,
        saveProfileAndContacts: vi.fn(async () => ({
          ok: true as const,
          profile: savedProfile,
        })),
        foodMapPayload: preparation.action === 'update' ? preparation.payload : undefined,
        hideFoodMap: preparation.action === 'hide',
        hideHasOtherFoodMapEdits,
        saveFoodMapProfile,
        hideFoodMapProfile,
        isSubmissionCurrent: () => true,
        syncProfileFields: vi.fn(),
        replaceContactsWithSavedMasks: vi.fn(),
        resetBaseline,
        resetBaselineAfterHide,
        showSuccess: vi.fn(),
        showPartialSuccess,
        showFailure: vi.fn(),
      })).resolves.toBe(true)

      expect(hideFoodMapProfile).toHaveBeenCalledOnce()
      expect(saveFoodMapProfile).not.toHaveBeenCalled()
      expect(resetBaseline).not.toHaveBeenCalled()
      expect(resetBaselineAfterHide).toHaveBeenCalledOnce()
      expect(showPartialSuccess).toHaveBeenCalledWith('展示已关闭，其他地图修改尚未保存')

      expect(baselineAfterVisibilityPatch['food.visible']).toBe(submittedCandidate['food.visible'])
      expect(baselineAfterVisibilityPatch['food.locationLat']).toBe(oldServerBaseline['food.locationLat'])
      expect(baselineAfterVisibilityPatch['food.locationLng']).toBe(oldServerBaseline['food.locationLng'])
      expect(baselineAfterVisibilityPatch['food.locationText']).toBe(oldServerBaseline['food.locationText'])
      expect(submittedCandidate['food.locationLat']).not.toBe(baselineAfterVisibilityPatch['food.locationLat'])
      expect(submittedCandidate['food.locationLng']).not.toBe(baselineAfterVisibilityPatch['food.locationLng'])
      expect(submittedCandidate['food.locationText']).not.toBe(baselineAfterVisibilityPatch['food.locationText'])
      expect(countDirtyFields(submittedCandidate, baselineAfterVisibilityPatch))
        .toBeGreaterThanOrEqual(3)
    },
  )

  it('commits profile and contacts while preserving other map edits after a mixed hide', async () => {
    const harness = createHarness({ hideFoodMap: true, hideHasOtherFoodMapEdits: true })

    await expect(harness.run()).resolves.toBe(true)
    expect(harness.hideFoodMapProfile).toHaveBeenCalledOnce()
    expect(harness.saveFoodMapProfile).not.toHaveBeenCalled()
    expect(harness.replaceContactsWithSavedMasks).toHaveBeenCalledWith(savedContacts)
    expect(harness.baselineVersion).toBe(0)
    expect(harness.partialBaselineVersion).toBe(1)
    expect(harness.successCount).toBe(0)
    expect(harness.partialSuccessMessages).toEqual([
      '展示已关闭，其他地图修改尚未保存',
    ])
  })

  it.each([false, true])(
    '隐藏 PATCH 失败时报告失败并保留未保存候选与 dirty 基线（hideHasOtherFoodMapEdits=%s）',
    async (hideHasOtherFoodMapEdits) => {
      const harness = createHarness({
        hideFoodMap: true,
        hideHasOtherFoodMapEdits,
        foodMapSaved: false,
      })

      await expect(harness.run()).resolves.toBe(false)
      expect(harness.hideFoodMapProfile).toHaveBeenCalledOnce()
      expect(harness.saveFoodMapProfile).not.toHaveBeenCalled()
      expect(harness.failureCount).toBe(1)
      expect(harness.successCount).toBe(0)
      // 隐藏失败后不得推进任何基线，也不得发出部分成功提示
      expect(harness.baselineVersion).toBe(0)
      expect(harness.partialBaselineVersion).toBe(0)
      expect(harness.partialSuccessMessages).toEqual([])
      // 未保存的明文联系方式候选必须原样保留，等待用户重试
      expect(harness.replaceContactsWithSavedMasks).not.toHaveBeenCalled()
      expect(harness.pageContacts).toEqual([plaintextDraft])
    },
  )

  it('未注入 hideFoodMapProfile 依赖时隐藏保存按失败处理而不是静默成功', async () => {
    const harness = createHarness({ hideFoodMap: true, omitHideFoodMapProfile: true })

    // 覆盖实现中 `await options.hideFoodMapProfile?.() ?? false` 的兜底分支：
    // 依赖缺失等同于隐藏未执行，必须走失败路径并保持全部本地状态不动
    await expect(harness.run()).resolves.toBe(false)
    expect(harness.hideFoodMapProfile).not.toHaveBeenCalled()
    expect(harness.saveFoodMapProfile).not.toHaveBeenCalled()
    expect(harness.failureCount).toBe(1)
    expect(harness.successCount).toBe(0)
    expect(harness.baselineVersion).toBe(0)
    expect(harness.partialBaselineVersion).toBe(0)
    expect(harness.partialSuccessMessages).toEqual([])
    expect(harness.replaceContactsWithSavedMasks).not.toHaveBeenCalled()
    expect(harness.pageContacts).toEqual([plaintextDraft])
  })

  it('commits masked contacts, clears plaintext, updates the baseline and reports success only after all stages succeed', async () => {
    const harness = createHarness()

    const result = await harness.run()

    expect(result).toBe(true)
    expect(harness.pageContacts).toEqual([{
      type: 'wechat',
      value: '',
      maskedValue: 'new****',
      visible: true,
      saved: true,
    }])
    expect(harness.replaceContactsWithSavedMasks).toHaveBeenCalledWith(savedContacts)
    expect(harness.baselineVersion).toBe(1)
    expect(harness.successCount).toBe(1)
    expect(harness.successStates).toEqual([false])
    expect(harness.failureCount).toBe(0)
  })

  it('preserves edits made while saving and reports that newer changes remain unsaved', async () => {
    const profileSave = deferred<{ ok: true; profile: MyProfile }>()
    const harness = createHarness({ profileSavePromise: profileSave.promise })

    const pending = harness.run()
    harness.replaceLivePlaintext('typed-while-saving')
    harness.replaceLiveNickname('保存期间的新昵称')
    harness.markSubmissionStale()
    profileSave.resolve({ ok: true, profile: savedProfile })

    await expect(pending).resolves.toBe(true)
    expect(harness.pageContacts[0]?.value).toBe('typed-while-saving')
    expect(harness.liveNickname).toBe('保存期间的新昵称')
    expect(harness.replaceContactsWithSavedMasks).not.toHaveBeenCalled()
    expect(harness.baselineVersion).toBe(0)
    expect(harness.successCount).toBe(1)
    expect(harness.successStates).toEqual([true])
  })

  it('does not sync a reloaded persisted profile over edits made while contacts are saving', async () => {
    const profileSave = deferred<{
      ok: false
      profilePersisted: true
      profile: MyProfile
    }>()
    const harness = createHarness({ profileSavePromise: profileSave.promise })

    const pending = harness.run()
    harness.replaceLiveNickname('保存期间的新昵称')
    harness.markSubmissionStale()
    profileSave.resolve({
      ok: false,
      profilePersisted: true,
      profile: { ...savedProfile, nickname: '服务端重载昵称' },
    })

    await expect(pending).resolves.toBe(false)
    expect(harness.syncProfileFields).not.toHaveBeenCalled()
    expect(harness.liveNickname).toBe('保存期间的新昵称')
    expect(harness.saveFoodMapProfile).not.toHaveBeenCalled()
    expect(harness.baselineVersion).toBe(0)
  })

  it('sends the food-map snapshot captured before the profile request settles', async () => {
    const profileSave = deferred<{ ok: true; profile: MyProfile }>()
    const harness = createHarness({ profileSavePromise: profileSave.promise })
    const expectedPayload = {
      ...harness.foodMapPayload,
      foodTags: [...harness.foodMapPayload.foodTags],
    }

    const pending = harness.run()
    harness.foodMapPayload.message = '保存期间的新留言'
    harness.foodMapPayload.foodTags.push('HOT_POT')
    profileSave.resolve({ ok: true, profile: savedProfile })

    await pending
    expect(harness.saveFoodMapProfile).toHaveBeenCalledWith(expectedPayload)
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

describe('createProfilePageSaveController', () => {
  it('reuses one in-flight promise and unlocks after completion for retry', async () => {
    const first = deferred<boolean>()
    const execute = vi.fn()
      .mockReturnValueOnce(first.promise)
      .mockResolvedValueOnce(true)
    const controller = createProfilePageSaveController(execute)

    const firstCall = controller.save()
    const duplicateCall = controller.save()

    expect(firstCall).toBe(duplicateCall)
    expect(controller.saving.value).toBe(true)
    expect(execute).toHaveBeenCalledOnce()

    first.resolve(false)
    await expect(firstCall).resolves.toBe(false)
    expect(controller.saving.value).toBe(false)

    await expect(controller.save()).resolves.toBe(true)
    expect(execute).toHaveBeenCalledTimes(2)
  })

  it('unlocks after rejection so a failed flow can be retried', async () => {
    const first = deferred<boolean>()
    const execute = vi.fn()
      .mockReturnValueOnce(first.promise)
      .mockResolvedValueOnce(true)
    const controller = createProfilePageSaveController(execute)

    const firstCall = controller.save()
    first.reject(new Error('network'))

    await expect(firstCall).rejects.toThrow('network')
    expect(controller.saving.value).toBe(false)
    await expect(controller.save()).resolves.toBe(true)
    expect(execute).toHaveBeenCalledTimes(2)
  })
})
