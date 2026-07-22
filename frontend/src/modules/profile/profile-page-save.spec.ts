import { describe, expect, it, vi } from 'vitest'
import {
  createProfilePageSaveController,
  executeProfilePageSave,
  getProfileFoodMapVisibilityState,
  prepareProfilePageFoodMapSave,
} from './profile-page-save'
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
  cityCode: '310100', locationLat: null, locationLng: null, locationText: null,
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

  it('marks administrator-hidden intent as not publicly visible', () => {
    expect(getProfileFoodMapVisibilityState(
      { ...existingMapProfile, visible: true, moderationStatus: 'HIDDEN' },
      true,
    )).toEqual({
      publiclyVisible: false,
      label: '治理隐藏',
      description: '管理员隐藏期间不会公开展示；此开关仅保留你的个人意愿',
    })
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
} = {}) {
  const initialContact = options.contactsChanged === false
    ? { ...plaintextDraft, value: '' }
    : { ...plaintextDraft }
  const pageContacts: ContactDraftInput[] = [initialContact]
  let baselineVersion = 0
  let successCount = 0
  let failureCount = 0
  const successStates: boolean[] = []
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
    get failureCount() {
      return failureCount
    },
    get liveNickname() {
      return liveNickname
    },
    successStates,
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
      foodMapPayload: options.hideFoodMap ? undefined : submittedFoodMapPayload,
      hideFoodMap: options.hideFoodMap,
      saveFoodMapProfile,
      hideFoodMapProfile,
      isSubmissionCurrent: () => submissionCurrent,
      syncProfileFields,
      replaceContactsWithSavedMasks,
      resetBaseline: () => {
        baselineVersion += 1
      },
      showSuccess: (hasNewChanges: boolean) => {
        successStates.push(hasNewChanges)
        successCount += 1
      },
      showFailure: () => {
        failureCount += 1
      },
    }),
  }
}

describe('executeProfilePageSave', () => {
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
