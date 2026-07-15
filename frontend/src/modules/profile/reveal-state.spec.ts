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

    state.show(first, { contactType: 'WECHAT', value: 'alice', displaySeconds: 5 })
    state.show(second, { contactType: 'WECHAT', value: 'bob', displaySeconds: 5 })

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
    state.show(key, { contactType: 'PHONE', value: 'secret', displaySeconds: seconds })

    vi.advanceTimersByTime(beforeMs)
    expect(state.value(key)).toBe(beforeValue)
    expect(state.remaining(key)).toBe(remaining)
    vi.advanceTimersByTime(seconds === 0 ? 0 : 1)
    expect(state.value(key)).toBe(afterValue)
  })

  it('resets the same key timer on repeated show', () => {
    const state = createRevealState()
    const key = createRevealKey('u1', 'QQ')
    state.show(key, { contactType: 'QQ', value: 'old', displaySeconds: 5 })
    vi.advanceTimersByTime(4_000)
    state.show(key, { contactType: 'QQ', value: 'new', displaySeconds: 5 })
    vi.advanceTimersByTime(4_000)
    expect(state.value(key)).toBe('new')
    vi.advanceTimersByTime(1_000)
    expect(state.value(key)).toBeUndefined()
  })

  it('clears all plaintext and timers on cleanup', () => {
    const state = createRevealState()
    const key = createRevealKey('u1', 'EMAIL')
    state.show(key, { contactType: 'EMAIL', value: 'private@example.test', displaySeconds: 60 })
    state.cleanup()

    expect(state.value(key)).toBeUndefined()
    expect(state.remaining(key)).toBe(0)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('ignores an older reveal response for the same key and never derives from a mask', async () => {
    const state = createRevealState()
    const key = createRevealKey('u1', 'WECHAT')
    let resolveOld!: (value: { contactType: 'WECHAT'; value: string; displaySeconds: number }) => void
    const oldRequest = state.reveal(key, () => new Promise((resolve) => { resolveOld = resolve }))
    await state.reveal(key, async () => ({ contactType: 'WECHAT', value: 'api-new', displaySeconds: 5 }))
    resolveOld({ contactType: 'WECHAT', value: 'api-old', displaySeconds: 5 })
    await oldRequest

    expect(state.value(key)).toBe('api-new')

    await expect(state.reveal(key, async () => { throw new Error('network') })).resolves.toBe(false)
    expect(state.value(key)).toBe('api-new')
    expect(state.error(key)).toBe('暂时无法查看，请稍后重试')
  })
})
