import { ref } from 'vue'
import { buildFoodMapProfilePayload, type FoodMapProfileDraft } from '@/modules/food-map/profile-privacy'
import type { ContactDraftInput } from './profile-contract'
import type { SaveProfileAndContactsResult } from './use-profile'
import type {
  CityCatalogItem,
  CurrentStatus,
  FoodMapOptions,
  MyProfile,
  MyFoodMapProfile,
  UpdateFoodMapProfilePayload,
  UpdateMyProfilePayload,
  UserContact,
} from '@/types'

export type ProfilePageFoodMapSavePreparation =
  | { ok: true, action: 'hide' }
  | { ok: true, action: 'update', payload: UpdateFoodMapProfilePayload }
  | { ok: false, error: string }

/** 个人中心地图保存适配入口；payload 与 consent 由两个页面共享的 helper 裁决。 */
export function prepareProfilePageFoodMapSave(
  draft: FoodMapProfileDraft,
  baseline: MyFoodMapProfile | null,
  options: FoodMapOptions,
  cities: CityCatalogItem[],
  consentChecked: boolean,
): ProfilePageFoodMapSavePreparation {
  if (baseline?.visible === true && draft.visible === false) return { ok: true, action: 'hide' }
  const built = buildFoodMapProfilePayload(draft, baseline, options, cities, consentChecked)
  if (!built.ok) return built
  return { ok: true, action: 'update', payload: built.payload }
}

export interface ProfileFoodMapVisibilityState {
  publiclyVisible: boolean
  label: string
  description: string
}

/** 区分用户展示意愿与管理员治理后的实际公开状态。 */
export function getProfileFoodMapVisibilityState(
  profile: MyFoodMapProfile | null,
  visibleIntent: boolean,
): ProfileFoodMapVisibilityState {
  if (profile?.moderationStatus === 'HIDDEN') {
    return {
      publiclyVisible: false,
      label: '治理隐藏',
      description: '管理员隐藏期间不会公开展示；此开关仅保留你的个人意愿',
    }
  }
  return visibleIntent
    ? { publiclyVisible: true, label: '地图可见', description: '关闭后立即从地图聚合与成员列表移除' }
    : { publiclyVisible: false, label: '未展示', description: '开启后将按所选位置精度加入地图展示' }
}

/** 个人中心资料表单中属于后端资料 PUT 的字段。 */
export interface ProfilePageForm {
  nickname: string | null
  realName: string
  className: string | null
  major: string | null
  graduationYear: number | null
  currentCityCode: string | null
  currentStatus: CurrentStatus | null
  bio: string | null
  directoryVisible: boolean
  showRealName: boolean
  showAvatar: boolean
}

export interface ProfilePageSaveOptions {
  profileForm: ProfilePageForm
  contactDrafts: ContactDraftInput[]
  contactsChanged: boolean
  saveProfileAndContacts: (
    profile: UpdateMyProfilePayload,
    contacts?: ContactDraftInput[],
  ) => Promise<SaveProfileAndContactsResult>
  foodMapPayload?: UpdateFoodMapProfilePayload
  hideFoodMap?: boolean
  saveFoodMapProfile: (payload: UpdateFoodMapProfilePayload) => Promise<boolean>
  hideFoodMapProfile?: () => Promise<boolean>
  isSubmissionCurrent: () => boolean
  syncProfileFields: (profile: MyProfile) => void
  replaceContactsWithSavedMasks: (contacts: UserContact[]) => void
  resetBaseline: () => void
  showSuccess: (hasNewChanges: boolean) => void
  showFailure: () => void
}

/** 执行个人中心的一次统一保存。 */
export async function executeProfilePageSave(
  options: ProfilePageSaveOptions,
): Promise<boolean> {
  const profilePayload: UpdateMyProfilePayload = {
    nickname: options.profileForm.nickname,
    realName: options.profileForm.realName,
    className: options.profileForm.className,
    major: options.profileForm.major,
    graduationYear: options.profileForm.graduationYear,
    currentCityCode: options.profileForm.currentCityCode,
    currentStatus: options.profileForm.currentStatus,
    bio: options.profileForm.bio,
    directoryVisible: options.profileForm.directoryVisible,
    showRealName: options.profileForm.showRealName,
    showAvatar: options.profileForm.showAvatar,
  }
  const contactDrafts = options.contactsChanged
    ? options.contactDrafts.map((contact) => ({ ...contact }))
    : undefined
  const foodMapPayload = options.foodMapPayload
    ? { ...options.foodMapPayload, foodTags: [...options.foodMapPayload.foodTags] }
    : undefined
  const profileResult = await options.saveProfileAndContacts(profilePayload, contactDrafts)
  if (!profileResult.ok) {
    if (
      options.isSubmissionCurrent()
      && profileResult.profilePersisted
      && profileResult.profile
    ) {
      options.syncProfileFields(profileResult.profile)
    }
    options.showFailure()
    return false
  }

  const foodMapSaved = options.hideFoodMap
    ? await options.hideFoodMapProfile?.() ?? false
    : foodMapPayload
      ? await options.saveFoodMapProfile(foodMapPayload)
      : false
  if (foodMapSaved) {
    const hasNewChanges = !options.isSubmissionCurrent()
    if (!hasNewChanges) {
      if (options.contactsChanged) {
        options.replaceContactsWithSavedMasks(profileResult.profile.contacts)
      }
      options.resetBaseline()
    }
    options.showSuccess(hasNewChanges)
    return true
  }

  options.showFailure()
  return false
}

export interface ProfilePageSaveController {
  saving: ReturnType<typeof ref<boolean>>
  save: () => Promise<boolean>
}

/** 为整条资料保存流程提供单一的并发锁和保存状态。 */
export function createProfilePageSaveController(
  execute: () => Promise<boolean>,
): ProfilePageSaveController {
  const saving = ref(false)
  let inFlight: Promise<boolean> | null = null

  function save(): Promise<boolean> {
    if (inFlight) return inFlight

    saving.value = true
    let execution: Promise<boolean>
    try {
      execution = execute()
    } catch (error) {
      execution = Promise.reject(error)
    }
    const operation = execution
      .finally(() => {
        if (inFlight === operation) {
          inFlight = null
          saving.value = false
        }
      })
    inFlight = operation
    return operation
  }

  return { saving, save }
}
