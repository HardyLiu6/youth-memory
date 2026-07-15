import { ref } from 'vue'
import type { ContactDraftInput } from './profile-contract'
import type { SaveProfileAndContactsResult } from './use-profile'
import type {
  CurrentStatus,
  MyProfile,
  UpdateFoodMapProfilePayload,
  UpdateMyProfilePayload,
  UserContact,
} from '@/types'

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
  foodMapPayload: UpdateFoodMapProfilePayload
  saveFoodMapProfile: (payload: UpdateFoodMapProfilePayload) => Promise<boolean>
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
  const foodMapPayload = {
    ...options.foodMapPayload,
    foodTags: [...options.foodMapPayload.foodTags],
  }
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

  const foodMapSaved = await options.saveFoodMapProfile(foodMapPayload)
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
