import { getCurrentScope, onScopeDispose, ref } from 'vue'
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

export type AvatarReplaceResult = 'success' | 'saved_without_preview' | 'failed'

const AVATAR_REFRESH_RETRY_BASE_MS = 10_000
const AVATAR_REFRESH_MAX_RETRIES = 3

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
  let profileGeneration = 0
  let pendingInitialLoadGeneration: number | null = null
  let pendingUploadedAvatarAssetId: string | null = null
  let avatarRefreshTimer: ReturnType<typeof setTimeout> | null = null
  let disposed = false

  function clearAvatarRefreshTimer() {
    if (avatarRefreshTimer) clearTimeout(avatarRefreshTimer)
    avatarRefreshTimer = null
  }

  function scheduleAvatarRefresh(assetId: string, expiresInSeconds: number) {
    if (disposed) return
    clearAvatarRefreshTimer()
    const delay = Math.max(1_000, (expiresInSeconds - 30) * 1_000)
    avatarRefreshTimer = setTimeout(() => {
      avatarRefreshTimer = null
      if (profile.value?.avatarAssetId === assetId) void refreshAvatar(assetId)
    }, delay)
  }

  function scheduleAvatarRefreshRetry(assetId: string, retryAttempt: number) {
    if (disposed || retryAttempt >= AVATAR_REFRESH_MAX_RETRIES) return
    clearAvatarRefreshTimer()
    const delay = AVATAR_REFRESH_RETRY_BASE_MS * (2 ** retryAttempt)
    avatarRefreshTimer = setTimeout(() => {
      avatarRefreshTimer = null
      if (profile.value?.avatarAssetId === assetId) void refreshAvatar(assetId, retryAttempt + 1)
    }, delay)
  }
  if (getCurrentScope()) {
    onScopeDispose(() => {
      disposed = true
      clearAvatarRefreshTimer()
    })
  }

  async function refreshAvatar(assetId: string, retryAttempt = 0): Promise<boolean> {
    if (disposed) return false
    const generation = ++avatarGeneration
    try {
      const response = await mediaApi.getAccessUrl(assetId)
      if (generation !== avatarGeneration || profile.value?.avatarAssetId !== assetId) return false
      avatarUrl.value = response.url
      scheduleAvatarRefresh(assetId, response.expiresInSeconds)
      return true
    } catch {
      if (generation !== avatarGeneration || profile.value?.avatarAssetId !== assetId) return false
      scheduleAvatarRefreshRetry(assetId, retryAttempt)
      return false
    }
  }

  async function resolveAvatar(assetId: string | null): Promise<boolean> {
    const generation = ++avatarGeneration
    clearAvatarRefreshTimer()
    avatarUrl.value = ''
    if (!assetId) return true
    try {
      const response = await mediaApi.getAccessUrl(assetId)
      if (generation !== avatarGeneration) return false
      avatarUrl.value = response.url
      scheduleAvatarRefresh(assetId, response.expiresInSeconds)
      return true
    } catch {
      if (generation !== avatarGeneration) return false
      avatarUrl.value = ''
      error.value = '头像暂时无法显示'
      return false
    }
  }

  async function loadProfile() {
    const generation = ++profileGeneration
    if (!profile.value) pendingInitialLoadGeneration = generation
    loading.value = true
    error.value = ''
    try {
      const loadedProfile = await userApi.getMyProfile()
      if (generation !== profileGeneration) return
      const uploadedAvatarAssetId = pendingUploadedAvatarAssetId
      profile.value = uploadedAvatarAssetId
        ? { ...loadedProfile, avatarAssetId: uploadedAvatarAssetId }
        : loadedProfile
      if (uploadedAvatarAssetId) {
        pendingUploadedAvatarAssetId = null
      } else {
        await resolveAvatar(loadedProfile.avatarAssetId)
      }
    } catch (err) {
      if (generation !== profileGeneration) return
      if (err instanceof ApiError) {
        error.value = err.message
      } else {
        error.value = '加载资料失败'
      }
    } finally {
      if (pendingInitialLoadGeneration === generation) pendingInitialLoadGeneration = null
      if (generation === profileGeneration) loading.value = false
    }
  }

  async function replaceAvatar(filePath: string): Promise<AvatarReplaceResult> {
    if (avatarUploading.value) return 'failed'
    avatarUploading.value = true
    error.value = ''
    let uploaded
    try {
      uploaded = await userApi.uploadAvatar(filePath)
    } catch (err) {
      error.value = avatarErrorMessage(err)
      avatarUploading.value = false
      return 'failed'
    }

    const mergeIntoPendingInitialLoad = profile.value === null
      && pendingInitialLoadGeneration === profileGeneration
    const reloadProfileAfterUpload = profile.value === null && !mergeIntoPendingInitialLoad
    if (profile.value) {
      ++profileGeneration
      loading.value = false
      profile.value = { ...profile.value, avatarAssetId: uploaded.id }
    } else {
      pendingUploadedAvatarAssetId = uploaded.id
    }
    const generation = ++avatarGeneration
    clearAvatarRefreshTimer()
    avatarUrl.value = ''
    let result: AvatarReplaceResult
    try {
      const response = await mediaApi.getAccessUrl(uploaded.id)
      if (generation !== avatarGeneration) {
        result = 'saved_without_preview'
      } else {
        avatarUrl.value = response.url
        scheduleAvatarRefresh(uploaded.id, response.expiresInSeconds)
        result = 'success'
      }
    } catch {
      if (generation === avatarGeneration) {
        avatarUrl.value = ''
        error.value = '头像已更新，暂时无法显示，请稍后刷新'
      }
      result = 'saved_without_preview'
    }
    avatarUploading.value = false
    if (reloadProfileAfterUpload) await loadProfile()
    return result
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
  if (/文件.*(?:大|超过)|图片不能超过\s*\d+\s*字节|大小|size|bytes?/.test(message)) {
    return '图片文件过大，请重新选择'
  }
  if (/格式|类型|content.?type|jpg|jpeg|png|webp/.test(message)) return '请选择 JPG、PNG 或 WebP 图片'
  if (/像素|尺寸|width|height|dimension/.test(message)) return '图片尺寸过大，请重新选择'
  if (/image/.test(message)) return '图片无法识别，请重新选择'
  return '头像上传失败，请稍后重试'
}

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof ApiError ? error.message : fallback
}
