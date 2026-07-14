import type { ContactDraftInput } from './profile-contract'
import type {
  CurrentStatus,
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
  ) => Promise<boolean>
  saveFoodMapProfile: () => Promise<boolean>
  readSavedContacts: () => UserContact[]
  replaceContactsWithSavedMasks: (contacts: UserContact[]) => void
  resetBaseline: () => void
  showSuccess: () => void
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
    ? options.contactDrafts
    : undefined
  const profileSaved = await options.saveProfileAndContacts(profilePayload, contactDrafts)
  const foodMapSaved = await options.saveFoodMapProfile()
  if (profileSaved && foodMapSaved) {
    if (options.contactsChanged) {
      options.replaceContactsWithSavedMasks(options.readSavedContacts())
    }
    options.resetBaseline()
    options.showSuccess()
    return true
  }

  options.showFailure()
  return false
}
