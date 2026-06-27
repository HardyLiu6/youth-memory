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
;(global as any).uni = {
  redirectTo: mockRedirectTo,
  switchTab: mockSwitchTab,
  reLaunch: mockReLaunch,
  showToast: vi.fn(),
  getSystemInfoSync: () => ({ statusBarHeight: 0 }),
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

describe('useAuth composable', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
  })

  it('should handle login success with ACTIVE status', async () => {
    const { useAuthStore } = await import('@/stores/auth')
    const { authApi } = await import('@/api')
    const store = useAuthStore()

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

    await store.login({ email: 'test@test.com', password: 'password123456' })

    expect(store.token).toBe('test-token')
    expect(store.account?.accountStatus).toBe('ACTIVE')
    expect(store.isLoggedIn).toBe(true)
    expect(store.isActive).toBe(true)
  })

  it('should handle login failure', async () => {
    const { useAuthStore } = await import('@/stores/auth')
    const { authApi, ApiError } = await import('@/api')
    const store = useAuthStore()

    vi.mocked(authApi.login).mockRejectedValue(
      new ApiError('UNAUTHENTICATED', '邮箱或密码错误', 401),
    )

    await expect(
      store.login({ email: 'wrong@test.com', password: 'wrongpass12345' }),
    ).rejects.toThrow()

    expect(store.token).toBe(null)
    expect(store.account).toBe(null)
  })

  it('should logout and clear token', async () => {
    const { useAuthStore } = await import('@/stores/auth')
    const { authApi } = await import('@/api')
    const store = useAuthStore()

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

    await store.login({ email: 'test@test.com', password: 'password123456' })
    store.logout()

    expect(store.token).toBe(null)
    expect(store.account).toBe(null)
    expect(store.isLoggedIn).toBe(false)
  })
})
