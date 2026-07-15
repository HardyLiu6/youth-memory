import { computed, ref } from 'vue'
import { foodMapApi, mediaApi, userApi } from '@/api'
import { createAvatarResolver } from './avatar-resolver'
import { createRevealKey, createRevealState } from './reveal-state'
import type { ContactType, DirectoryUser } from '@/types'

const CANONICAL_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

function normalizeUserId(userId: string) {
  const normalized = userId.trim().toLowerCase()
  return CANONICAL_UUID.test(normalized) ? normalized : ''
}

export function usePublicProfile() {
  const profile = ref<DirectoryUser | null>(null)
  const loading = ref(false)
  const error = ref('')
  const activeUserId = ref('')
  const cityCatalog = ref(new Map<string, string>())
  const cityError = ref('')
  let loadGeneration = 0
  let cityGeneration = 0
  let cityRequest: Promise<void> | null = null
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

  function loadCities() {
    const generation = ++cityGeneration
    cityError.value = ''
    let operation: Promise<void>
    operation = foodMapApi.listCities()
      .then((cities) => {
        if (generation !== cityGeneration) return
        cityCatalog.value = new Map(cities.map((city) => [city.cityCode, city.cityName]))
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

  async function load(userId: string) {
    const normalizedUserId = normalizeUserId(userId)
    const generation = ++loadGeneration
    activeUserId.value = normalizedUserId
    profile.value = null
    error.value = ''
    avatars.reset()
    reveals.cleanup()
    if (!normalizedUserId) {
      error.value = '缺少有效的同学标识'
      return
    }
    loading.value = true
    const cities = loadCities()
    try {
      const result = await userApi.getDetail(normalizedUserId)
      if (generation !== loadGeneration) return
      if (result.userId.toLowerCase() !== normalizedUserId) {
        error.value = '个人资料身份校验失败，请稍后重试'
        return
      }
      profile.value = result
      if (result.avatarAssetId) void avatars.resolve(result.userId, result.avatarAssetId)
    } catch {
      if (generation === loadGeneration) error.value = '个人资料加载失败，请稍后重试'
    } finally {
      await cities
      if (generation === loadGeneration) loading.value = false
    }
  }

  function retry() {
    return load(activeUserId.value)
  }

  function retryCities() {
    return loadCities()
  }

  function reveal(contactType: ContactType) {
    const userId = activeUserId.value
    if (!profile.value || !userId) return Promise.resolve(false)
    const key = createRevealKey(userId, contactType)
    return reveals.reveal(key, contactType, () => userApi.revealContact(userId, contactType))
  }

  function key(contactType: ContactType) {
    return createRevealKey(activeUserId.value, contactType)
  }

  function cleanup() {
    loadGeneration++
    cityGeneration++
    cityRequest = null
    avatars.cleanup()
    reveals.cleanup()
  }

  return {
    profile,
    loading,
    error,
    avatarUrl,
    cityName,
    cityError,
    load,
    retry,
    retryCities,
    reveal,
    revealedValue: (type: ContactType) => reveals.value(key(type)),
    revealRemaining: (type: ContactType) => reveals.remaining(key(type)),
    revealError: (type: ContactType) => reveals.error(key(type)),
    revealLoading: (type: ContactType) => reveals.loading(key(type)),
    cleanup,
  }
}
