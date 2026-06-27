import { describe, it, expect, vi, beforeEach } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'

// Mock the API module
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
  },
}))

// Mock uni APIs
const mockRedirectTo = vi.fn()
const mockSwitchTab = vi.fn()
const mockReLaunch = vi.fn()
;(globalThis as Record<string, unknown>).uni = {
  redirectTo: mockRedirectTo,
  switchTab: mockSwitchTab,
  reLaunch: mockReLaunch,
  showToast: vi.fn(),
  getSystemInfoSync: () => ({ statusBarHeight: 0 }),
  getStorageSync: () => '',
  setStorageSync: () => {},
  removeStorageSync: () => {},
}

// Mock storage utils
vi.mock('@/utils', () => ({
  getToken: vi.fn(() => null),
  setToken: vi.fn(),
  clearToken: vi.fn(),
  isTokenExpired: vi.fn(() => false),
  getStatusBarHeight: vi.fn(() => 0),
  getNavBarHeight: vi.fn(() => 44),
}))

import { useAuth } from '@/modules/auth/use-auth'
import { authApi, ApiError } from '@/api'
import { useAuthStore } from '@/stores/auth'

describe('useAuth composable', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
  })

  describe('login', () => {
    it('should handle login success with ACTIVE status and redirect to food-map', async () => {
      vi.mocked(authApi.login).mockResolvedValue({
        accessToken: 'test-token',
        expiresAt: '2026-12-31T00:00:00Z',
      })
      vi.mocked(authApi.me).mockResolvedValue({
        userId: 'u1',
        role: 'USER',
        accountStatus: 'ACTIVE',
        capabilities: [],
      })

      const { login, loading, errorMsg } = useAuth()
      const result = await login('Test@Test.com', 'password123456')

      expect(result).toBe(true)
      expect(loading.value).toBe(false)
      expect(errorMsg.value).toBe('')
      expect(mockSwitchTab).toHaveBeenCalledWith({ url: '/pages/food-map/index' })
    })

    it('should handle login success with PENDING status', async () => {
      vi.mocked(authApi.login).mockResolvedValue({
        accessToken: 'test-token',
        expiresAt: '2026-12-31T00:00:00Z',
      })
      vi.mocked(authApi.me).mockResolvedValue({
        userId: 'u1',
        role: 'USER',
        accountStatus: 'PENDING',
        capabilities: [],
      })

      const { login } = useAuth()
      await login('test@test.com', 'password123456')

      expect(mockRedirectTo).toHaveBeenCalledWith({ url: '/pages/auth/pending' })
    })

    it('should handle login success with REJECTED status', async () => {
      vi.mocked(authApi.login).mockResolvedValue({
        accessToken: 'test-token',
        expiresAt: '2026-12-31T00:00:00Z',
      })
      vi.mocked(authApi.me).mockResolvedValue({
        userId: 'u1',
        role: 'USER',
        accountStatus: 'REJECTED',
        capabilities: [],
      })

      const { login } = useAuth()
      await login('test@test.com', 'password123456')

      expect(mockRedirectTo).toHaveBeenCalledWith({ url: '/pages/auth/pending' })
    })

    it('should handle login success with DISABLED status (logout + redirect)', async () => {
      vi.mocked(authApi.login).mockResolvedValue({
        accessToken: 'test-token',
        expiresAt: '2026-12-31T00:00:00Z',
      })
      vi.mocked(authApi.me).mockResolvedValue({
        userId: 'u1',
        role: 'USER',
        accountStatus: 'DISABLED',
        capabilities: [],
      })

      const { login } = useAuth()
      const result = await login('test@test.com', 'password123456')

      expect(result).toBe(true)
      expect(mockRedirectTo).toHaveBeenCalledWith({ url: '/pages/auth/login' })
    })

    it('should handle ACCOUNT_PENDING ApiError', async () => {
      vi.mocked(authApi.login).mockRejectedValue(
        new ApiError('ACCOUNT_PENDING', '账号正在审核中', 403),
      )

      const { login, errorMsg } = useAuth()
      const result = await login('test@test.com', 'password123456')

      expect(result).toBe(false)
      expect(errorMsg.value).toBe('账号正在审核中，请耐心等待管理员审核')
    })

    it('should handle ACCOUNT_DISABLED ApiError', async () => {
      vi.mocked(authApi.login).mockRejectedValue(
        new ApiError('ACCOUNT_DISABLED', '账号已被禁用', 403),
      )

      const { login, errorMsg } = useAuth()
      const result = await login('test@test.com', 'password123456')

      expect(result).toBe(false)
      expect(errorMsg.value).toBe('账号已被禁用，请联系管理员')
    })

    it('should handle generic ApiError', async () => {
      vi.mocked(authApi.login).mockRejectedValue(
        new ApiError('UNAUTHENTICATED', '邮箱或密码错误', 401),
      )

      const { login, errorMsg } = useAuth()
      const result = await login('test@test.com', 'password123456')

      expect(result).toBe(false)
      expect(errorMsg.value).toBe('邮箱或密码错误')
    })

    it('should handle non-ApiError error', async () => {
      vi.mocked(authApi.login).mockRejectedValue(new Error('network error'))

      const { login, errorMsg } = useAuth()
      const result = await login('test@test.com', 'password123456')

      expect(result).toBe(false)
      expect(errorMsg.value).toBe('操作失败，请稍后重试')
    })

    it('should trim and lowercase email', async () => {
      vi.mocked(authApi.login).mockResolvedValue({
        accessToken: 'test-token',
        expiresAt: '2026-12-31T00:00:00Z',
      })
      vi.mocked(authApi.me).mockResolvedValue({
        userId: 'u1',
        role: 'USER',
        accountStatus: 'ACTIVE',
        capabilities: [],
      })

      const { login } = useAuth()
      await login('  Test@Test.COM  ', 'password123456')

      expect(authApi.login).toHaveBeenCalledWith({
        email: 'test@test.com',
        password: 'password123456',
      })
    })

    it('should set loading to true during login and false after', async () => {
      vi.mocked(authApi.login).mockImplementation(
        () => new Promise((resolve) => setTimeout(() => resolve({
          accessToken: 't',
          expiresAt: '2099-01-01T00:00:00Z',
        }), 10)),
      )
      vi.mocked(authApi.me).mockResolvedValue({
        userId: 'u1',
        role: 'USER',
        accountStatus: 'ACTIVE',
        capabilities: [],
      })

      const { login, loading } = useAuth()
      const promise = login('test@test.com', 'password123456')
      expect(loading.value).toBe(true)
      await promise
      expect(loading.value).toBe(false)
    })
  })

  describe('register', () => {
    it('should handle register success and redirect to pending page', async () => {
      vi.mocked(authApi.register).mockResolvedValue(undefined)

      const { register, loading, errorMsg } = useAuth()
      const result = await register({
        realName: '张三',
        email: '  Test@Test.com  ',
        password: 'password123456',
        inviteCode: 'ABC123',
      })

      expect(result).toBe(true)
      expect(loading.value).toBe(false)
      expect(errorMsg.value).toBe('')
      expect(mockRedirectTo).toHaveBeenCalledWith({ url: '/pages/auth/pending' })
      expect(authApi.register).toHaveBeenCalledWith({
        realName: '张三',
        email: 'test@test.com',
        password: 'password123456',
        inviteCode: 'ABC123',
      })
    })

    it('should handle register failure', async () => {
      vi.mocked(authApi.register).mockRejectedValue(
        new ApiError('CONFLICT', '邮箱已注册', 409),
      )

      const { register, errorMsg } = useAuth()
      const result = await register({
        realName: '张三',
        email: 'test@test.com',
        password: 'password123456',
        inviteCode: 'ABC123',
      })

      expect(result).toBe(false)
      expect(errorMsg.value).toBe('邮箱已注册')
    })

    it('should handle register non-ApiError', async () => {
      vi.mocked(authApi.register).mockRejectedValue(new Error('network'))

      const { register, errorMsg } = useAuth()
      const result = await register({
        realName: '张三',
        email: 'test@test.com',
        password: 'password123456',
        inviteCode: 'ABC123',
      })

      expect(result).toBe(false)
      expect(errorMsg.value).toBe('操作失败，请稍后重试')
    })
  })

  describe('logout', () => {
    it('should call authStore.logout and reLaunch', () => {
      const { logout } = useAuth()
      const store = useAuthStore()
      const spy = vi.spyOn(store, 'logout')

      logout()

      expect(spy).toHaveBeenCalled()
      expect(mockReLaunch).toHaveBeenCalledWith({ url: '/pages/index/index' })
    })
  })

  describe('redirectByStatus', () => {
    it('should redirect ACTIVE to food-map', () => {
      const { redirectByStatus } = useAuth()
      mockSwitchTab.mockClear()
      redirectByStatus({ accountStatus: 'ACTIVE' } as never)
      expect(mockSwitchTab).toHaveBeenCalledWith({ url: '/pages/food-map/index' })
    })

    it('should redirect PENDING to pending page', () => {
      const { redirectByStatus } = useAuth()
      mockRedirectTo.mockClear()
      redirectByStatus({ accountStatus: 'PENDING' } as never)
      expect(mockRedirectTo).toHaveBeenCalledWith({ url: '/pages/auth/pending' })
    })

    it('should redirect REJECTED to pending page', () => {
      const { redirectByStatus } = useAuth()
      mockRedirectTo.mockClear()
      redirectByStatus({ accountStatus: 'REJECTED' } as never)
      expect(mockRedirectTo).toHaveBeenCalledWith({ url: '/pages/auth/pending' })
    })

    it('should logout and redirect DISABLED to login', () => {
      const { redirectByStatus } = useAuth()
      mockRedirectTo.mockClear()
      redirectByStatus({ accountStatus: 'DISABLED' } as never)
      expect(mockRedirectTo).toHaveBeenCalledWith({ url: '/pages/auth/login' })
    })
  })
})
