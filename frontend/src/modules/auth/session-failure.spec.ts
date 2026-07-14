import { describe, expect, it } from 'vitest'
import { ApiError } from '@/api'
import { getInvalidSessionView } from './session-failure'

describe('getInvalidSessionView', () => {
  it('maps disabled and expired sessions to stable auth views', () => {
    expect(getInvalidSessionView(new ApiError(40301, 'disabled', 403))).toBe('disabled')
    expect(getInvalidSessionView(new ApiError(40100, 'expired', 401))).toBe('login')
  })

  it('does not invalidate recoverable failures', () => {
    expect(getInvalidSessionView(new ApiError('NETWORK_ERROR', 'offline', 0))).toBeNull()
    expect(getInvalidSessionView(new Error('unknown'))).toBeNull()
  })
})
