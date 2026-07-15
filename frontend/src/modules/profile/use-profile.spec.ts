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
    updateContacts: vi.fn(),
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
import type { MyProfile, UpdateMyProfilePayload } from '@/types'

const updatePayload = {
  nickname: '小林',
  realName: '林小满',
  className: '计科 2 班',
  major: '计算机科学与技术',
  graduationYear: 2026,
  currentCityCode: 'shanghai',
  currentStatus: 'WORKING',
  bio: '新到上海',
  directoryVisible: true,
  showRealName: false,
  showAvatar: true,
} satisfies UpdateMyProfilePayload

function profileFixture(overrides: Partial<MyProfile> = {}): MyProfile {
  return {
    nickname: '小林',
    realName: '林小满',
    className: '计科 2 班',
    major: '计算机科学与技术',
    graduationYear: 2026,
    currentCityCode: 'shanghai',
    currentStatus: 'WORKING',
    bio: '新到上海',
    avatarAssetId: null,
    directoryVisible: true,
    showRealName: false,
    showAvatar: true,
    contacts: [],
    ...overrides,
  }
}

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
        new ApiError(40100, '未登录', 401),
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
    it('sends the complete profile payload exactly and refreshes server truth', async () => {
      const mockProfile = profileFixture({ realName: '李四' })
      vi.mocked(userApi.updateMyProfile).mockResolvedValue(mockProfile)

      const { updateProfile, profile, saving, error } = useProfile()
      const result = await updateProfile(updatePayload)

      expect(result).toBe(true)
      expect(userApi.updateMyProfile).toHaveBeenCalledWith(updatePayload)
      expect(profile.value).toEqual(mockProfile)
      expect(saving.value).toBe(false)
      expect(error.value).toBe('')
    })

    it('should handle ApiError and return false', async () => {
      vi.mocked(userApi.updateMyProfile).mockRejectedValue(
        new ApiError(40000, '参数错误', 400),
      )

      const { updateProfile, error, saving } = useProfile()
      const result = await updateProfile(updatePayload)

      expect(result).toBe(false)
      expect(error.value).toBe('参数错误')
      expect(saving.value).toBe(false)
    })

    it('should handle non-ApiError and return false', async () => {
      vi.mocked(userApi.updateMyProfile).mockRejectedValue(new Error('network'))

      const { updateProfile, error } = useProfile()
      const result = await updateProfile(updatePayload)

      expect(result).toBe(false)
      expect(error.value).toBe('保存失败')
    })
  })

  describe('saveProfileAndContacts', () => {
    it('does not call the full-replacement endpoint when contacts are unchanged', async () => {
      const updated = profileFixture()
      vi.mocked(userApi.updateMyProfile).mockResolvedValue(updated)

      const { saveProfileAndContacts } = useProfile()
      const result = await saveProfileAndContacts(updatePayload)

      expect(result).toEqual({ ok: true, profile: updated })
      expect(userApi.updateMyProfile).toHaveBeenCalledWith(updatePayload)
      expect(userApi.updateContacts).not.toHaveBeenCalled()
    })

    it('maps all eight edited kinds into the exact contacts request body', async () => {
      vi.mocked(userApi.updateMyProfile).mockResolvedValue(profileFixture())
      vi.mocked(userApi.updateContacts).mockResolvedValue([
        { type: 'WECHAT', maskedValue: 'va****-1', visibleToActiveUsers: true },
      ])
      const contacts = [
        ['wechat', ' value-1 ', true],
        ['qq', 'value-2', false],
        ['phone', 'value-3', true],
        ['email', 'value-4', false],
        ['weibo', 'value-5', true],
        ['redbook', 'value-6', false],
        ['douyin', 'value-7', true],
        ['other', 'value-8', false],
      ].map(([type, value, visible]) => ({
        type,
        value,
        visible,
        maskedValue: 'must-not-be-submitted',
        saved: true,
      })) as never

      const { saveProfileAndContacts } = useProfile()
      await saveProfileAndContacts(updatePayload, contacts)

      expect(userApi.updateContacts).toHaveBeenCalledWith([
        { type: 'WECHAT', value: 'value-1', visibleToActiveUsers: true },
        { type: 'QQ', value: 'value-2', visibleToActiveUsers: false },
        { type: 'PHONE', value: 'value-3', visibleToActiveUsers: true },
        { type: 'EMAIL', value: 'value-4', visibleToActiveUsers: false },
        { type: 'WEIBO', value: 'value-5', visibleToActiveUsers: true },
        { type: 'XIAOHONGSHU', value: 'value-6', visibleToActiveUsers: false },
        { type: 'DOUYIN', value: 'value-7', visibleToActiveUsers: true },
        { type: 'OTHER', value: 'value-8', visibleToActiveUsers: false },
      ])
      expect(JSON.stringify(vi.mocked(userApi.updateContacts).mock.calls)).not.toContain('must-not-be-submitted')
    })

    it.each([
      {
        contacts: [{ type: 'wechat', value: '   ', maskedValue: 'wx****', visible: true, saved: true }],
        message: '请重新填写所有要保留的联系方式',
      },
      {
        contacts: [{ type: 'qq', value: 'x'.repeat(201), maskedValue: '', visible: true, saved: false }],
        message: '每条联系方式不能超过 200 个字符',
      },
      {
        contacts: [
          { type: 'phone', value: '138', maskedValue: '', visible: true, saved: false },
          { type: 'phone', value: '139', maskedValue: '', visible: true, saved: false },
        ],
        message: '同一种联系方式只能添加一条',
      },
      {
        contacts: Array.from({ length: 9 }, (_, index) => ({
          type: 'other', value: `value-${index}`, maskedValue: '', visible: true, saved: false,
        })),
        message: '联系方式最多添加 8 条',
      },
    ])('rejects invalid contacts before making either API request', async ({ contacts, message }) => {
      const { saveProfileAndContacts, error } = useProfile()

      const result = await saveProfileAndContacts(updatePayload, contacts as never)

      expect(result).toEqual({ ok: false, profilePersisted: false })
      expect(error.value).toBe(message)
      expect(userApi.updateMyProfile).not.toHaveBeenCalled()
      expect(userApi.updateContacts).not.toHaveBeenCalled()
    })

    it('reloads server profile truth and returns false when contacts fail after profile succeeds', async () => {
      const profileAfterPut = profileFixture({ nickname: '已规范化昵称' })
      const reloaded = profileFixture({ nickname: '服务端最终昵称' })
      vi.mocked(userApi.updateMyProfile).mockResolvedValue(profileAfterPut)
      vi.mocked(userApi.updateContacts).mockRejectedValue(new ApiError(40000, '联系方式保存失败', 400))
      vi.mocked(userApi.getMyProfile).mockResolvedValue(reloaded)

      const { saveProfileAndContacts, profile, error } = useProfile()
      const result = await saveProfileAndContacts(updatePayload, [
        { type: 'wechat', value: 'new-wechat', maskedValue: 'old****', visible: true, saved: true },
      ])

      expect(result).toEqual({
        ok: false,
        profilePersisted: true,
        profile: reloaded,
      })
      expect(userApi.getMyProfile).toHaveBeenCalledOnce()
      expect(profile.value).toEqual(reloaded)
      expect(error.value).toBe('联系方式保存失败')
    })

    it('keeps the profile PUT response when reloading after contact failure also fails', async () => {
      const profileAfterPut = profileFixture({ nickname: '已规范化昵称' })
      vi.mocked(userApi.updateMyProfile).mockResolvedValue(profileAfterPut)
      vi.mocked(userApi.updateContacts).mockRejectedValue(new Error('contact network'))
      vi.mocked(userApi.getMyProfile).mockRejectedValue(new Error('reload network'))

      const { saveProfileAndContacts, profile, error } = useProfile()
      const result = await saveProfileAndContacts(updatePayload, [
        { type: 'wechat', value: 'new-wechat', maskedValue: 'old****', visible: true, saved: true },
      ])

      expect(result).toEqual({
        ok: false,
        profilePersisted: true,
        profile: profileAfterPut,
      })
      expect(profile.value).toEqual(profileAfterPut)
      expect(error.value).toBe('联系方式保存失败，请稍后重试')
    })

    it('stores returned masked contacts after both writes succeed', async () => {
      const updated = profileFixture({
        contacts: [{ type: 'WECHAT', maskedValue: 'old****', visibleToActiveUsers: false }],
      })
      const maskedContacts = [
        { type: 'WECHAT', maskedValue: 'new****', visibleToActiveUsers: true },
      ] as const
      vi.mocked(userApi.updateMyProfile).mockResolvedValue(updated)
      vi.mocked(userApi.updateContacts).mockResolvedValue([...maskedContacts])

      const { saveProfileAndContacts, profile } = useProfile()
      const result = await saveProfileAndContacts(updatePayload, [
        { type: 'wechat', value: 'new-wechat', maskedValue: 'old****', visible: true, saved: true },
      ])

      const savedProfile = { ...updated, contacts: [...maskedContacts] }
      expect(result).toEqual({ ok: true, profile: savedProfile })
      expect(profile.value).toEqual(savedProfile)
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
