import { describe, it, expect, vi, beforeEach } from 'vitest'

// Mock the request module
vi.mock('./request', () => ({
  http: {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
  },
}))

// Mock storage utils
vi.mock('@/utils', () => ({
  getToken: vi.fn(() => 'fake-token'),
  setToken: vi.fn(),
  clearToken: vi.fn(),
  isTokenExpired: vi.fn(() => false),
}))

// Mock uni
;(globalThis as Record<string, unknown>).uni = {
  getStorageSync: () => '',
  setStorageSync: () => {},
  removeStorageSync: () => {},
  getSystemInfoSync: () => ({ statusBarHeight: 0 }),
}

import { authApi } from '@/api/auth'
import { http } from './request'

describe('authApi', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('register', () => {
    it('should call POST /auth/register without auth header', async () => {
      vi.mocked(http.post).mockResolvedValue(undefined as never)
      const payload = {
        realName: '张三',
        email: 'test@test.com',
        password: 'password123456',
        inviteCode: 'ABC123',
      } as never

      await authApi.register(payload)

      expect(http.post).toHaveBeenCalledWith('/auth/register', payload, false)
    })
  })

  describe('login', () => {
    it('should call POST /auth/login without auth header', async () => {
      const mockResult = { accessToken: 'token', expiresAt: '2099-01-01' } as never
      vi.mocked(http.post).mockResolvedValue(mockResult)
      const payload = { email: 'test@test.com', password: 'password123456' } as never

      const result = await authApi.login(payload)

      expect(http.post).toHaveBeenCalledWith('/auth/login', payload, false)
      expect(result).toEqual(mockResult)
    })
  })

  describe('me', () => {
    it('should call GET /auth/me with auth header', async () => {
      const mockAccount = { userId: 'u1', role: 'USER', accountStatus: 'ACTIVE' } as never
      vi.mocked(http.get).mockResolvedValue(mockAccount)

      const result = await authApi.me()

      expect(http.get).toHaveBeenCalledWith('/auth/me')
      expect(result).toEqual(mockAccount)
    })
  })

  describe('reapply', () => {
    it('should call POST /auth/reapply with payload', async () => {
      vi.mocked(http.post).mockResolvedValue(undefined as never)
      const payload = { realName: '李四' } as never

      await authApi.reapply(payload)

      expect(http.post).toHaveBeenCalledWith('/auth/reapply', payload)
    })
  })
})
