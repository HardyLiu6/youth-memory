import { describe, expect, it, vi } from 'vitest'
import {
  createProfilePageLoadController,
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
  CardStyle,
  CityCatalogItem,
  DistrictCatalogItem,
  UpdateMyProfilePayload,
  FoodMapOptions,
  MyFoodMapProfile,
  MyProfile,
  UpdateFoodMapProfilePayload,
  UpdateCardStylePayload,
  UserContact,
} from '@/types'
import type { FoodMapProfileDraft } from '@/modules/food-map/profile-privacy'
import type { SaveProfileAndContactsResult } from './use-profile'
import {
  createLocalCardStyleStorage,
  type LocalCardStyle,
} from './local-card-style'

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

const serverCardStyle = {
  background: 'GRAIN', backgroundAssetId: null, accent: 'DEFAULT', avatarShape: 'CIRCLE',
  showAvatar: true, showRealNameBadge: true, showBio: true, showCity: true,
  showGraduationYear: true, showClassName: true, showCurrentStatus: true,
} as const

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
  cardStyle: serverCardStyle,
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

const cardStylePayload: UpdateCardStylePayload = {
  background: 'BLUEPRINT',
  accent: 'BLUE',
  avatarShape: 'SQUIRCLE',
  showAvatar: true,
  showRealNameBadge: false,
  showBio: true,
  showCity: true,
  showGraduationYear: true,
  showClassName: true,
  showCurrentStatus: false,
}

const mapCity: CityCatalogItem = {
  cityCode: '310100', cityName: '上海', provinceName: '上海市',
  provinceAdcode: '310000', cityAdcode: '310100', longitude: 121.47, latitude: 31.23,
}
const mapDistrict: DistrictCatalogItem = {
  cityCode: '310100', cityName: '上海', districtCode: '310115', districtName: '浦东新区',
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

const localCardStyle: LocalCardStyle = {
  accent: 'film',
  avatarShape: 'squircle',
  background: 'campus',
  show: {
    avatar: true,
    badge: false,
    bio: true,
    city: true,
    year: false,
    className: true,
    status: true,
  },
}

describe('profile page load lifecycle', () => {
  it('hydrates the editor from the server card style instead of restoring a device-local preference', async () => {
    const applyCardStyle = vi.fn()
    const restoreCardStyle = vi.fn()
    const controller = createProfilePageLoadController({
      loadFoodMapDependencies: vi.fn(async () => true),
      loadProfile: vi.fn(async () => undefined),
      getProfile: () => savedProfile,
      applyProfile: vi.fn(),
      replaceContacts: vi.fn(),
      applyCardStyle,
      restoreCardStyle,
      resetDirtyBaseline: vi.fn(),
    } as unknown as Parameters<typeof createProfilePageLoadController>[0])

    await expect(controller.load()).resolves.toBe(true)

    expect(applyCardStyle).toHaveBeenCalledExactlyOnceWith(savedProfile.cardStyle as CardStyle)
    expect(restoreCardStyle).not.toHaveBeenCalled()
  })

  it('does not apply profile, contacts, card style or baseline after disposal', async () => {
    const pendingProfile = deferred<void>()
    const applyProfile = vi.fn()
    const replaceContacts = vi.fn()
    const restoreCardStyle = vi.fn()
    const resetDirtyBaseline = vi.fn()
    const controller = createProfilePageLoadController({
      loadFoodMapDependencies: vi.fn(async () => true),
      loadProfile: vi.fn(() => pendingProfile.promise),
      getProfile: () => savedProfile,
      applyProfile,
      replaceContacts,
      restoreCardStyle,
      resetDirtyBaseline,
    })

    const loading = controller.load()
    controller.dispose()
    pendingProfile.resolve()

    await expect(loading).resolves.toBe(false)
    expect(applyProfile).not.toHaveBeenCalled()
    expect(replaceContacts).not.toHaveBeenCalled()
    expect(restoreCardStyle).not.toHaveBeenCalled()
    expect(resetDirtyBaseline).not.toHaveBeenCalled()
  })

  it.each([
    ['null profile', async () => undefined, () => null],
    ['loader rejection', async () => { throw new Error('network') }, () => savedProfile],
    ['profile callback rejection', async () => undefined, () => { throw new Error('callback') }],
  ])('keeps baseline and contacts untouched after %s', async (_name, loadProfile, getProfile) => {
    const replaceContacts = vi.fn()
    const restoreCardStyle = vi.fn()
    const resetDirtyBaseline = vi.fn()
    const controller = createProfilePageLoadController({
      loadFoodMapDependencies: vi.fn(async () => true),
      loadProfile,
      getProfile,
      applyProfile: vi.fn(),
      replaceContacts,
      restoreCardStyle,
      resetDirtyBaseline,
    })

    await expect(controller.load()).resolves.toBe(false)
    expect(controller.profileReady.value).toBe(false)
    expect(controller.canSave.value).toBe(false)
    expect(controller.error.value).toBe('个人资料加载失败，请重试')
    expect(replaceContacts).not.toHaveBeenCalled()
    expect(restoreCardStyle).not.toHaveBeenCalled()
    expect(resetDirtyBaseline).not.toHaveBeenCalled()
  })

  it('recovers from a failed profile load and only then permits saving', async () => {
    let profile: MyProfile | null = null
    const controller = createProfilePageLoadController({
      loadFoodMapDependencies: vi.fn(async () => true),
      loadProfile: vi.fn(async () => undefined),
      getProfile: () => profile,
      applyProfile: vi.fn(),
      replaceContacts: vi.fn(),
      restoreCardStyle: vi.fn(),
      resetDirtyBaseline: vi.fn(),
    })

    await expect(controller.load()).resolves.toBe(false)
    profile = savedProfile
    await expect(controller.retry()).resolves.toBe(true)
    expect(controller.profileReady.value).toBe(true)
    expect(controller.canSave.value).toBe(true)
    expect(controller.error.value).toBe('')
  })

  it('retries only the failed profile domain without reloading or overwriting map edits', async () => {
    let profile: MyProfile | null = null
    let mapDraft = '服务端地图草稿'
    let mapBaseline = '服务端地图基线'
    const loadFoodMapDependencies = vi.fn(async () => {
      mapDraft = '地图依赖回填'
      mapBaseline = '地图依赖基线'
      return true
    })
    const resetDirtyBaseline = vi.fn(() => {
      mapBaseline = mapDraft
    })
    const resetProfileDirtyBaseline = vi.fn()
    const controller = createProfilePageLoadController({
      loadFoodMapDependencies,
      loadProfile: vi.fn(async () => undefined),
      getProfile: () => profile,
      applyProfile: vi.fn(),
      replaceContacts: vi.fn(),
      restoreCardStyle: vi.fn(),
      resetDirtyBaseline,
      resetProfileDirtyBaseline,
    })

    await expect(controller.load()).resolves.toBe(false)
    expect(loadFoodMapDependencies).toHaveBeenCalledOnce()
    mapDraft = '用户未保存的地图修改'
    mapBaseline = '初次加载后的地图基线'
    profile = savedProfile

    await expect(controller.retry()).resolves.toBe(true)

    expect(loadFoodMapDependencies).toHaveBeenCalledOnce()
    expect(mapDraft).toBe('用户未保存的地图修改')
    expect(mapBaseline).toBe('初次加载后的地图基线')
    expect(resetDirtyBaseline).not.toHaveBeenCalled()
    expect(resetProfileDirtyBaseline).toHaveBeenCalledOnce()
    expect(controller.profileReady.value).toBe(true)
    expect(controller.mapReady.value).toBe(true)
  })

  it('keeps a successful profile load distinct from a failed map dependency load', async () => {
    const controller = createProfilePageLoadController({
      loadFoodMapDependencies: vi.fn(async () => false),
      loadProfile: vi.fn(async () => undefined),
      getProfile: () => savedProfile,
      applyProfile: vi.fn(),
      replaceContacts: vi.fn(),
      restoreCardStyle: vi.fn(),
      resetDirtyBaseline: vi.fn(),
    })

    await expect(controller.load()).resolves.toBe(false)
    expect(controller.profileReady.value).toBe(true)
    expect(controller.mapReady.value).toBe(false)
    expect(controller.error.value).toBe('')
    expect(controller.canSave.value).toBe(true)
  })

  it('lets a newer load win and drops the older late profile result', async () => {
    const first = deferred<void>()
    let currentProfile: MyProfile | null = null
    const applied: string[] = []
    const loadProfile = vi.fn()
      .mockImplementationOnce(() => first.promise)
      .mockImplementationOnce(async () => { currentProfile = savedProfile })
    const controller = createProfilePageLoadController({
      loadFoodMapDependencies: vi.fn(async () => true),
      loadProfile,
      getProfile: () => currentProfile,
      applyProfile: profile => applied.push(profile.nickname || ''),
      replaceContacts: vi.fn(),
      restoreCardStyle: vi.fn(),
      resetDirtyBaseline: vi.fn(),
    })

    const older = controller.load()
    await expect(controller.load()).resolves.toBe(true)
    currentProfile = { ...savedProfile, nickname: '迟到资料' }
    first.resolve()
    await expect(older).resolves.toBe(false)

    expect(applied).toEqual(['服务端昵称'])
  })

  it('converts a throwing write callback into a controlled failure without later writes', async () => {
    const replaceContacts = vi.fn()
    const resetDirtyBaseline = vi.fn()
    const controller = createProfilePageLoadController({
      loadFoodMapDependencies: vi.fn(async () => true),
      loadProfile: vi.fn(async () => undefined),
      getProfile: () => savedProfile,
      applyProfile: vi.fn(() => { throw new Error('write') }),
      replaceContacts,
      restoreCardStyle: vi.fn(),
      resetDirtyBaseline,
    })

    await expect(controller.load()).resolves.toBe(false)
    expect(replaceContacts).not.toHaveBeenCalled()
    expect(resetDirtyBaseline).not.toHaveBeenCalled()
    expect(controller.error.value).toBe('个人资料加载失败，请重试')
  })

  it('applies profile, contacts, card style and baseline in one guarded order', async () => {
    const order: string[] = []
    const controller = createProfilePageLoadController({
      loadFoodMapDependencies: vi.fn(async () => {
        order.push('food-map')
        return true
      }),
      loadProfile: vi.fn(async () => { order.push('profile-load') }),
      getProfile: () => savedProfile,
      applyProfile: vi.fn(() => { order.push('profile-apply') }),
      replaceContacts: vi.fn(() => { order.push('contacts') }),
      restoreCardStyle: vi.fn(() => { order.push('card-style') }),
      resetDirtyBaseline: vi.fn(() => { order.push('baseline') }),
    })

    await expect(controller.load()).resolves.toBe(true)
    expect(order).toEqual([
      'profile-load',
      'food-map',
      'profile-apply',
      'contacts',
      'card-style',
      'baseline',
    ])
  })

  it.each([
    ['valid style', JSON.stringify({
      accent: 'film',
      avatarShape: 'squircle',
      background: 'warm',
      show: {
        avatar: true,
        badge: false,
        bio: true,
        city: true,
        year: true,
        className: true,
        status: true,
      },
    })],
    ['invalid style', JSON.stringify({
      accent: 'unknown',
      avatarShape: 'triangle',
      background: 'custom',
      show: { avatar: 'yes', badge: false },
    })],
  ])('restores %s and establishes initial and retry baselines without any storage write', async (_name, raw) => {
    const setStorage = vi.fn()
    const storage = createLocalCardStyleStorage({
      get: () => raw,
      set: setStorage,
    })
    let currentStyle: LocalCardStyle = {
      accent: 'default',
      avatarShape: 'circle',
      background: 'grain',
      show: {
        avatar: true,
        badge: true,
        bio: true,
        city: true,
        year: true,
        className: true,
        status: true,
      },
    }
    let baselineStyle: LocalCardStyle | null = null
    let contactsBaseline = 'unloaded'
    let mapBaseline = 'server-map'
    const restoreCardStyle = () => {
      currentStyle = storage.restore(currentStyle)
    }
    const establishDirtyBaseline = () => {
      baselineStyle = structuredClone(currentStyle)
      contactsBaseline = 'server-contacts'
      mapBaseline = 'server-map'
    }
    const establishProfileDirtyBaseline = () => {
      baselineStyle = structuredClone(currentStyle)
      contactsBaseline = 'server-contacts-retry'
    }
    const controller = createProfilePageLoadController({
      loadFoodMapDependencies: vi.fn(async () => true),
      loadProfile: vi.fn(async () => undefined),
      getProfile: () => savedProfile,
      applyProfile: vi.fn(),
      replaceContacts: vi.fn(() => { contactsBaseline = 'server-contacts' }),
      restoreCardStyle,
      resetDirtyBaseline: establishDirtyBaseline,
      resetProfileDirtyBaseline: establishProfileDirtyBaseline,
    })

    await expect(controller.load()).resolves.toBe(true)
    mapBaseline = 'user-map-draft-baseline'
    await expect(controller.retry()).resolves.toBe(true)

    expect(baselineStyle).toEqual(currentStyle)
    expect(contactsBaseline).toBe('server-contacts-retry')
    expect(mapBaseline).toBe('user-map-draft-baseline')
    expect(setStorage).not.toHaveBeenCalled()
  })
})
const mapDraft: FoodMapProfileDraft = {
  cityCode: '310100', districtCode: '310115',
  locationLat: 31.23, locationLng: 121.47, markerLabel: '',
  locationPrecision: 'CITY', locationConfirmed: true,
  availabilityStatus: 'OPEN_TO_MEET', foodTags: ['COFFEE'], message: '周末有空', visible: true,
}

describe('profile page food-map privacy adapter', () => {
  it('strips controlled location fields from CITY payloads', () => {
    const result = prepareProfilePageFoodMapSave(
      mapDraft, existingMapProfile, mapOptions, [mapCity], [mapDistrict], false,
    )
    expect(result).toEqual({
      ok: true,
      action: 'update',
      payload: expect.objectContaining({
        locationPrecision: 'CITY',
        districtCode: null,
        locationLat: null,
        locationLng: null,
        markerLabel: null,
      }),
    })
    expect(result.ok && result.action === 'update' && result.payload).not.toHaveProperty('locationText')
  })

  it('skips an unchanged saved precise identity without a fresh location confirmation', () => {
    const baseline = {
      ...existingMapProfile,
      districtCode: '310115',
      locationPrecision: 'PRECISE' as const,
      locationLat: 31.2304,
      locationLng: 121.4737,
      locationText: '服务端受控文本',
    }
    expect(prepareProfilePageFoodMapSave({
      ...mapDraft,
      districtCode: '310115',
      locationPrecision: 'PRECISE',
      locationLat: 31.2304,
      locationLng: 121.4737,
      locationConfirmed: false,
    }, baseline, mapOptions, [mapCity], [mapDistrict], false))
      .toEqual({ ok: true, action: 'skip' })
  })

  it('requires confirmation after the location fingerprint changes', () => {
    const baseline = {
      ...existingMapProfile,
      districtCode: '310115',
      locationPrecision: 'PRECISE' as const,
      locationLat: 31.2304,
      locationLng: 121.4737,
    }
    expect(prepareProfilePageFoodMapSave({
      ...mapDraft,
      districtCode: '310115',
      locationPrecision: 'PRECISE',
      locationLat: 31.2304,
      locationLng: 121.49,
      locationConfirmed: false,
    }, baseline, mapOptions, [mapCity], [mapDistrict], false))
      .toEqual({ ok: false, error: '请先选择并确认本次位置' })
  })
})

describe('profile page selective baselines', () => {
  it('commits profile fields after retry while preserving every prior food-map baseline field', () => {
    const baseline = {
      'form.nickname': '旧昵称',
      'food.cityCode': '310100',
      'food.message': '服务端地图基线',
      'food.visible': 'true',
    }
    const current = {
      'form.nickname': '服务端重试昵称',
      'card.accent': 'film',
      'food.cityCode': '110100',
      'food.message': '用户未保存的地图修改',
      'food.visible': 'false',
    }

    expect(profilePageSave.mergeDirtyBaselineAfterProfileReload(baseline, current)).toEqual({
      'form.nickname': '服务端重试昵称',
      'card.accent': 'film',
      'food.cityCode': '310100',
      'food.message': '服务端地图基线',
      'food.visible': 'true',
    })
  })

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
      districtCode: null,
      locationPrecision: 'CITY',
      markerLabel: '',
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

  it('does not apply a late district directory result after disposal', async () => {
    const pendingDistricts = deferred<void>()
    const applyProfile = vi.fn()
    const commitFoodMapBaseline = vi.fn()
    const controller = profilePageSave.createProfileFoodMapDependenciesController({
      loadOptions: vi.fn(async () => undefined),
      loadCities: vi.fn(async () => undefined),
      loadProfile: vi.fn(async () => undefined),
      loadDistricts: vi.fn(() => pendingDistricts.promise),
      getOptions: () => mapOptions,
      getCities: () => [mapCity],
      getProfile: () => existingMapProfile,
      getDistricts: () => [mapDistrict],
      getError: () => '',
      applyProfile,
      commitFoodMapBaseline,
    })

    const loading = controller.load()
    await Promise.resolve()
    controller.dispose()
    pendingDistricts.resolve()

    await expect(loading).resolves.toBe(false)
    expect(applyProfile).not.toHaveBeenCalled()
    expect(commitFoodMapBaseline).not.toHaveBeenCalled()
    expect(controller.loading.value).toBe(false)
    expect(controller.ready.value).toBe(false)
    expect(controller.error.value).toBe('')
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
  it('saves an independent immutable card-style snapshot before declaring the unified save successful', async () => {
    const saveCardStyle = vi.fn(async () => true)
    const resetBaseline = vi.fn()

    await expect(executeProfilePageSave({
      profileForm,
      contactDrafts: [],
      contactsChanged: false,
      saveProfileAndContacts: vi.fn(async () => ({ ok: true, profile: savedProfile })),
      saveFoodMapProfile: vi.fn(async () => true),
      cardStylePayload,
      saveCardStyle,
      isSubmissionCurrent: () => true,
      syncProfileFields: vi.fn(),
      replaceContactsWithSavedMasks: vi.fn(),
      resetBaseline,
      showSuccess: vi.fn(),
      showFailure: vi.fn(),
    } as Parameters<typeof executeProfilePageSave>[0])).resolves.toBe(true)

    expect(saveCardStyle).toHaveBeenCalledExactlyOnceWith(cardStylePayload)
    expect(resetBaseline).toHaveBeenCalledOnce()
  })

  it('persists one valid local style and establishes the same baseline after a current successful save', async () => {
    const setStorage = vi.fn()
    const storage = createLocalCardStyleStorage({ get: vi.fn(() => ''), set: setStorage })
    let styleBaseline: LocalCardStyle | null = null

    await expect(executeProfilePageSave({
      profileForm,
      contactDrafts: [],
      contactsChanged: false,
      saveProfileAndContacts: vi.fn(async (): Promise<SaveProfileAndContactsResult> => ({
        ok: true,
        profile: savedProfile,
      })),
      saveFoodMapProfile: vi.fn(async () => true),
      isSubmissionCurrent: () => true,
      syncProfileFields: vi.fn(),
      replaceContactsWithSavedMasks: vi.fn(),
      resetBaseline: () => {
        storage.persist(localCardStyle)
        styleBaseline = structuredClone(localCardStyle)
      },
      showSuccess: vi.fn(),
      showFailure: vi.fn(),
    })).resolves.toBe(true)

    expect(setStorage).toHaveBeenCalledOnce()
    expect(JSON.parse(setStorage.mock.calls[0]![0])).toEqual(localCardStyle)
    expect(styleBaseline).toEqual(localCardStyle)
  })

  it.each<[
    string,
    () => Promise<SaveProfileAndContactsResult>,
    () => Promise<boolean>,
    boolean,
  ]>([
    ['profile failure', async () => ({ ok: false, profilePersisted: false }), async () => true, true],
    ['food-map failure', async () => ({ ok: true, profile: savedProfile }), async () => false, true],
    ['stale success', async () => ({ ok: true, profile: savedProfile }), async () => true, false],
  ])('does not persist local style after %s', async (_name, saveProfileAndContacts, saveFoodMapProfile, current) => {
    const setStorage = vi.fn()
    const storage = createLocalCardStyleStorage({ get: vi.fn(() => ''), set: setStorage })

    await executeProfilePageSave({
      profileForm,
      contactDrafts: [],
      contactsChanged: false,
      saveProfileAndContacts,
      foodMapPayload,
      saveFoodMapProfile,
      isSubmissionCurrent: () => current,
      syncProfileFields: vi.fn(),
      replaceContactsWithSavedMasks: vi.fn(),
      resetBaseline: () => { storage.persist(localCardStyle) },
      showSuccess: vi.fn(),
      showFailure: vi.fn(),
    })

    expect(setStorage).not.toHaveBeenCalled()
  })

  it('does not persist local style when hiding the map is only a partial save', async () => {
    const setStorage = vi.fn()
    const storage = createLocalCardStyleStorage({ get: vi.fn(() => ''), set: setStorage })

    await expect(executeProfilePageSave({
      profileForm,
      contactDrafts: [],
      contactsChanged: false,
      saveProfileAndContacts: vi.fn(async (): Promise<SaveProfileAndContactsResult> => ({
        ok: true,
        profile: savedProfile,
      })),
      hideFoodMap: true,
      hideHasOtherFoodMapEdits: true,
      saveFoodMapProfile: vi.fn(async () => true),
      hideFoodMapProfile: vi.fn(async () => true),
      isSubmissionCurrent: () => true,
      syncProfileFields: vi.fn(),
      replaceContactsWithSavedMasks: vi.fn(),
      resetBaseline: () => { storage.persist(localCardStyle) },
      resetBaselineAfterHide: vi.fn(),
      showSuccess: vi.fn(),
      showPartialSuccess: vi.fn(),
      showFailure: vi.fn(),
    })).resolves.toBe(true)

    expect(setStorage).not.toHaveBeenCalled()
  })

  it('keeps a completed server save successful when platform storage rejects the local style', async () => {
    const storage = createLocalCardStyleStorage({
      get: vi.fn(() => ''),
      set: vi.fn(() => { throw new Error('private style payload') }),
    })
    const showSuccess = vi.fn()
    const showFailure = vi.fn()
    let styleBaseline: LocalCardStyle | null = null

    await expect(executeProfilePageSave({
      profileForm,
      contactDrafts: [],
      contactsChanged: false,
      saveProfileAndContacts: vi.fn(async (): Promise<SaveProfileAndContactsResult> => ({
        ok: true,
        profile: savedProfile,
      })),
      saveFoodMapProfile: vi.fn(async () => true),
      isSubmissionCurrent: () => true,
      syncProfileFields: vi.fn(),
      replaceContactsWithSavedMasks: vi.fn(),
      resetBaseline: () => {
        storage.persist(localCardStyle)
        styleBaseline = structuredClone(localCardStyle)
      },
      showSuccess,
      showFailure,
    })).resolves.toBe(true)

    expect(showSuccess).toHaveBeenCalledWith(false)
    expect(showFailure).not.toHaveBeenCalled()
    expect(styleBaseline).toEqual(localCardStyle)
  })

  it('keeps server-filled district and precise locations while two non-map saves both skip map PUT', async () => {
    for (const locationPrecision of ['DISTRICT', 'PRECISE'] as const) {
      const baseline = {
        ...existingMapProfile,
        districtCode: '310115',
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
          districtCode: liveMapForm.districtCode ?? '',
          markerLabel: liveMapForm.markerLabel,
          locationConfirmed: liveMapForm.locationConfirmed,
          availabilityStatus: liveMapForm.availabilityStatus,
          foodTags: [...liveMapForm.foodTags],
          message: liveMapForm.message,
          visible: liveMapForm.visible,
        }, baseline, mapOptions, [mapCity], [mapDistrict], false)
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
        markerLabel: '',
        locationLat: '31.2304',
        locationLng: '121.4737',
      })

      nonMapProfile.nickname = `${locationPrecision} 第二次修改`
      await expect(saveNonMapOnly()).resolves.toBe(true)

      expect(saveProfileAndContacts).toHaveBeenCalledTimes(2)
      expect(saveFoodMapProfile).not.toHaveBeenCalled()
      expect(liveMapForm).toMatchObject({
        markerLabel: '',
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
    async (locationPrecision, locationLat, locationLng, markerLabel) => {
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
        districtCode: '310115',
        markerLabel: locationPrecision === 'PRECISE' ? markerLabel : '',
        locationConfirmed: true,
      }
      const preparation = prepareProfilePageFoodMapSave(
        candidate,
        persisted,
        mapOptions,
        [mapCity],
        [mapDistrict],
        true,
      )
      expect(preparation).toEqual({ ok: true, action: 'hide' })
      if (!preparation.ok) throw new Error(preparation.error)

      const oldServerBaseline = normalizeFoodMapTransientFields(toDirtySnapshot({
        'food.locationPrecision': persisted.locationPrecision,
        'food.locationLat': persisted.locationLat,
        'food.locationLng': persisted.locationLng,
        'food.markerLabel': persisted.locationText,
        'food.locationConfirmed': false,
        'food.consent': false,
        'food.visible': true,
      }))
      const submittedCandidate = normalizeFoodMapTransientFields(toDirtySnapshot({
        'food.locationPrecision': candidate.locationPrecision,
        'food.locationLat': candidate.locationLat,
        'food.locationLng': candidate.locationLng,
        'food.markerLabel': candidate.markerLabel,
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
      expect(baselineAfterVisibilityPatch['food.markerLabel']).toBe(oldServerBaseline['food.markerLabel'])
      expect(submittedCandidate['food.locationLat']).not.toBe(baselineAfterVisibilityPatch['food.locationLat'])
      expect(submittedCandidate['food.locationLng']).not.toBe(baselineAfterVisibilityPatch['food.locationLng'])
      expect(submittedCandidate['food.markerLabel']).not.toBe(baselineAfterVisibilityPatch['food.markerLabel'])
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
