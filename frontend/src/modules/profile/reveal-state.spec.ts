import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createRevealKey, createRevealState } from './reveal-state'

describe('createRevealState', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => vi.useRealTimers())

  it('isolates plaintext by user and contact type', () => {
    const state = createRevealState()
    const first = createRevealKey('u1', 'WECHAT')
    const second = createRevealKey('u2', 'WECHAT')

    state.show(first, 'WECHAT', { contactType: 'WECHAT', value: 'alice', displaySeconds: 5 })
    state.show(second, 'WECHAT', { contactType: 'WECHAT', value: 'bob', displaySeconds: 5 })

    expect(state.value(first)).toBe('alice')
    expect(state.value(second)).toBe('bob')
  })

  it.each([
    [5, 4_999, 'secret', 1, undefined],
    [99, 59_999, 'secret', 1, undefined],
    [0, 0, undefined, 0, undefined],
  ])('expires displaySeconds=%s at the bounded duration', (seconds, beforeMs, beforeValue, remaining, afterValue) => {
    const state = createRevealState()
    const key = createRevealKey('u1', 'PHONE')
    state.show(key, 'PHONE', { contactType: 'PHONE', value: 'secret', displaySeconds: seconds })

    vi.advanceTimersByTime(beforeMs)
    expect(state.value(key)).toBe(beforeValue)
    expect(state.remaining(key)).toBe(remaining)
    vi.advanceTimersByTime(seconds === 0 ? 0 : 1)
    expect(state.value(key)).toBe(afterValue)
  })

  it('resets the same key timer on repeated show', () => {
    const state = createRevealState()
    const key = createRevealKey('u1', 'QQ')
    state.show(key, 'QQ', { contactType: 'QQ', value: 'old', displaySeconds: 5 })
    vi.advanceTimersByTime(4_000)
    state.show(key, 'QQ', { contactType: 'QQ', value: 'new', displaySeconds: 5 })
    vi.advanceTimersByTime(4_000)
    expect(state.value(key)).toBe('new')
    vi.advanceTimersByTime(1_000)
    expect(state.value(key)).toBeUndefined()
  })

  it('clears all plaintext and timers on cleanup', () => {
    const state = createRevealState()
    const key = createRevealKey('u1', 'EMAIL')
    state.show(key, 'EMAIL', { contactType: 'EMAIL', value: 'private@example.test', displaySeconds: 60 })
    state.cleanup()

    expect(state.value(key)).toBeUndefined()
    expect(state.remaining(key)).toBe(0)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('ignores an older reveal response for the same key and never derives from a mask', async () => {
    const state = createRevealState()
    const key = createRevealKey('u1', 'WECHAT')
    let resolveOld!: (value: { contactType: 'WECHAT'; value: string; displaySeconds: number }) => void
    const oldRequest = state.reveal(key, 'WECHAT', () => new Promise((resolve) => { resolveOld = resolve }))
    const duplicate = state.reveal(key, 'WECHAT', async () => ({ contactType: 'WECHAT', value: 'ignored', displaySeconds: 5 }))
    resolveOld({ contactType: 'WECHAT', value: 'api-old', displaySeconds: 5 })
    await Promise.all([oldRequest, duplicate])

    expect(state.value(key)).toBe('api-old')

    await expect(state.reveal(key, 'WECHAT', async () => { throw new Error('network') })).resolves.toBe(false)
    expect(state.value(key)).toBe('api-old')
    expect(state.error(key)).toBe('暂时无法查看，请稍后重试')
  })

  it.each([Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, -1, 0, undefined])(
    'never stores plaintext for invalid displaySeconds=%s',
    (displaySeconds) => {
      const state = createRevealState()
      const key = createRevealKey('u1', 'PHONE')
      const shown = state.show(key, 'PHONE', {
        contactType: 'PHONE',
        value: 'must-not-persist',
        displaySeconds,
      } as never)
      expect(shown).toBe(false)
      expect(state.value(key)).toBeUndefined()
      expect(state.error(key)).toBe('联系方式展示时长无效，请稍后重试')
    },
  )

  it('rejects a mismatched response type and deduplicates an in-flight audit request', async () => {
    const state = createRevealState()
    const key = createRevealKey('u1', 'WECHAT')
    const loader = vi.fn(async () => ({ contactType: 'QQ' as const, value: 'wrong-secret', displaySeconds: 5 }))
    const first = state.reveal(key, 'WECHAT', loader)
    const second = state.reveal(key, 'WECHAT', loader)
    expect(first).toBe(second)
    await expect(first).resolves.toBe(false)
    expect(loader).toHaveBeenCalledTimes(1)
    expect(state.value(key)).toBeUndefined()
    expect(state.error(key)).toBe('联系方式响应校验失败，请稍后重试')
    expect(state.loading(key)).toBe(false)
  })

  it('invalidates an in-flight response during cleanup', async () => {
    const state = createRevealState()
    const key = createRevealKey('u1', 'QQ')
    let finish!: (value: { contactType: 'QQ'; value: string; displaySeconds: number }) => void
    const request = state.reveal(key, 'QQ', () => new Promise((resolve) => { finish = resolve }))
    expect(state.loading(key)).toBe(true)
    state.cleanup()
    finish({ contactType: 'QQ', value: 'late-secret', displaySeconds: 5 })
    await request
    expect(state.value(key)).toBeUndefined()
    expect(state.loading(key)).toBe(false)
  })

  it.each(['', '   ', null, undefined])('rejects an empty reveal value %s', (value) => {
    const state = createRevealState()
    const key = createRevealKey('u1', 'WECHAT')
    expect(state.show(key, 'WECHAT', {
      contactType: 'WECHAT', value, displaySeconds: 60,
    } as never)).toBe(false)
    expect(state.value(key)).toBeUndefined()
    expect(state.error(key)).toBeTruthy()
  })

  it('reconciles absent users and prevents late plaintext from returning', async () => {
    const state = createRevealState()
    const retained = createRevealKey('u2', 'EMAIL')
    const removed = createRevealKey('u1', 'WECHAT')
    state.show(retained, 'EMAIL', { contactType: 'EMAIL', value: 'keep@test.dev', displaySeconds: 60 })
    let finish!: (value: any) => void
    const pending = state.reveal(removed, 'WECHAT', () => new Promise((resolve) => { finish = resolve }))
    state.reconcileUsers(['u2'])
    finish({ contactType: 'WECHAT', value: 'late-secret', displaySeconds: 60 })
    await pending
    expect(state.value(removed)).toBeUndefined()
    expect(state.value(retained)).toBe('keep@test.dev')
    expect(state.loading(removed)).toBe(false)
  })
})
