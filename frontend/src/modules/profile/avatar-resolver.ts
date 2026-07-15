import { reactive } from 'vue'
import type { MediaAccessUrlResponse } from '@/types'

type AccessUrlLoader = (assetId: string) => Promise<MediaAccessUrlResponse>

export function createAvatarResolver(loadAccessUrl: AccessUrlLoader) {
  const urls = reactive(new Map<string, string>())
  const assets = new Map<string, string>()
  const generations = new Map<string, number>()
  const inFlight = new Map<string, Promise<boolean>>()

  function resolve(userId: string, assetId: string | null | undefined): Promise<boolean> {
    if (!assetId) {
      urls.delete(userId)
      assets.delete(userId)
      return Promise.resolve(false)
    }
    const requestKey = `${userId}:${assetId}`
    const existing = inFlight.get(requestKey)
    if (existing) return existing
    if (assets.get(userId) === assetId && urls.has(userId)) return Promise.resolve(true)

    const generation = (generations.get(userId) ?? 0) + 1
    generations.set(userId, generation)
    urls.delete(userId)
    assets.set(userId, assetId)
    const request = loadAccessUrl(assetId)
      .then((response) => {
        if (generations.get(userId) !== generation || assets.get(userId) !== assetId) return false
        urls.set(userId, response.url)
        return true
      })
      .catch(() => false)
      .finally(() => inFlight.delete(requestKey))
    inFlight.set(requestKey, request)
    return request
  }

  function reset() {
    generations.forEach((generation, userId) => generations.set(userId, generation + 1))
    urls.clear()
    assets.clear()
    inFlight.clear()
  }

  return {
    resolve,
    url: (userId: string) => urls.get(userId),
    reset,
    cleanup: reset,
  }
}
