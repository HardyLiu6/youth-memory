import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { effectScope } from 'vue'
import type { AccountStatus, CurrentAccount } from '@/types'

const { mockRedirectTo, mockReLaunch, mockShowToast } = vi.hoisted(() => ({
  mockRedirectTo: vi.fn(),
  mockReLaunch: vi.fn(),
  mockShowToast: vi.fn(),
}))
;(globalThis as Record<string, unknown>).uni = {
  redirectTo: mockRedirectTo,
  reLaunch: mockReLaunch,
  showToast: mockShowToast,
  getSystemInfoSync: () => ({ statusBarHeight: 0 }),
  getStorageSync: () => '',
  setStorageSync: () => {},
  removeStorageSync: () => {},
}

vi.mock('@/modules/feedback/use-feedback', () => ({
  ymToast: mockShowToast,
}))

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
    code: number | string
    statusCode: number
    constructor(code: number | string, message: string, statusCode: number) {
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

import { ApiError, authApi } from '@/api'
import { useAuth } from '@/modules/auth/use-auth'
import { useAuthStore } from '@/stores/auth'

function account(accountStatus: AccountStatus, rejectionReason: string | null = null): CurrentAccount {
  return {
    userId: 'u1',
    role: 'USER',
    accountStatus,
    rejectionReason,
    capabilities: accountStatus === 'ACTIVE' ? ['profile'] : [],
  }
}

describe('useAuth composable', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
    vi.mocked(authApi.register).mockResolvedValue(null)
    vi.mocked(authApi.sendVerifyCode).mockResolvedValue(null)
    vi.mocked(authApi.reapply).mockResolvedValue(null)
  })

  afterEach(() => {
    vi.clearAllTimers()
    vi.useRealTimers()
  })

  describe('sendVerifyCode', () => {
    it('normalizes the email, calls the real API, then starts countdown without echoing email', async () => {
      const { sendVerifyCode, codeCountdown } = useAuth()

      const result = await sendVerifyCode({
        email: ' Student@Example.COM ',
        purpose: 'REGISTER',
      })

      expect(result).toBe(true)
      expect(authApi.sendVerifyCode).toHaveBeenCalledWith({
        email: 'student@example.com',
        purpose: 'REGISTER',
      })
      expect(codeCountdown.value).toBe(60)
      expect(mockShowToast).toHaveBeenCalledWith({ title: '验证码已发送', icon: 'none' })
      expect(JSON.stringify(mockShowToast.mock.calls)).not.toContain('student@example.com')
    })

    it('does not start countdown when the API fails', async () => {
      vi.mocked(authApi.sendVerifyCode).mockRejectedValue(
        new ApiError('NETWORK_ERROR', 'student@example.com https://internal.example', 0),
      )
      const { sendVerifyCode, codeCountdown, errorMsg } = useAuth()

      const result = await sendVerifyCode({ email: 'student@example.com', purpose: 'REGISTER' })

      expect(result).toBe(false)
      expect(codeCountdown.value).toBe(0)
      expect(errorMsg.value).toBe('服务暂时不可用，请稍后重试')
      expect(mockShowToast).not.toHaveBeenCalled()
    })

    it('stops and removes the countdown timer when its Vue effect scope is disposed', async () => {
      vi.useFakeTimers()
      const scope = effectScope()
      let auth!: ReturnType<typeof useAuth>
      scope.run(() => {
        auth = useAuth()
      })

      await auth.sendVerifyCode({ email: 'student@example.com', purpose: 'REGISTER' })
      await vi.advanceTimersByTimeAsync(1000)
      expect(auth.codeCountdown.value).toBe(59)
      expect(vi.getTimerCount()).toBe(1)

      scope.stop()
      expect(vi.getTimerCount()).toBe(0)
      await vi.advanceTimersByTimeAsync(5000)
      expect(auth.codeCountdown.value).toBe(59)
    })
  })

  describe('login', () => {
    it('normalizes credentials and redirects an ACTIVE account to dashboard', async () => {
      vi.mocked(authApi.login).mockResolvedValue({
        accessToken: 'jwt-token',
        expiresAt: '2026-12-31T00:00:00Z',
      })
      vi.mocked(authApi.me).mockResolvedValue(account('ACTIVE'))

      const { login } = useAuth()
      const result = await login(' Student@Example.COM ', 'password123456')

      expect(result).toBe(true)
      expect(authApi.login).toHaveBeenCalledWith({
        email: 'student@example.com',
        password: 'password123456',
      })
      expect(mockReLaunch).toHaveBeenCalledWith({ url: '/pages/dashboard/index' })
    })

    it('uses stable copy instead of exposing the backend login message', async () => {
      vi.mocked(authApi.login).mockRejectedValue(
        new ApiError(40101, 'student@example.com token=secret', 401),
      )
      const { login, errorMsg } = useAuth()

      const result = await login('student@example.com', 'wrong-password')

      expect(result).toBe(false)
      expect(errorMsg.value).toBe('邮箱或密码错误')
      expect(errorMsg.value).not.toContain('student@example.com')
    })
  })

  describe('register', () => {
    const payload = {
      realName: '张三',
      nickname: '小张',
      email: ' New.Student@Example.COM ',
      emailVerifyCode: '654321',
      password: 'password123456',
      inviteCode: 'YM-INVITE',
      graduationYear: 2026,
      className: '计算机2班',
      major: '计算机科学',
    }

    it('registers through the store, logs in with method-local credentials, and keeps the PENDING session', async () => {
      vi.mocked(authApi.login).mockResolvedValue({
        accessToken: 'pending-token',
        expiresAt: '2026-12-31T00:00:00Z',
      })
      vi.mocked(authApi.me).mockResolvedValue(account('PENDING'))

      const { register, errorMsg } = useAuth()
      const store = useAuthStore()
      const result = await register(payload)

      expect(result).toBe(true)
      expect(errorMsg.value).toBe('')
      expect(authApi.register).toHaveBeenCalledWith({
        ...payload,
        email: 'new.student@example.com',
      })
      expect(authApi.login).toHaveBeenCalledWith({
        email: 'new.student@example.com',
        password: 'password123456',
      })
      expect(store.token).toBe('pending-token')
      expect(store.account?.accountStatus).toBe('PENDING')
      expect(mockRedirectTo).toHaveBeenCalledWith({
        url: '/pages/auth/index?view=pending',
      })
      expect(JSON.stringify([...mockRedirectTo.mock.calls, ...mockShowToast.mock.calls]))
        .not.toContain('password123456')
    })

    it('treats registration as successful when automatic login fails and sends the user to login once', async () => {
      vi.mocked(authApi.login).mockRejectedValue(
        new ApiError('NETWORK_ERROR', 'https://internal.example token=secret', 0),
      )

      const { register, errorMsg } = useAuth()
      const store = useAuthStore()
      const result = await register(payload)

      expect(result).toBe(true)
      expect(authApi.register).toHaveBeenCalledOnce()
      expect(authApi.login).toHaveBeenCalledOnce()
      expect(store.token).toBeNull()
      expect(store.account).toBeNull()
      expect(errorMsg.value).toBe('申请已提交，请登录查看审核状态')
      expect(mockRedirectTo).toHaveBeenCalledWith({
        url: '/pages/auth/index?view=login&notice=application-submitted',
      })
    })

    it('does not attempt login when registration itself fails', async () => {
      vi.mocked(authApi.register).mockRejectedValue(
        new ApiError(40900, 'invite=YM-INVITE student@example.com', 409),
      )
      const { register, errorMsg } = useAuth()

      const result = await register(payload)

      expect(result).toBe(false)
      expect(authApi.login).not.toHaveBeenCalled()
      expect(errorMsg.value).toBe('注册信息无法使用，请检查后重试')
    })
  })

  describe('reapply', () => {
    it('submits the exact review payload, refreshes the account, and enters pending', async () => {
      const payload = {
        realName: '林夏',
        nickname: null,
        graduationYear: 2026,
        className: null,
        major: '软件工程',
      }
      const store = useAuthStore()
      store.token = 'rejected-token'
      store.account = account('REJECTED', '请补充资料')
      vi.mocked(authApi.me).mockResolvedValue(account('PENDING'))

      const { reapply } = useAuth()
      const result = await reapply(payload)

      expect(result).toBe(true)
      expect(authApi.reapply).toHaveBeenCalledWith(payload)
      expect(authApi.me).toHaveBeenCalledOnce()
      expect(store.account?.accountStatus).toBe('PENDING')
      expect(mockRedirectTo).toHaveBeenCalledWith({
        url: '/pages/auth/index?view=pending',
      })
    })

    it.each([
      ['NETWORK_ERROR', 0],
      [50000, 500],
    ] as const)('keeps submission successful when account refresh fails with %s', async (code, statusCode) => {
      const payload = {
        realName: '林夏',
        nickname: null,
        graduationYear: 2026,
        className: null,
        major: '软件工程',
      }
      const store = useAuthStore()
      store.token = 'rejected-token'
      store.account = account('REJECTED', '旧的审核原因')
      vi.mocked(authApi.me).mockRejectedValue(
        new ApiError(code, 'https://internal.example/auth/me', statusCode),
      )

      const { reapply, errorMsg } = useAuth()
      const result = await reapply(payload)

      expect(result).toBe(true)
      expect(authApi.reapply).toHaveBeenCalledOnce()
      expect(store.token).toBe('rejected-token')
      expect(store.account).toBeNull()
      expect(errorMsg.value).toBe('申请已提交，状态暂未刷新，请稍后刷新')
      expect(mockRedirectTo).toHaveBeenCalledWith({
        url: '/pages/auth/index?view=pending&notice=reapply-refresh-pending',
      })
    })

    it('clears the refresh-pending notice after a later account refresh succeeds', async () => {
      const store = useAuthStore()
      store.token = 'rejected-token'
      store.account = account('REJECTED', '旧的审核原因')
      vi.mocked(authApi.me)
        .mockRejectedValueOnce(new ApiError('NETWORK_ERROR', 'private', 0))
        .mockResolvedValueOnce(account('PENDING'))
      const { reapply, refreshAccount, errorMsg } = useAuth()

      await reapply({
        realName: '林夏',
        nickname: null,
        graduationYear: 2026,
        className: null,
        major: null,
      })
      expect(errorMsg.value).toBe('申请已提交，状态暂未刷新，请稍后刷新')

      expect(await refreshAccount()).toBe(true)
      expect(errorMsg.value).toBe('')
    })

    it('returns false and does not navigate when the reapply request itself fails', async () => {
      const store = useAuthStore()
      store.token = 'rejected-token'
      store.account = account('REJECTED', '请补充资料')
      vi.mocked(authApi.reapply).mockRejectedValue(new ApiError(50000, '内部错误', 500))
      const { reapply } = useAuth()

      const result = await reapply({
        realName: '林夏',
        nickname: null,
        graduationYear: null,
        className: null,
        major: null,
      })

      expect(result).toBe(false)
      expect(authApi.me).not.toHaveBeenCalled()
      expect(store.account?.accountStatus).toBe('REJECTED')
      expect(mockRedirectTo).not.toHaveBeenCalled()
      expect(mockReLaunch).not.toHaveBeenCalled()
    })
  })

  describe('refreshAccount', () => {
    it('enters dashboard when a pending account becomes ACTIVE', async () => {
      const store = useAuthStore()
      store.token = 'pending-token'
      store.account = account('PENDING')
      vi.mocked(authApi.me).mockResolvedValue(account('ACTIVE'))
      const { refreshAccount } = useAuth()

      const result = await refreshAccount()

      expect(result).toBe(true)
      expect(mockReLaunch).toHaveBeenCalledWith({ url: '/pages/dashboard/index' })
    })

    it('stays on the current pending view when the status is still PENDING', async () => {
      const store = useAuthStore()
      store.token = 'pending-token'
      store.account = account('PENDING')
      vi.mocked(authApi.me).mockResolvedValue(account('PENDING'))
      const { refreshAccount } = useAuth()

      const result = await refreshAccount()

      expect(result).toBe(true)
      expect(store.account?.accountStatus).toBe('PENDING')
      expect(mockRedirectTo).not.toHaveBeenCalled()
      expect(mockReLaunch).not.toHaveBeenCalled()
    })

    it('enters the rejected view when the refreshed account is REJECTED', async () => {
      const store = useAuthStore()
      store.token = 'pending-token'
      store.account = account('PENDING')
      vi.mocked(authApi.me).mockResolvedValue(account('REJECTED', '请补充班级'))
      const { refreshAccount } = useAuth()

      const result = await refreshAccount()

      expect(result).toBe(true)
      expect(mockRedirectTo).toHaveBeenCalledWith({
        url: '/pages/auth/index?view=rejected',
      })
    })

    it('does not fabricate account status when no token exists', async () => {
      const { refreshAccount } = useAuth()

      const result = await refreshAccount()

      expect(result).toBe(false)
      expect(authApi.me).not.toHaveBeenCalled()
      expect(mockRedirectTo).not.toHaveBeenCalled()
      expect(mockReLaunch).not.toHaveBeenCalled()
    })

    it('clears a disabled session and enters the disabled view on 40301', async () => {
      const store = useAuthStore()
      store.token = 'pending-token'
      store.account = account('PENDING')
      vi.mocked(authApi.me).mockRejectedValue(new ApiError(40301, 'disabled', 403))
      const { refreshAccount } = useAuth()

      const result = await refreshAccount()

      expect(result).toBe(false)
      expect(store.token).toBeNull()
      expect(store.account).toBeNull()
      expect(mockReLaunch).toHaveBeenCalledWith({
        url: '/pages/auth/index?view=disabled',
      })
    })
  })

  describe('account status routing', () => {
    it('routes ACTIVE to dashboard', () => {
      const { redirectByStatus } = useAuth()
      redirectByStatus(account('ACTIVE'))
      expect(mockReLaunch).toHaveBeenCalledWith({ url: '/pages/dashboard/index' })
    })

    it.each([
      ['PENDING', '/pages/auth/index?view=pending'],
      ['REJECTED', '/pages/auth/index?view=rejected'],
    ] as const)('routes %s to its auth state view', (status, url) => {
      const { redirectByStatus } = useAuth()
      redirectByStatus(account(status))
      expect(mockRedirectTo).toHaveBeenCalledWith({ url })
    })

    it.each(['DISABLED', 'DELETED'] as const)('clears %s sessions and enters the unavailable view', (status) => {
      const store = useAuthStore()
      store.token = 'invalid-token'
      store.account = account(status)
      const { redirectByStatus, errorMsg } = useAuth()

      redirectByStatus(store.account)

      expect(store.token).toBeNull()
      expect(store.account).toBeNull()
      expect(errorMsg.value).toBe('账号当前不可用，请联系管理员')
      expect(mockReLaunch).toHaveBeenCalledWith({
        url: '/pages/auth/index?view=disabled',
      })
    })
  })

  it('logs out to the public home page', () => {
    const store = useAuthStore()
    const spy = vi.spyOn(store, 'logout')
    const { logout } = useAuth()

    logout()

    expect(spy).toHaveBeenCalled()
    expect(mockReLaunch).toHaveBeenCalledWith({ url: '/pages/index/index' })
  })
})
