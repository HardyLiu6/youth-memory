import { ref, type Ref } from 'vue'
import type { MyProfile, UpdateMyProfilePayload } from '@/types'
import { toUpdateMyProfilePayload } from './use-settings'

interface ProfileState {
  profile: Ref<MyProfile | null>
  loading: Ref<boolean>
  saving: Ref<boolean>
  loadProfile: () => Promise<void>
  updateProfile: (payload: UpdateMyProfilePayload) => Promise<boolean>
}

export function useDirectoryVisibility(profileState: ProfileState) {
  const value = ref(false)
  const error = ref('')

  async function load(): Promise<void> {
    await profileState.loadProfile()
    if (profileState.profile.value) value.value = profileState.profile.value.directoryVisible
  }

  async function toggle(): Promise<boolean> {
    const profile = profileState.profile.value
    if (!profile || profileState.saving.value) return false
    const previous = profile.directoryVisible
    const nextValue = !previous
    error.value = ''
    value.value = nextValue
    const payload = toUpdateMyProfilePayload(profile, nextValue)
    const ok = await profileState.updateProfile(payload)
    if (!ok) {
      value.value = profileState.profile.value?.directoryVisible ?? previous
      error.value = '同学录展示设置保存失败，请重试'
      return false
    }
    value.value = profileState.profile.value?.directoryVisible ?? nextValue
    return true
  }

  return { value, error, load, toggle }
}
