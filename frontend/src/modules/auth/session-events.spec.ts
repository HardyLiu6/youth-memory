import { describe, expect, it, vi } from 'vitest'
import {
  publishSessionInvalidation,
  subscribeSessionInvalidation,
} from './session-events'

describe('session invalidation events', () => {
  it('keeps the request token in memory only while notifying active listeners', () => {
    const listener = vi.fn()
    const unsubscribe = subscribeSessionInvalidation(listener)

    publishSessionInvalidation({ code: 40301, token: 'request-token' })
    unsubscribe()

    expect(listener).toHaveBeenCalledOnce()
    const [event] = listener.mock.calls[0]
    expect(event.code).toBe(40301)
    expect(event.token === 'request-token').toBe(true)
  })
})
