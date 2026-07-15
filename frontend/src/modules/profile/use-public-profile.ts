import { computed, ref } from 'vue'
import { mediaApi, userApi } from '@/api'
import { createAvatarResolver } from './avatar-resolver'
import { createRevealKey, createRevealState } from './reveal-state'
import type { ContactType, DirectoryUser } from '@/types'

export function usePublicProfile() {
  const profile = ref<DirectoryUser | null>(null)
  const loading = ref(false)
  const error = ref('')
  const activeUserId = ref('')
  let loadGeneration = 0
  const avatars = createAvatarResolver(mediaApi.getAccessUrl)
  const reveals = createRevealState()

  const avatarUrl = computed(() => {
    const userId = profile.value?.userId
    return userId ? avatars.url(userId) : undefined
  })

  async function load(userId: string) {
    const normalizedUserId = userId.trim()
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
    try {
      const result = await userApi.getDetail(normalizedUserId)
      if (generation !== loadGeneration) return
      profile.value = result
      if (result.avatarAssetId) void avatars.resolve(result.userId, result.avatarAssetId)
    } catch {
      if (generation === loadGeneration) error.value = '个人资料加载失败，请稍后重试'
    } finally {
      if (generation === loadGeneration) loading.value = false
    }
  }

  function retry() {
    return load(activeUserId.value)
  }

  function reveal(contactType: ContactType) {
    const userId = profile.value?.userId
    if (!userId) return Promise.resolve(false)
    const key = createRevealKey(userId, contactType)
    return reveals.reveal(key, () => userApi.revealContact(userId, contactType))
  }

  function key(contactType: ContactType) {
    return createRevealKey(profile.value?.userId ?? '', contactType)
  }

  function cleanup() {
    loadGeneration++
    avatars.cleanup()
    reveals.cleanup()
  }

  return {
    profile,
    loading,
    error,
    avatarUrl,
    load,
    retry,
    reveal,
    revealedValue: (type: ContactType) => reveals.value(key(type)),
    revealRemaining: (type: ContactType) => reveals.remaining(key(type)),
    revealError: (type: ContactType) => reveals.error(key(type)),
    cleanup,
  }
}
