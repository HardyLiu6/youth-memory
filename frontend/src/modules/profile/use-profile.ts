import { ref } from 'vue'
import { mediaApi, userApi } from '@/api'
import { ApiError } from '@/api'
import type { MyProfile, UpdateMyProfilePayload } from '@/types'
import { useAuthStore } from '@/stores/auth'
import {
  ContactDraftValidationError,
  toContactInputs,
  type ContactDraftInput,
} from './profile-contract'

export type SaveProfileAndContactsResult =
  | { ok: true; profile: MyProfile }
  | {
      ok: false
      profilePersisted: boolean
      profile?: MyProfile
    }

/**
 * 个人资料模块：资料编辑、联系方式管理、展示设置
 */
export function useProfile() {
  const authStore = useAuthStore()
  const profile = ref<MyProfile | null>(null)
  const loading = ref(false)
  const error = ref('')
  const saving = ref(false)
  const avatarUrl = ref('')
  const avatarUploading = ref(false)
  let avatarGeneration = 0

  async function resolveAvatar(assetId: string | null): Promise<boolean> {
    const generation = ++avatarGeneration
    avatarUrl.value = ''
    if (!assetId) return true
    try {
      const response = await mediaApi.getAccessUrl(assetId)
      if (generation !== avatarGeneration) return false
      avatarUrl.value = response.url
      return true
    } catch {
      if (generation !== avatarGeneration) return false
      avatarUrl.value = ''
      error.value = '头像暂时无法显示'
      return false
    }
  }

  async function loadProfile() {
    loading.value = true
    error.value = ''
    try {
      profile.value = await userApi.getMyProfile()
      await resolveAvatar(profile.value.avatarAssetId)
    } catch (err) {
      if (err instanceof ApiError) {
        error.value = err.message
      } else {
        error.value = '加载资料失败'
      }
    } finally {
      loading.value = false
    }
  }

  async function replaceAvatar(filePath: string): Promise<boolean> {
    if (avatarUploading.value) return false
    avatarUploading.value = true
    error.value = ''
    let generation = ++avatarGeneration
    avatarUrl.value = ''
    try {
      const uploaded = await userApi.uploadAvatar(filePath)
      if (profile.value) profile.value = { ...profile.value, avatarAssetId: uploaded.id }
      generation = ++avatarGeneration
      avatarUrl.value = ''
      const response = await mediaApi.getAccessUrl(uploaded.id)
      if (generation !== avatarGeneration) return false
      avatarUrl.value = response.url
      return true
    } catch (err) {
      if (generation === avatarGeneration) {
        avatarUrl.value = ''
        error.value = avatarErrorMessage(err)
      }
      return false
    } finally {
      avatarUploading.value = false
    }
  }

  async function updateProfile(payload: UpdateMyProfilePayload): Promise<boolean> {
    saving.value = true
    error.value = ''
    try {
      profile.value = await userApi.updateMyProfile(payload)
      return true
    } catch (err) {
      if (err instanceof ApiError) {
        error.value = err.message
      } else {
        error.value = '保存失败'
      }
      return false
    } finally {
      saving.value = false
    }
  }

  /**
   * 先完整更新资料，再按需完整替换联系方式。
   * 联系方式参数缺省表示没有变化；空数组表示删除全部联系方式。
   */
  async function saveProfileAndContacts(
    payload: UpdateMyProfilePayload,
    contacts?: ContactDraftInput[],
  ): Promise<SaveProfileAndContactsResult> {
    let contactInputs
    try {
      contactInputs = contacts === undefined ? undefined : toContactInputs(contacts)
    } catch (err) {
      error.value = err instanceof ContactDraftValidationError
        ? err.message
        : '联系方式内容不符合要求'
      return { ok: false, profilePersisted: false }
    }

    saving.value = true
    error.value = ''
    try {
      const updatedProfile = await userApi.updateMyProfile(payload)
      profile.value = updatedProfile

      if (contactInputs === undefined) return { ok: true, profile: updatedProfile }

      try {
        const updatedContacts = await userApi.updateContacts(contactInputs)
        const savedProfile = { ...updatedProfile, contacts: updatedContacts }
        profile.value = savedProfile
        return { ok: true, profile: savedProfile }
      } catch (err) {
        const contactError = errorMessage(err, '联系方式保存失败，请稍后重试')
        let persistedProfile = updatedProfile
        try {
          persistedProfile = await userApi.getMyProfile()
        } catch {
          // 保留资料 PUT 的响应；联系方式保存错误仍是本次操作的主错误。
        }
        profile.value = persistedProfile
        error.value = contactError
        return {
          ok: false,
          profilePersisted: true,
          profile: persistedProfile,
        }
      }
    } catch (err) {
      error.value = errorMessage(err, '保存失败')
      return { ok: false, profilePersisted: false }
    } finally {
      saving.value = false
    }
  }

  function logout() {
    authStore.logout()
    uni.reLaunch({ url: '/pages/index/index' })
  }

  return {
    profile,
    loading,
    error,
    saving,
    avatarUrl,
    avatarUploading,
    loadProfile,
    resolveAvatar,
    replaceAvatar,
    updateProfile,
    saveProfileAndContacts,
    logout,
  }
}

function avatarErrorMessage(error: unknown): string {
  if (!(error instanceof ApiError)) return '头像上传失败，请稍后重试'
  const message = error.message.toLowerCase()
  if (/解码|识别|decode/.test(message)) return '图片无法识别，请重新选择'
  if (/格式|类型|content.?type|jpg|jpeg|png|webp/.test(message)) return '请选择 JPG、PNG 或 WebP 图片'
  if (/文件.*大|大小|size/.test(message)) return '图片文件过大，请重新选择'
  if (/像素|尺寸|width|height|dimension/.test(message)) return '图片尺寸过大，请重新选择'
  if (/image/.test(message)) return '图片无法识别，请重新选择'
  return '头像上传失败，请稍后重试'
}

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof ApiError ? error.message : fallback
}
