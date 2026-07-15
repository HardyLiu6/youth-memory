import { reactive } from 'vue'
import type { ContactRevealResponse, ContactType } from '@/types'

export type RevealKey = `${string}:${ContactType}`

export function createRevealKey(userId: string, contactType: ContactType): RevealKey {
  return `${userId}:${contactType}`
}

export function createRevealState() {
  const values = reactive(new Map<RevealKey, string>())
  const remainingSeconds = reactive(new Map<RevealKey, number>())
  const errors = reactive(new Map<RevealKey, string>())
  const timers = new Map<RevealKey, ReturnType<typeof setInterval>>()
  const generations = new Map<RevealKey, number>()
  const inFlight = new Map<RevealKey, Promise<boolean>>()

  function clearTimer(key: RevealKey) {
    const timer = timers.get(key)
    if (timer !== undefined) clearInterval(timer)
    timers.delete(key)
  }

  function clear(key: RevealKey) {
    clearTimer(key)
    values.delete(key)
    remainingSeconds.delete(key)
  }

  function show(
    key: RevealKey,
    expectedType: ContactType,
    response: ContactRevealResponse,
  ): boolean {
    clear(key)
    if (response.contactType !== expectedType) {
      errors.set(key, '联系方式响应校验失败，请稍后重试')
      return false
    }
    if (typeof response.value !== 'string' || response.value.trim().length === 0) {
      errors.set(key, '联系方式响应校验失败，请稍后重试')
      return false
    }
    const rawSeconds = response.displaySeconds
    if (!Number.isFinite(rawSeconds) || rawSeconds <= 0) {
      errors.set(key, '联系方式展示时长无效，请稍后重试')
      return false
    }
    const seconds = Math.min(Math.trunc(rawSeconds), 60)
    errors.delete(key)
    values.set(key, response.value)
    remainingSeconds.set(key, seconds)
    const startedAt = Date.now()
    const timer = setInterval(() => {
      const elapsed = Math.floor((Date.now() - startedAt) / 1_000)
      const remaining = Math.max(0, seconds - elapsed)
      if (remaining === 0) clear(key)
      else remainingSeconds.set(key, remaining)
    }, 1_000)
    timers.set(key, timer)
    return true
  }

  function reveal(
    key: RevealKey,
    expectedType: ContactType,
    request: () => Promise<ContactRevealResponse>,
  ): Promise<boolean> {
    const existing = inFlight.get(key)
    if (existing) return existing
    const generation = (generations.get(key) ?? 0) + 1
    generations.set(key, generation)
    errors.delete(key)
    let operation: Promise<boolean>
    operation = request()
      .then((response) => {
        if (generations.get(key) !== generation) return false
        return show(key, expectedType, response)
      })
      .catch(() => {
        if (generations.get(key) === generation) {
          errors.set(key, '暂时无法查看，请稍后重试')
        }
        return false
      })
      .finally(() => {
        if (inFlight.get(key) === operation) inFlight.delete(key)
      })
    inFlight.set(key, operation)
    return operation
  }

  function cleanup() {
    generations.forEach((generation, key) => generations.set(key, generation + 1))
    timers.forEach((timer) => clearInterval(timer))
    timers.clear()
    inFlight.clear()
    values.clear()
    remainingSeconds.clear()
    errors.clear()
  }

  function clearSensitiveKey(key: RevealKey) {
    generations.set(key, (generations.get(key) ?? 0) + 1)
    clearTimer(key)
    inFlight.delete(key)
    values.delete(key)
    remainingSeconds.delete(key)
    errors.delete(key)
  }

  function reconcileUsers(activeUserIds: Iterable<string>) {
    const active = new Set(activeUserIds)
    const keys = new Set<RevealKey>([
      ...values.keys(),
      ...remainingSeconds.keys(),
      ...errors.keys(),
      ...timers.keys(),
      ...generations.keys(),
      ...inFlight.keys(),
    ])
    keys.forEach((key) => {
      const separator = key.lastIndexOf(':')
      const userId = separator >= 0 ? key.slice(0, separator) : key
      if (!active.has(userId)) clearSensitiveKey(key)
    })
  }

  return {
    show,
    reveal,
    value: (key: RevealKey) => values.get(key),
    remaining: (key: RevealKey) => remainingSeconds.get(key) ?? 0,
    error: (key: RevealKey) => errors.get(key) ?? '',
    loading: (key: RevealKey) => inFlight.has(key),
    reconcileUsers,
    cleanup,
  }
}
