import { describe, it, expect, beforeEach } from 'vitest'
import { getToken, setToken, clearToken, isTokenExpired } from '@/utils'

describe('token storage', () => {
  beforeEach(() => {
    clearToken()
  })

  it('存取访问令牌', () => {
    setToken('abc', '2099-01-01T00:00:00Z')
    expect(getToken()).toBe('abc')
  })

  it('清除令牌后读取为 null', () => {
    setToken('abc')
    clearToken()
    expect(getToken()).toBeNull()
  })

  it('未过期返回 false', () => {
    setToken('abc', '2099-01-01T00:00:00Z')
    expect(isTokenExpired()).toBe(false)
  })

  it('已过期返回 true', () => {
    setToken('abc', '2000-01-01T00:00:00Z')
    expect(isTokenExpired()).toBe(true)
  })

  it('未记录过期时间时返回 false', () => {
    setToken('abc')
    expect(isTokenExpired()).toBe(false)
  })
})
