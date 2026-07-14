import { describe, it, expect, vi, beforeEach } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'

vi.mock('@/api', () => ({
  ApiError: class ApiError extends Error {
    code: string
    statusCode: number
    constructor(code: string, message: string, statusCode: number) {
      super(message)
      this.code = code
      this.statusCode = statusCode
    }
  },
  authApi: {
    login: vi.fn(),
    register: vi.fn(),
    me: vi.fn(),
    reapply: vi.fn(),
  },
  http: {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
}))

vi.mock('@/utils', () => ({
  getToken: vi.fn(() => null),
  setToken: vi.fn(),
  clearToken: vi.fn(),
  isTokenExpired: vi.fn(() => false),
  getStatusBarHeight: vi.fn(() => 0),
  getNavBarHeight: vi.fn(() => 44),
}))

;(globalThis as any).uni = {
  getStorageSync: vi.fn(() => ''),
  setStorageSync: vi.fn(),
  removeStorageSync: vi.fn(),
  getSystemInfoSync: () => ({ statusBarHeight: 0 }),
  redirectTo: vi.fn(),
  switchTab: vi.fn(),
  reLaunch: vi.fn(),
  showToast: vi.fn(),
}

import { useAuthStore } from '@/stores/auth'
import { authApi, ApiError } from '@/api'
import { getToken, setToken, clearToken, isTokenExpired } from '@/utils'

describe('useAuthStore', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
    vi.mocked(getToken).mockReturnValue(null)
    vi.mocked(isTokenExpired).mockReturnValue(false)
  })

  describe('initial state', () => {
    it('should have null token when no stored token', () => {
      const store = useAuthStore()
      expect(store.token).toBeNull()
      expect(store.account).toBeNull()
      expect(store.isLoggedIn).toBe(false)
      expect(store.isActive).toBe(false)
      expect(store.isAdmin).toBe(false)
    })

    it('should be logged in when token exists and not expired', () => {
      vi.mocked(getToken).mockReturnValue('stored-token')
      vi.mocked(isTokenExpired).mockReturnValue(false)
      const store = useAuthStore()
      expect(store.token).toBe('stored-token')
      expect(store.isLoggedIn).toBe(true)
    })

    it('should not be logged in when token is expired', () => {
      vi.mocked(getToken).mockReturnValue('expired-token')
      vi.mocked(isTokenExpired).mockReturnValue(true)
      const store = useAuthStore()
      expect(store.isLoggedIn).toBe(false)
    })
  })

  describe('login', () => {
    it('should set token and fetch account on success', async () => {
      vi.mocked(authApi.login).mockResolvedValue({
        accessToken: 'new-token',
        expiresAt: '2026-12-31T00:00:00Z',
      })
      vi.mocked(authApi.me).mockResolvedValue({
        userId: 'u1',
        role: 'USER',
        accountStatus: 'ACTIVE',
        rejectionReason: null,
        capabilities: [],
      })

      const store = useAuthStore()
      await store.login({ email: 'test@test.com', password: 'password123456' })

      expect(store.token).toBe('new-token')
      expect(store.account?.userId).toBe('u1')
      expect(store.account?.accountStatus).toBe('ACTIVE')
      expect(setToken).toHaveBeenCalledWith('new-token', '2026-12-31T00:00:00Z')
      expect(store.isLoggedIn).toBe(true)
      expect(store.isActive).toBe(true)
      expect(store.isAdmin).toBe(false)
    })

    it('should be admin when role is ADMIN', async () => {
      vi.mocked(authApi.login).mockResolvedValue({
        accessToken: 'admin-token',
        expiresAt: '2026-12-31T00:00:00Z',
      })
      vi.mocked(authApi.me).mockResolvedValue({
        userId: 'admin1',
        role: 'ADMIN',
        accountStatus: 'ACTIVE',
        rejectionReason: null,
        capabilities: [],
      })

      const store = useAuthStore()
      await store.login({ email: 'admin@test.com', password: 'password123456' })

      expect(store.isAdmin).toBe(true)
    })

    it('should not be active when account status is PENDING', async () => {
      vi.mocked(authApi.login).mockResolvedValue({
        accessToken: 'pending-token',
        expiresAt: '2026-12-31T00:00:00Z',
      })
      vi.mocked(authApi.me).mockResolvedValue({
        userId: 'u2',
        role: 'USER',
        accountStatus: 'PENDING',
        rejectionReason: null,
        capabilities: [],
      })

      const store = useAuthStore()
      await store.login({ email: 'pending@test.com', password: 'password123456' })

      expect(store.isActive).toBe(false)
    })

    it('should throw on login failure', async () => {
      vi.mocked(authApi.login).mockRejectedValue(
        new ApiError(40100, '邮箱或密码错误', 401),
      )

      const store = useAuthStore()
      await expect(
        store.login({ email: 'wrong@test.com', password: 'wrongpass12345' }),
      ).rejects.toThrow('邮箱或密码错误')

      expect(store.token).toBeNull()
      expect(store.account).toBeNull()
    })
  })

  describe('register', () => {
    it('should call authApi.register with payload', async () => {
      vi.mocked(authApi.register).mockResolvedValue(undefined)
      const payload = {
        realName: '张三',
        email: 'test@test.com',
        emailVerifyCode: '123456',
        password: 'password123456',
        inviteCode: 'ABC123',
      }
      const store = useAuthStore()
      await store.register(payload)
      expect(authApi.register).toHaveBeenCalledWith(payload)
    })
  })

  describe('fetchAccount', () => {
    it('should not fetch when no token', async () => {
      vi.mocked(getToken).mockReturnValue(null)
      const store = useAuthStore()
      await store.fetchAccount()
      expect(authApi.me).not.toHaveBeenCalled()
    })

    it('should fetch account when token exists', async () => {
      vi.mocked(getToken).mockReturnValue('token')
      vi.mocked(authApi.me).mockResolvedValue({
        userId: 'u1',
        role: 'USER',
        accountStatus: 'ACTIVE',
        rejectionReason: null,
        capabilities: [],
      })
      const store = useAuthStore()
      store.token = 'token'
      await store.fetchAccount()
      expect(authApi.me).toHaveBeenCalled()
      expect(store.account?.userId).toBe('u1')
    })
  })

  describe('logout', () => {
    it('should clear token and account', async () => {
      vi.mocked(authApi.login).mockResolvedValue({
        accessToken: 'token',
        expiresAt: '2026-12-31T00:00:00Z',
      })
      vi.mocked(authApi.me).mockResolvedValue({
        userId: 'u1',
        role: 'USER',
        accountStatus: 'ACTIVE',
        rejectionReason: null,
        capabilities: [],
      })

      const store = useAuthStore()
      await store.login({ email: 'test@test.com', password: 'password123456' })
      store.logout()

      expect(store.token).toBeNull()
      expect(store.account).toBeNull()
      expect(store.isLoggedIn).toBe(false)
      expect(clearToken).toHaveBeenCalled()
    })
  })
})
