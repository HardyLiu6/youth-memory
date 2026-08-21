import { computed, ref } from 'vue'
import { foodMapApi, mediaApi, userApi } from '@/api'
import { createAvatarResolver } from './avatar-resolver'
import { createRevealKey, createRevealState } from './reveal-state'
import type { ContactType, PublicFoodMapProfile, PublicUserProfile } from '@/types'

const CANONICAL_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const BACKGROUND_REFRESH_RETRY_BASE_MS = 10_000
const BACKGROUND_REFRESH_RETRY_MAX_MS = 40_000

function normalizeUserId(userId: string) {
  const normalized = userId.trim().toLowerCase()
  return CANONICAL_UUID.test(normalized) ? normalized : ''
}

function isNotFound(error: unknown) {
  return typeof error === 'object'
    && error !== null
    && 'statusCode' in error
    && error.statusCode === 404
}

/**
 * 公开成员主页的分域状态控制器。
 * 用户资料、蹭饭资料和自定义背景各自维护请求代际，任一失败不会取消或覆盖另一域。
 */
export function usePublicProfile() {
  const profile = ref<PublicUserProfile | null>(null)
  const profileLoading = ref(false)
  const profileError = ref('')
  const foodMap = ref<PublicFoodMapProfile | null>(null)
  const foodMapLoading = ref(false)
  const foodMapError = ref('')
  const foodMapEmpty = ref(false)
  const backgroundUrl = ref('')
  const backgroundLoading = ref(false)
  const backgroundError = ref('')
  const activeUserId = ref('')
  const cityCatalog = ref(new Map<string, string>())
  const cityError = ref('')
  let profileGeneration = 0
  let foodMapGeneration = 0
  let backgroundGeneration = 0
  let cityGeneration = 0
  let cityRequest: Promise<void> | null = null
  let backgroundRefreshTimer: ReturnType<typeof setTimeout> | null = null
  let backgroundExpiryTimer: ReturnType<typeof setTimeout> | null = null
  let backgroundExpiresAt = 0
  const avatars = createAvatarResolver(mediaApi.getAccessUrl)
  const reveals = createRevealState()

  const avatarUrl = computed(() => {
    const userId = profile.value?.userId
    return userId ? avatars.url(userId) : undefined
  })
  const cityName = computed(() => {
    const cityCode = profile.value?.currentCityCode
    return cityCode ? cityCatalog.value.get(cityCode) ?? '' : ''
  })

  function cityNameFor(cityCode: string | null | undefined) {
    return cityCode ? cityCatalog.value.get(cityCode) ?? '' : ''
  }

  function loadCities() {
    const generation = ++cityGeneration
    cityError.value = ''
    let operation: Promise<void>
    operation = foodMapApi.listCities()
      .then((cities) => {
        if (generation !== cityGeneration) return
        cityCatalog.value = new Map(cities.map(city => [city.cityCode, city.cityName]))
      })
      .catch(() => {
        if (generation === cityGeneration) {
          cityCatalog.value = new Map()
          cityError.value = '城市信息暂不可用'
        }
      })
      .finally(() => {
        if (cityRequest === operation) cityRequest = null
      })
    cityRequest = operation
    return operation
  }

  function clearBackgroundRefreshTimer() {
    if (backgroundRefreshTimer) clearTimeout(backgroundRefreshTimer)
    backgroundRefreshTimer = null
  }

  function clearBackgroundExpiryTimer() {
    if (backgroundExpiryTimer) clearTimeout(backgroundExpiryTimer)
    backgroundExpiryTimer = null
  }

  function clearBackgroundTimers() {
    clearBackgroundRefreshTimer()
    clearBackgroundExpiryTimer()
    backgroundExpiresAt = 0
  }

  function isCurrentBackground(userId: string, assetId: string) {
    return activeUserId.value === userId
      && profile.value?.userId.toLowerCase() === userId
      && profile.value.cardStyle.background === 'CUSTOM'
      && profile.value.cardStyle.backgroundAssetId === assetId
  }

  function scheduleBackgroundExpiry(userId: string, assetId: string, expiresInSeconds: number) {
    clearBackgroundExpiryTimer()
    backgroundExpiryTimer = setTimeout(() => {
      backgroundExpiryTimer = null
      if (!isCurrentBackground(userId, assetId)) return
      if (backgroundExpiresAt > 0 && Date.now() >= backgroundExpiresAt) {
        backgroundUrl.value = ''
        backgroundExpiresAt = 0
        backgroundError.value = '名片背景暂时无法加载'
      }
    }, Math.max(1, expiresInSeconds * 1_000))
  }

  function scheduleBackgroundRefresh(userId: string, assetId: string, expiresInSeconds: number) {
    clearBackgroundRefreshTimer()
    const delay = Math.max(1_000, (expiresInSeconds - 30) * 1_000)
    backgroundRefreshTimer = setTimeout(() => {
      backgroundRefreshTimer = null
      if (isCurrentBackground(userId, assetId)) void refreshBackground(userId, assetId)
    }, delay)
  }

  function scheduleBackgroundRetry(userId: string, assetId: string, retryAttempt: number) {
    clearBackgroundRefreshTimer()
    const backoff = Math.min(
      BACKGROUND_REFRESH_RETRY_BASE_MS * (2 ** Math.min(retryAttempt, 3)),
      BACKGROUND_REFRESH_RETRY_MAX_MS,
    )
    const remainingLifetime = backgroundUrl.value && backgroundExpiresAt > Date.now()
      ? Math.max(1, backgroundExpiresAt - Date.now())
      : backoff
    backgroundRefreshTimer = setTimeout(() => {
      backgroundRefreshTimer = null
      if (isCurrentBackground(userId, assetId)) {
        void refreshBackground(userId, assetId, Math.min(retryAttempt + 1, 3))
      }
    }, Math.min(backoff, remainingLifetime))
  }

  function acceptBackground(
    userId: string,
    assetId: string,
    url: string,
    expiresInSeconds: number,
  ) {
    backgroundUrl.value = url
    backgroundError.value = ''
    backgroundExpiresAt = Date.now() + (expiresInSeconds * 1_000)
    scheduleBackgroundExpiry(userId, assetId, expiresInSeconds)
    scheduleBackgroundRefresh(userId, assetId, expiresInSeconds)
  }

  async function refreshBackground(userId: string, assetId: string, retryAttempt = 0) {
    if (!isCurrentBackground(userId, assetId)) return false
    clearBackgroundRefreshTimer()
    const generation = ++backgroundGeneration
    try {
      const result = await mediaApi.getAccessUrl(assetId)
      if (generation !== backgroundGeneration || !isCurrentBackground(userId, assetId)) return false
      acceptBackground(userId, assetId, result.url, result.expiresInSeconds)
      return true
    } catch {
      if (generation !== backgroundGeneration || !isCurrentBackground(userId, assetId)) return false
      backgroundError.value = '名片背景暂时无法加载'
      if (backgroundExpiresAt > 0 && Date.now() >= backgroundExpiresAt) {
        backgroundUrl.value = ''
        backgroundExpiresAt = 0
      }
      scheduleBackgroundRetry(userId, assetId, retryAttempt)
      return false
    }
  }

  async function loadBackground(userId: string, assetId: string | null) {
    const generation = ++backgroundGeneration
    clearBackgroundTimers()
    backgroundUrl.value = ''
    backgroundError.value = ''
    backgroundLoading.value = Boolean(assetId)
    if (!assetId) return

    try {
      const result = await mediaApi.getAccessUrl(assetId)
      if (
        generation !== backgroundGeneration
        || activeUserId.value !== userId
        || profile.value?.userId.toLowerCase() !== userId
        || profile.value.cardStyle.backgroundAssetId !== assetId
      ) return
      acceptBackground(userId, assetId, result.url, result.expiresInSeconds)
    } catch {
      if (generation === backgroundGeneration && activeUserId.value === userId) {
        backgroundError.value = '名片背景暂时无法加载'
      }
    } finally {
      if (generation === backgroundGeneration) backgroundLoading.value = false
    }
  }

  async function loadProfile(userId = activeUserId.value) {
    const generation = ++profileGeneration
    profile.value = null
    profileError.value = ''
    profileLoading.value = Boolean(userId)
    backgroundGeneration++
    clearBackgroundTimers()
    backgroundUrl.value = ''
    backgroundError.value = ''
    backgroundLoading.value = false
    avatars.reset()
    reveals.cleanup()
    if (!userId) {
      profileError.value = '缺少有效的同学标识'
      profileLoading.value = false
      return
    }

    try {
      const result = await userApi.getDetail(userId)
      if (generation !== profileGeneration || activeUserId.value !== userId) return
      if (result.userId.toLowerCase() !== userId) {
        profileError.value = '个人资料身份校验失败，请稍后重试'
        return
      }
      profile.value = result
      if (result.avatarAssetId) void avatars.resolve(result.userId, result.avatarAssetId)
      void loadBackground(
        userId,
        result.cardStyle.background === 'CUSTOM' ? result.cardStyle.backgroundAssetId : null,
      )
    } catch {
      if (generation === profileGeneration && activeUserId.value === userId) {
        profileError.value = '个人资料加载失败，请稍后重试'
      }
    } finally {
      if (generation === profileGeneration) profileLoading.value = false
    }
  }

  async function loadFoodMap(userId = activeUserId.value) {
    const generation = ++foodMapGeneration
    foodMap.value = null
    foodMapError.value = ''
    foodMapEmpty.value = false
    foodMapLoading.value = Boolean(userId)
    if (!userId) {
      foodMapLoading.value = false
      return
    }

    try {
      const result = await foodMapApi.getPublicMember(userId)
      if (generation !== foodMapGeneration || activeUserId.value !== userId) return
      if (result.userId.toLowerCase() !== userId) {
        foodMapError.value = '蹭饭资料身份校验失败，请稍后重试'
        return
      }
      foodMap.value = result
    } catch (error) {
      if (generation !== foodMapGeneration || activeUserId.value !== userId) return
      if (isNotFound(error)) foodMapEmpty.value = true
      else foodMapError.value = '蹭饭资料暂时无法加载'
    } finally {
      if (generation === foodMapGeneration) foodMapLoading.value = false
    }
  }

  async function load(userId: string) {
    const normalizedUserId = normalizeUserId(userId)
    activeUserId.value = normalizedUserId
    profileGeneration++
    foodMapGeneration++
    backgroundGeneration++
    clearBackgroundTimers()
    cityGeneration++
    profile.value = null
    foodMap.value = null
    profileError.value = ''
    foodMapError.value = ''
    foodMapEmpty.value = false
    backgroundUrl.value = ''
    backgroundError.value = ''
    profileLoading.value = false
    foodMapLoading.value = false
    backgroundLoading.value = false
    avatars.reset()
    reveals.cleanup()
    if (!normalizedUserId) {
      profileError.value = '缺少有效的同学标识'
      return
    }

    void loadCities()
    await Promise.allSettled([
      loadProfile(normalizedUserId),
      loadFoodMap(normalizedUserId),
    ])
  }

  function retryBackground() {
    const userId = activeUserId.value
    const style = profile.value?.cardStyle
    if (!userId || !style || style.background !== 'CUSTOM') return Promise.resolve()
    if (!style.backgroundAssetId) return Promise.resolve()
    return backgroundUrl.value
      ? refreshBackground(userId, style.backgroundAssetId)
      : loadBackground(userId, style.backgroundAssetId)
  }

  function reveal(contactType: ContactType) {
    const userId = activeUserId.value
    if (!profile.value || profile.value.userId.toLowerCase() !== userId || !userId) {
      return Promise.resolve(false)
    }
    const key = createRevealKey(userId, contactType)
    return reveals.reveal(key, contactType, () => userApi.revealContact(userId, contactType))
  }

  function key(contactType: ContactType) {
    return createRevealKey(activeUserId.value, contactType)
  }

  function cleanup() {
    profileGeneration++
    foodMapGeneration++
    backgroundGeneration++
    clearBackgroundTimers()
    cityGeneration++
    cityRequest = null
    activeUserId.value = ''
    profile.value = null
    foodMap.value = null
    profileLoading.value = false
    foodMapLoading.value = false
    backgroundLoading.value = false
    backgroundUrl.value = ''
    avatars.cleanup()
    reveals.cleanup()
  }

  return {
    profile,
    profileLoading,
    profileError,
    foodMap,
    foodMapLoading,
    foodMapError,
    foodMapEmpty,
    backgroundUrl,
    backgroundLoading,
    backgroundError,
    avatarUrl,
    cityName,
    cityNameFor,
    cityError,
    load,
    retryProfile: loadProfile,
    retryFoodMap: loadFoodMap,
    retryBackground,
    retryCities: loadCities,
    reveal,
    revealedValue: (type: ContactType) => reveals.value(key(type)),
    revealRemaining: (type: ContactType) => reveals.remaining(key(type)),
    revealError: (type: ContactType) => reveals.error(key(type)),
    revealLoading: (type: ContactType) => reveals.loading(key(type)),
    cleanup,
  }
}
