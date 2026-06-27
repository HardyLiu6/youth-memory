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
  userApi: {
    getMyProfile: vi.fn(),
    updateMyProfile: vi.fn(),
    listDirectory: vi.fn(),
    getDetail: vi.fn(),
    revealContact: vi.fn(),
  },
}))

// Mock storage utils
vi.mock('@/utils', () => ({
  getToken: vi.fn(() => null),
  setToken: vi.fn(),
  clearToken: vi.fn(),
  isTokenExpired: vi.fn(() => false),
  getStatusBarHeight: vi.fn(() => 0),
  getNavBarHeight: vi.fn(() => 44),
}))

// Mock uni APIs
const mockReLaunch = vi.fn()
;(globalThis as Record<string, unknown>).uni = {
  showToast: vi.fn(),
  getSystemInfoSync: () => ({ statusBarHeight: 0 }),
  navigateBack: vi.fn(),
  redirectTo: vi.fn(),
  switchTab: vi.fn(),
  reLaunch: mockReLaunch,
  getStorageSync: () => '',
  setStorageSync: () => {},
  removeStorageSync: () => {},
}

import { useProfile } from '@/modules/profile/use-profile'
import { userApi, ApiError } from '@/api'

describe('useProfile composable', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
  })

  describe('initial state', () => {
    it('should have correct initial values', () => {
      const { profile, loading, error, saving } = useProfile()

      expect(profile.value).toBeNull()
      expect(loading.value).toBe(false)
      expect(error.value).toBe('')
      expect(saving.value).toBe(false)
    })
  })

  describe('loadProfile', () => {
    it('should load profile successfully', async () => {
      const mockProfile = { userId: 'u1', realName: '张三' } as never
      vi.mocked(userApi.getMyProfile).mockResolvedValue(mockProfile)

      const { loadProfile, profile, loading, error } = useProfile()
      await loadProfile()

      expect(profile.value).toEqual(mockProfile)
      expect(loading.value).toBe(false)
      expect(error.value).toBe('')
    })

    it('should handle ApiError', async () => {
      vi.mocked(userApi.getMyProfile).mockRejectedValue(
        new ApiError('UNAUTHENTICATED', '未登录', 401),
      )

      const { loadProfile, error, loading } = useProfile()
      await loadProfile()

      expect(error.value).toBe('未登录')
      expect(loading.value).toBe(false)
    })

    it('should handle non-ApiError', async () => {
      vi.mocked(userApi.getMyProfile).mockRejectedValue(new Error('network'))

      const { loadProfile, error } = useProfile()
      await loadProfile()

      expect(error.value).toBe('加载资料失败')
    })
  })

  describe('updateProfile', () => {
    it('should update profile successfully and return true', async () => {
      const mockProfile = { userId: 'u1', realName: '李四' } as never
      vi.mocked(userApi.updateMyProfile).mockResolvedValue(mockProfile)

      const { updateProfile, profile, saving, error } = useProfile()
      const result = await updateProfile({ realName: '李四' } as never)

      expect(result).toBe(true)
      expect(profile.value).toEqual(mockProfile)
      expect(saving.value).toBe(false)
      expect(error.value).toBe('')
    })

    it('should handle ApiError and return false', async () => {
      vi.mocked(userApi.updateMyProfile).mockRejectedValue(
        new ApiError('VALIDATION_ERROR', '参数错误', 400),
      )

      const { updateProfile, error, saving } = useProfile()
      const result = await updateProfile({ realName: '李四' } as never)

      expect(result).toBe(false)
      expect(error.value).toBe('参数错误')
      expect(saving.value).toBe(false)
    })

    it('should handle non-ApiError and return false', async () => {
      vi.mocked(userApi.updateMyProfile).mockRejectedValue(new Error('network'))

      const { updateProfile, error } = useProfile()
      const result = await updateProfile({ realName: '李四' } as never)

      expect(result).toBe(false)
      expect(error.value).toBe('保存失败')
    })
  })

  describe('logout', () => {
    it('should call authStore.logout and reLaunch', () => {
      const { logout } = useProfile()
      logout()

      expect(mockReLaunch).toHaveBeenCalledWith({ url: '/pages/index/index' })
    })
  })
})
