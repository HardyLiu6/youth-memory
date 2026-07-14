import { describe, it, expect, vi, beforeEach } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'

// Mock uni APIs
const mockRedirectTo = vi.fn()
const mockSwitchTab = vi.fn()
const mockReLaunch = vi.fn()
const mockShowToast = vi.fn()
;(globalThis as Record<string, unknown>).uni = {
  redirectTo: mockRedirectTo,
  switchTab: mockSwitchTab,
  reLaunch: mockReLaunch,
  showToast: mockShowToast,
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

vi.mock('@/api', () => ({
  ApiError: class ApiError extends Error {
    code: string
    statusCode: number
    constructor(code: string, message: string, statusCode: number) {
      super(message)
      this.name = 'ApiError'
      this.code = code
      this.statusCode = statusCode
    }
  },
  authApi: {
    login: vi.fn(),
    register: vi.fn(),
    me: vi.fn(),
    reapply: vi.fn(),
    sendVerifyCode: vi.fn(),
  },
}))

import { useAuth } from '@/modules/auth/use-auth'
import { useAuthStore } from '@/stores/auth'
import { authApi } from '@/api'

describe('useAuth composable', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
    vi.mocked(authApi.register).mockResolvedValue(undefined)
    vi.mocked(authApi.sendVerifyCode).mockResolvedValue(undefined)
    vi.mocked(authApi.reapply).mockResolvedValue(undefined)
  })

  describe('login', () => {
    it('should login through auth API, store token, fetch account, and redirect ACTIVE user', async () => {
      vi.mocked(authApi.login).mockResolvedValue({
        accessToken: 'jwt-token',
        expiresAt: '2026-12-31T00:00:00Z',
      })
      vi.mocked(authApi.me).mockResolvedValue({
        userId: 'admin-user-id',
        role: 'ADMIN',
        accountStatus: 'ACTIVE',
        rejectionReason: null,
        capabilities: ['food-map', 'classmates', 'profile', 'admin'],
      })

      const { login, loading, errorMsg } = useAuth()
      const store = useAuthStore()
      const result = await login('admin@example.com', 'admin123456')

      expect(result).toBe(true)
      expect(loading.value).toBe(false)
      expect(errorMsg.value).toBe('')
      expect(authApi.login).toHaveBeenCalledWith({
        email: 'admin@example.com',
        password: 'admin123456',
      })
      expect(authApi.me).toHaveBeenCalled()
      expect(store.token).toBe('jwt-token')
      expect(store.account?.role).toBe('ADMIN')
      expect(mockReLaunch).toHaveBeenCalledWith({ url: '/pages/dashboard/index' })
    })

    it('should show backend login error message', async () => {
      vi.mocked(authApi.login).mockRejectedValue(new Error('邮箱或密码错误'))
      const { login, errorMsg } = useAuth()
      const result = await login('admin@example.com', 'wrong-password')

      expect(result).toBe(false)
      expect(errorMsg.value).toBe('邮箱或密码错误')
    })

    it('should set loading during login', async () => {
      vi.mocked(authApi.login).mockResolvedValue({
        accessToken: 'jwt-token',
        expiresAt: '2026-12-31T00:00:00Z',
      })
      vi.mocked(authApi.me).mockResolvedValue({
        userId: 'u1',
        role: 'USER',
        accountStatus: 'ACTIVE',
        rejectionReason: null,
        capabilities: ['food-map'],
      })
      const { login, loading } = useAuth()
      const promise = login('test@test.com', 'password123456')
      expect(loading.value).toBe(true)
      await promise
      expect(loading.value).toBe(false)
    })
  })

  describe('sendVerifyCode', () => {
    it('should start countdown and show toast', async () => {
      const { sendVerifyCode, codeCountdown } = useAuth()
      const result = await sendVerifyCode({ email: 'test@test.com', purpose: 'REGISTER' })

      expect(result).toBe(true)
      expect(codeCountdown.value).toBeLessThanOrEqual(60)
      expect(codeCountdown.value).toBeGreaterThan(0)
      expect(mockShowToast).toHaveBeenCalled()
    })
  })

  describe('register', () => {
    it('should succeed with mock verify code 123456 and redirect to pending', async () => {
      const { register, loading, errorMsg } = useAuth()
      const result = await register({
        realName: '张三',
        email: 'test@test.com',
        emailVerifyCode: '123456',
        password: 'password123456',
        inviteCode: 'ABC123',
      })

      expect(result).toBe(true)
      expect(loading.value).toBe(false)
      expect(errorMsg.value).toBe('')
      expect(mockRedirectTo).toHaveBeenCalledWith({ url: '/pages/auth/pending' })
    })

    it('should fail with wrong verify code', async () => {
      const { register, errorMsg } = useAuth()
      const result = await register({
        realName: '张三',
        email: 'test@test.com',
        emailVerifyCode: '000000',
        password: 'password123456',
        inviteCode: 'ABC123',
      })

      expect(result).toBe(false)
      expect(errorMsg.value).toBe('邮箱验证码不正确')
    })
  })

  describe('reapply', () => {
    it('should succeed and redirect to pending', async () => {
      const { reapply, errorMsg } = useAuth()
      const result = await reapply({ realName: '林夏' })

      expect(result).toBe(true)
      expect(errorMsg.value).toBe('')
      expect(mockRedirectTo).toHaveBeenCalledWith({ url: '/pages/auth/pending' })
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
      mockReLaunch.mockClear()
      redirectByStatus({ accountStatus: 'ACTIVE' } as never)
      expect(mockReLaunch).toHaveBeenCalledWith({ url: '/pages/dashboard/index' })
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
