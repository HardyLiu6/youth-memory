import { reactive } from 'vue'
import type { MediaAccessUrlResponse } from '@/types'

type AccessUrlLoader = (assetId: string) => Promise<MediaAccessUrlResponse>

/** 管理私有头像短时 URL；所有 URL、请求与过期状态仅驻留内存。 */
export function createAvatarResolver(loadAccessUrl: AccessUrlLoader) {
  const urls = reactive(new Map<string, string>())
  const assets = new Map<string, string>()
  const generations = new Map<string, number>()
  const inFlight = new Map<string, Promise<boolean>>()
  const expiryTimers = new Map<string, ReturnType<typeof setTimeout>>()
  const inFlightUsers = new Map<string, string>()

  function safeAccessUrl(value: unknown): value is string {
    if (typeof value !== 'string' || value.trim().length === 0) return false
    try {
      const parsed = new URL(value)
      return (parsed.protocol === 'http:' || parsed.protocol === 'https:')
        && Boolean(parsed.hostname)
        && !parsed.username
        && !parsed.password
    } catch {
      return false
    }
  }

  function requestKey(userId: string, assetId: string) {
    return `${userId}:${assetId}`
  }

  function clearExpiry(userId: string) {
    const timer = expiryTimers.get(userId)
    if (timer !== undefined) clearTimeout(timer)
    expiryTimers.delete(userId)
  }

  function resolve(userId: string, assetId: string | null | undefined): Promise<boolean> {
    if (!assetId) {
      clearUser(userId)
      return Promise.resolve(false)
    }

    const key = requestKey(userId, assetId)
    const existing = inFlight.get(key)
    if (assets.get(userId) === assetId && existing) return existing
    if (assets.get(userId) === assetId && urls.has(userId)) return Promise.resolve(true)

    const generation = (generations.get(userId) ?? 0) + 1
    generations.set(userId, generation)
    clearExpiry(userId)
    urls.delete(userId)
    assets.set(userId, assetId)

    let operation: Promise<boolean>
    operation = loadAccessUrl(assetId)
      .then((response) => {
        if (generations.get(userId) !== generation || assets.get(userId) !== assetId) return false
        if (!safeAccessUrl(response.url)) return false
        if (!Number.isFinite(response.expiresInSeconds) || response.expiresInSeconds <= 0) return false
        urls.set(userId, response.url)
        const expiresInSeconds = Math.min(300, Math.trunc(response.expiresInSeconds))
        const expiresInMs = Math.max(1, expiresInSeconds * 1_000)
        const timer = setTimeout(() => {
          if (generations.get(userId) !== generation || assets.get(userId) !== assetId) return
          expiryTimers.delete(userId)
          urls.delete(userId)
          void resolve(userId, assetId)
        }, expiresInMs)
        expiryTimers.set(userId, timer)
        return true
      })
      .catch(() => false)
      .finally(() => {
        if (inFlight.get(key) === operation) {
          inFlight.delete(key)
          inFlightUsers.delete(key)
        }
      })
    inFlight.set(key, operation)
    inFlightUsers.set(key, userId)
    return operation
  }

  function clearUser(userId: string) {
    generations.set(userId, (generations.get(userId) ?? 0) + 1)
    clearExpiry(userId)
    urls.delete(userId)
    assets.delete(userId)
    inFlightUsers.forEach((owner, key) => {
      if (owner !== userId) return
      inFlight.delete(key)
      inFlightUsers.delete(key)
    })
  }

  function reconcileUsers(activeUserIds: Iterable<string>) {
    const active = new Set(activeUserIds)
    const knownUsers = new Set<string>([
      ...urls.keys(),
      ...assets.keys(),
      ...generations.keys(),
      ...expiryTimers.keys(),
      ...inFlightUsers.values(),
    ])
    knownUsers.forEach((userId) => {
      if (!active.has(userId)) clearUser(userId)
    })
  }

  function reset() {
    generations.forEach((generation, userId) => generations.set(userId, generation + 1))
    expiryTimers.forEach((timer) => clearTimeout(timer))
    expiryTimers.clear()
    urls.clear()
    assets.clear()
    inFlight.clear()
    inFlightUsers.clear()
  }

  return {
    resolve,
    url: (userId: string) => urls.get(userId),
    reset,
    reconcileUsers,
    cleanup: reset,
  }
}
