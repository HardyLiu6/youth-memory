import { getCurrentScope, onScopeDispose, ref } from 'vue'
import { mediaApi, userApi } from '@/api'
import { ApiError } from '@/api'
import type { CardStyle, MyProfile, UpdateCardStylePayload, UpdateMyProfilePayload } from '@/types'
import { useAuthStore } from '@/stores/auth'
import { DEFAULT_CARD_STYLE } from './card-style'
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
const CARD_BACKGROUND_REFRESH_RETRY_BASE_MS = 10_000
const CARD_BACKGROUND_REFRESH_RETRY_MAX_MS = 40_000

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
  const cardStyle = ref<CardStyle>({ ...DEFAULT_CARD_STYLE })
  const cardStyleSaving = ref(false)
  const cardBackgroundUrl = ref('')
  const cardBackgroundUploading = ref(false)
  const cardStyleError = ref('')
  const cardBackgroundError = ref('')
  let avatarGeneration = 0
  let profileGeneration = 0
  let cardStyleGeneration = 0
  let cardBackgroundGeneration = 0
  let pendingInitialLoadGeneration: number | null = null
  let pendingUploadedAvatarAssetId: string | null = null
  let avatarRefreshTimer: ReturnType<typeof setTimeout> | null = null
  let cardBackgroundRefreshTimer: ReturnType<typeof setTimeout> | null = null
  let cardBackgroundExpiresAt = 0
  let disposed = false

  function clearAvatarRefreshTimer() {
    if (avatarRefreshTimer) clearTimeout(avatarRefreshTimer)
    avatarRefreshTimer = null
  }

  function clearCardBackgroundRefreshTimer() {
    if (cardBackgroundRefreshTimer) clearTimeout(cardBackgroundRefreshTimer)
    cardBackgroundRefreshTimer = null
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
      ++profileGeneration
      ++avatarGeneration
      ++cardStyleGeneration
      ++cardBackgroundGeneration
      clearAvatarRefreshTimer()
      clearCardBackgroundRefreshTimer()
      loading.value = false
      saving.value = false
      avatarUploading.value = false
      cardStyleSaving.value = false
      cardBackgroundUploading.value = false
    })
  }

  async function refreshAvatar(assetId: string, retryAttempt = 0): Promise<boolean> {
    if (disposed) return false
    const generation = ++avatarGeneration
    try {
      const response = await mediaApi.getAccessUrl(assetId)
      if (disposed || generation !== avatarGeneration || profile.value?.avatarAssetId !== assetId) return false
      avatarUrl.value = response.url
      scheduleAvatarRefresh(assetId, response.expiresInSeconds)
      return true
    } catch {
      if (disposed || generation !== avatarGeneration || profile.value?.avatarAssetId !== assetId) return false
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
      if (disposed || generation !== avatarGeneration) return false
      avatarUrl.value = response.url
      scheduleAvatarRefresh(assetId, response.expiresInSeconds)
      return true
    } catch {
      if (disposed || generation !== avatarGeneration) return false
      avatarUrl.value = ''
      error.value = '头像暂时无法显示'
      return false
    }
  }

  function scheduleCardBackgroundRefresh(assetId: string, expiresInSeconds: number) {
    if (disposed) return
    clearCardBackgroundRefreshTimer()
    const delay = Math.max(1_000, (expiresInSeconds - 30) * 1_000)
    cardBackgroundRefreshTimer = setTimeout(() => {
      cardBackgroundRefreshTimer = null
      if (cardStyle.value.backgroundAssetId === assetId) {
        void refreshCardBackground(assetId)
      }
    }, delay)
  }

  function scheduleCardBackgroundRefreshRetry(assetId: string, retryAttempt: number) {
    if (disposed) return
    clearCardBackgroundRefreshTimer()
    const backoffDelay = Math.min(
      CARD_BACKGROUND_REFRESH_RETRY_BASE_MS * (2 ** Math.min(retryAttempt, 3)),
      CARD_BACKGROUND_REFRESH_RETRY_MAX_MS,
    )
    const remainingLifetime = cardBackgroundUrl.value && cardBackgroundExpiresAt > Date.now()
      ? Math.max(1, cardBackgroundExpiresAt - Date.now())
      : backoffDelay
    const delay = Math.min(backoffDelay, remainingLifetime)
    cardBackgroundRefreshTimer = setTimeout(() => {
      cardBackgroundRefreshTimer = null
      if (cardStyle.value.backgroundAssetId === assetId) {
        void refreshCardBackground(assetId, Math.min(retryAttempt + 1, 3))
      }
    }, delay)
  }

  function acceptCardBackgroundUrl(assetId: string, url: string, expiresInSeconds: number) {
    cardBackgroundUrl.value = url
    cardBackgroundExpiresAt = Date.now() + (expiresInSeconds * 1_000)
    cardBackgroundError.value = ''
    scheduleCardBackgroundRefresh(assetId, expiresInSeconds)
  }

  async function refreshCardBackground(assetId: string, retryAttempt = 0): Promise<boolean> {
    if (disposed || cardStyle.value.backgroundAssetId !== assetId) return false
    const generation = ++cardBackgroundGeneration
    try {
      const response = await mediaApi.getAccessUrl(assetId)
      if (
        disposed
        || generation !== cardBackgroundGeneration
        || cardStyle.value.backgroundAssetId !== assetId
      ) return false
      acceptCardBackgroundUrl(assetId, response.url, response.expiresInSeconds)
      return true
    } catch {
      if (
        disposed
        || generation !== cardBackgroundGeneration
        || cardStyle.value.backgroundAssetId !== assetId
      ) return false
      cardBackgroundError.value = '名片背景暂时无法显示'
      if (cardBackgroundExpiresAt > 0 && Date.now() >= cardBackgroundExpiresAt) {
        cardBackgroundUrl.value = ''
        cardBackgroundExpiresAt = 0
      }
      scheduleCardBackgroundRefreshRetry(assetId, retryAttempt)
      return false
    }
  }

  async function resolveCardBackground(assetId: string | null): Promise<boolean> {
    if (assetId && cardStyle.value.backgroundAssetId !== assetId) return false
    const generation = ++cardBackgroundGeneration
    clearCardBackgroundRefreshTimer()
    cardBackgroundUrl.value = ''
    cardBackgroundExpiresAt = 0
    if (!assetId) {
      cardBackgroundError.value = ''
      return true
    }
    try {
      const response = await mediaApi.getAccessUrl(assetId)
      if (
        disposed
        || generation !== cardBackgroundGeneration
        || cardStyle.value.backgroundAssetId !== assetId
      ) return false
      acceptCardBackgroundUrl(assetId, response.url, response.expiresInSeconds)
      return true
    } catch {
      if (
        disposed
        || generation !== cardBackgroundGeneration
        || cardStyle.value.backgroundAssetId !== assetId
      ) return false
      cardBackgroundError.value = '名片背景暂时无法显示'
      return false
    }
  }

  async function applyCardStyle(serverStyle: CardStyle, generation: number): Promise<boolean> {
    if (disposed || generation !== cardStyleGeneration) return false
    cardStyle.value = { ...serverStyle }
    if (profile.value) profile.value = { ...profile.value, cardStyle: { ...serverStyle } }
    await resolveCardBackground(serverStyle.backgroundAssetId)
    return !disposed && generation === cardStyleGeneration
  }

  async function acceptServerProfile(
    serverProfile: MyProfile,
    expectedCardGeneration: number,
  ): Promise<MyProfile> {
    if (disposed || expectedCardGeneration !== cardStyleGeneration) {
      const merged = { ...serverProfile, cardStyle: { ...cardStyle.value } }
      if (!disposed) profile.value = merged
      return merged
    }

    const generation = ++cardStyleGeneration
    profile.value = serverProfile
    await applyCardStyle(serverProfile.cardStyle, generation)
    return profile.value ?? serverProfile
  }

  async function loadProfile() {
    const generation = ++profileGeneration
    const cardGeneration = cardStyleGeneration
    if (!profile.value) pendingInitialLoadGeneration = generation
    loading.value = true
    error.value = ''
    try {
      const loadedProfile = await userApi.getMyProfile()
      if (disposed || generation !== profileGeneration) return
      const uploadedAvatarAssetId = pendingUploadedAvatarAssetId
      const profileWithCurrentAvatar = uploadedAvatarAssetId
        ? { ...loadedProfile, avatarAssetId: uploadedAvatarAssetId }
        : loadedProfile
      await acceptServerProfile(profileWithCurrentAvatar, cardGeneration)
      if (uploadedAvatarAssetId) {
        pendingUploadedAvatarAssetId = null
      } else {
        await resolveAvatar(loadedProfile.avatarAssetId)
      }
    } catch (err) {
      if (disposed || generation !== profileGeneration) return
      if (err instanceof ApiError) {
        error.value = err.message
      } else {
        error.value = '加载资料失败'
      }
    } finally {
      if (pendingInitialLoadGeneration === generation) pendingInitialLoadGeneration = null
      if (!disposed && generation === profileGeneration) loading.value = false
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

  async function updateCardStyle(payload: UpdateCardStylePayload): Promise<boolean> {
    if (disposed || cardStyleSaving.value || cardBackgroundUploading.value) return false
    cardStyleSaving.value = true
    cardStyleError.value = ''
    const generation = ++cardStyleGeneration
    try {
      const stored = await userApi.updateCardStyle(payload)
      if (disposed || generation !== cardStyleGeneration) return false
      await applyCardStyle(stored, generation)
      return !disposed && generation === cardStyleGeneration
    } catch (err) {
      if (!disposed && generation === cardStyleGeneration) {
        cardStyleError.value = errorMessage(err, '名片样式保存失败')
      }
      return false
    } finally {
      if (!disposed) cardStyleSaving.value = false
    }
  }

  async function uploadCardBackground(filePath: string): Promise<boolean> {
    if (disposed || cardBackgroundUploading.value || cardStyleSaving.value) return false
    cardBackgroundUploading.value = true
    cardStyleError.value = ''
    const generation = ++cardStyleGeneration
    try {
      const stored = await userApi.uploadCardBackground(filePath)
      if (disposed || generation !== cardStyleGeneration) return false
      await applyCardStyle(stored, generation)
      return !disposed && generation === cardStyleGeneration
    } catch {
      if (!disposed && generation === cardStyleGeneration) {
        cardStyleError.value = '名片背景上传失败，请稍后重试'
      }
      return false
    } finally {
      if (!disposed) cardBackgroundUploading.value = false
    }
  }

  async function updateProfile(payload: UpdateMyProfilePayload): Promise<boolean> {
    const cardGeneration = cardStyleGeneration
    saving.value = true
    error.value = ''
    try {
      const updatedProfile = await userApi.updateMyProfile(payload)
      if (disposed) return false
      await acceptServerProfile(updatedProfile, cardGeneration)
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

    const cardGeneration = cardStyleGeneration
    saving.value = true
    error.value = ''
    try {
      const updatedProfile = await userApi.updateMyProfile(payload)
      if (disposed) return { ok: false, profilePersisted: true, profile: updatedProfile }
      const acceptedProfile = await acceptServerProfile(updatedProfile, cardGeneration)

      if (contactInputs === undefined) return { ok: true, profile: acceptedProfile }

      try {
        const updatedContacts = await userApi.updateContacts(contactInputs)
        const savedProfile = { ...(profile.value ?? acceptedProfile), contacts: updatedContacts }
        profile.value = savedProfile
        return { ok: true, profile: savedProfile }
      } catch (err) {
        const contactError = errorMessage(err, '联系方式保存失败，请稍后重试')
        let persistedProfile = acceptedProfile
        try {
          const reloadCardGeneration = cardStyleGeneration
          const reloadedProfile = await userApi.getMyProfile()
          persistedProfile = await acceptServerProfile(reloadedProfile, reloadCardGeneration)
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
    cardStyle,
    cardStyleSaving,
    cardBackgroundUrl,
    cardBackgroundUploading,
    cardStyleError,
    cardBackgroundError,
    loadProfile,
    resolveAvatar,
    replaceAvatar,
    updateCardStyle,
    uploadCardBackground,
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
