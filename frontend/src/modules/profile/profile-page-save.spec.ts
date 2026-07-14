import { describe, expect, it, vi } from 'vitest'
import { executeProfilePageSave } from './profile-page-save'
import type {
  ContactDraftInput,
} from './profile-contract'
import type {
  UpdateMyProfilePayload,
  UserContact,
} from '@/types'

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

function createHarness(options: {
  contactsChanged?: boolean
  profileSaved?: boolean
  foodMapSaved?: boolean
} = {}) {
  const initialContact = options.contactsChanged === false
    ? { ...plaintextDraft, value: '' }
    : { ...plaintextDraft }
  const pageContacts: ContactDraftInput[] = [initialContact]
  let baselineVersion = 0
  let successCount = 0
  let failureCount = 0
  const saveProfileAndContacts = vi.fn(async (
    _profile: UpdateMyProfilePayload,
    _contacts?: ContactDraftInput[],
  ) => options.profileSaved ?? true)
  const saveFoodMapProfile = vi.fn(async () => options.foodMapSaved ?? true)
  const replaceContactsWithSavedMasks = vi.fn((contacts: UserContact[]) => {
    pageContacts.splice(0, pageContacts.length, ...contacts.map((contact) => ({
      type: 'wechat' as const,
      value: '',
      maskedValue: contact.maskedValue,
      visible: contact.visibleToActiveUsers,
      saved: true,
    })))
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
    saveProfileAndContacts,
    saveFoodMapProfile,
    replaceContactsWithSavedMasks,
    run: () => executeProfilePageSave({
      profileForm,
      contactDrafts: pageContacts.map((contact) => ({ ...contact })),
      contactsChanged: options.contactsChanged ?? true,
      saveProfileAndContacts,
      saveFoodMapProfile,
      readSavedContacts: () => savedContacts,
      replaceContactsWithSavedMasks,
      resetBaseline: () => {
        baselineVersion += 1
      },
      showSuccess: () => {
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
    expect(harness.saveFoodMapProfile).toHaveBeenCalledOnce()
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
    expect(harness.baselineVersion).toBe(0)
    expect(harness.successCount).toBe(0)
    expect(harness.failureCount).toBe(1)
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
    expect(harness.failureCount).toBe(0)
  })
})
