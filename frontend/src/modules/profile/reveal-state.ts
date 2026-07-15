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

  function show(key: RevealKey, response: ContactRevealResponse) {
    clearTimer(key)
    errors.delete(key)
    const seconds = Math.min(Math.max(Math.trunc(response.displaySeconds), 0), 60)
    if (seconds === 0) {
      clear(key)
      return
    }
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
  }

  async function reveal(
    key: RevealKey,
    request: () => Promise<ContactRevealResponse>,
  ): Promise<boolean> {
    const generation = (generations.get(key) ?? 0) + 1
    generations.set(key, generation)
    errors.delete(key)
    try {
      const response = await request()
      if (generations.get(key) !== generation) return false
      show(key, response)
      return true
    } catch {
      if (generations.get(key) === generation) {
        errors.set(key, '暂时无法查看，请稍后重试')
      }
      return false
    }
  }

  function cleanup() {
    generations.forEach((generation, key) => generations.set(key, generation + 1))
    timers.forEach((timer) => clearInterval(timer))
    timers.clear()
    values.clear()
    remainingSeconds.clear()
    errors.clear()
  }

  return {
    show,
    reveal,
    value: (key: RevealKey) => values.get(key),
    remaining: (key: RevealKey) => remainingSeconds.get(key) ?? 0,
    error: (key: RevealKey) => errors.get(key) ?? '',
    cleanup,
  }
}
