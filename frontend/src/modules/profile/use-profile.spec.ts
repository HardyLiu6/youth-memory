import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
import { effectScope } from 'vue'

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
    uploadAvatar: vi.fn(),
    updateCardStyle: vi.fn(),
    uploadCardBackground: vi.fn(),
    requestDeletion: vi.fn(),
  },
  mediaApi: {
    getAccessUrl: vi.fn(),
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
import { userApi, mediaApi, ApiError } from '@/api'
import type { CardStyle, MyProfile, UpdateCardStylePayload, UpdateMyProfilePayload } from '@/types'

const defaultCardStyle: CardStyle = {
  background: 'GRAIN',
  backgroundAssetId: null,
  accent: 'DEFAULT',
  avatarShape: 'CIRCLE',
  showAvatar: true,
  showRealNameBadge: true,
  showBio: true,
  showCity: true,
  showGraduationYear: true,
  showClassName: true,
  showCurrentStatus: true,
}

const hiddenCardPayload: UpdateCardStylePayload = {
  background: 'BLUEPRINT',
  accent: 'BLUE',
  avatarShape: 'SQUIRCLE',
  showAvatar: false,
  showRealNameBadge: false,
  showBio: true,
  showCity: false,
  showGraduationYear: true,
  showClassName: false,
  showCurrentStatus: true,
}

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
    cardStyle: defaultCardStyle,
    ...overrides,
  }
}

describe('useProfile composable', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.resetAllMocks()
  })
  afterEach(() => vi.useRealTimers())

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
      const mockProfile = profileFixture({ realName: '张三' })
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

    it('resolves the private avatar URL on load without persisting it', async () => {
      vi.mocked(userApi.getMyProfile).mockResolvedValue(profileFixture({ avatarAssetId: 'asset-old' }))
      vi.mocked(mediaApi.getAccessUrl).mockResolvedValue({ url: 'https://signed/avatar', expiresInSeconds: 300 })
      const setStorageSync = vi.spyOn(uni, 'setStorageSync')

      const { loadProfile, avatarUrl } = useProfile()
      await loadProfile()

      expect(mediaApi.getAccessUrl).toHaveBeenCalledWith('asset-old')
      expect(avatarUrl.value).toBe('https://signed/avatar')
      expect(setStorageSync).not.toHaveBeenCalled()
    })

    it('clears avatar URL when the profile has no asset or resolution fails', async () => {
      vi.mocked(userApi.getMyProfile).mockResolvedValueOnce(profileFixture({ avatarAssetId: 'asset-old' }))
      vi.mocked(mediaApi.getAccessUrl).mockRejectedValueOnce(new Error('network'))
      const state = useProfile()
      await state.loadProfile()
      expect(state.avatarUrl.value).toBe('')
      expect(state.error.value).toBe('头像暂时无法显示')

      vi.mocked(userApi.getMyProfile).mockResolvedValueOnce(profileFixture({ avatarAssetId: null }))
      await state.loadProfile()
      expect(state.avatarUrl.value).toBe('')
    })
  })

  describe('replaceAvatar', () => {
    it('merges a successful first-screen upload into the pending initial profile', async () => {
      let finishGet!: (profile: MyProfile) => void
      vi.mocked(userApi.getMyProfile).mockImplementationOnce(() => new Promise((resolve) => { finishGet = resolve }))
      vi.mocked(userApi.uploadAvatar).mockResolvedValueOnce({
        id: 'asset-new', purpose: 'AVATAR', contentType: 'image/png', sizeBytes: 100, width: 10, height: 10,
      })
      vi.mocked(mediaApi.getAccessUrl).mockResolvedValueOnce({ url: 'https://signed/new', expiresInSeconds: 300 })
      const state = useProfile()

      const loading = state.loadProfile()
      await Promise.resolve()
      expect(await state.replaceAvatar('/tmp/new.png')).toBe('success')
      expect(state.loading.value).toBe(true)

      finishGet(profileFixture({ nickname: '首屏昵称', bio: '首屏资料', avatarAssetId: 'asset-old' }))
      await loading

      expect(state.profile.value?.nickname).toBe('首屏昵称')
      expect(state.profile.value?.bio).toBe('首屏资料')
      expect(state.profile.value?.avatarAssetId).toBe('asset-new')
      expect(state.loading.value).toBe(false)
      expect(state.avatarUrl.value).toBe('https://signed/new')
      expect(mediaApi.getAccessUrl).toHaveBeenCalledTimes(1)
    })

    it('keeps an initial profile load authoritative when avatar upload fails', async () => {
      let finishGet!: (profile: MyProfile) => void
      vi.mocked(userApi.getMyProfile).mockImplementationOnce(() => new Promise((resolve) => { finishGet = resolve }))
      vi.mocked(userApi.uploadAvatar).mockRejectedValueOnce(new Error('network'))
      const state = useProfile()

      const loading = state.loadProfile()
      await Promise.resolve()
      expect(state.loading.value).toBe(true)
      expect(await state.replaceAvatar('/tmp/new.png')).toBe('failed')
      expect(state.loading.value).toBe(true)

      finishGet(profileFixture({ nickname: '正常加载', avatarAssetId: null }))
      await loading

      expect(state.profile.value?.nickname).toBe('正常加载')
      expect(state.loading.value).toBe(false)
    })

    it('reloads and merges profile data when upload succeeds without an active initial load', async () => {
      vi.mocked(userApi.uploadAvatar).mockResolvedValueOnce({
        id: 'asset-new', purpose: 'AVATAR', contentType: 'image/png', sizeBytes: 100, width: 10, height: 10,
      })
      vi.mocked(mediaApi.getAccessUrl).mockResolvedValueOnce({ url: 'https://signed/new', expiresInSeconds: 300 })
      vi.mocked(userApi.getMyProfile).mockResolvedValueOnce(profileFixture({ nickname: '补载昵称', avatarAssetId: 'asset-old' }))
      const state = useProfile()

      expect(await state.replaceAvatar('/tmp/new.png')).toBe('success')

      expect(userApi.getMyProfile).toHaveBeenCalledOnce()
      expect(state.profile.value?.nickname).toBe('补载昵称')
      expect(state.profile.value?.avatarAssetId).toBe('asset-new')
      expect(state.avatarUrl.value).toBe('https://signed/new')
      expect(mediaApi.getAccessUrl).toHaveBeenCalledTimes(1)
    })

    it('uploads then resolves the returned asset and updates in-memory profile', async () => {
      vi.mocked(userApi.getMyProfile).mockResolvedValue(profileFixture())
      vi.mocked(userApi.uploadAvatar).mockResolvedValue({
        id: 'asset-new', purpose: 'AVATAR', contentType: 'image/png', sizeBytes: 100, width: 10, height: 10,
      })
      vi.mocked(mediaApi.getAccessUrl).mockResolvedValue({ url: 'https://signed/new', expiresInSeconds: 300 })
      const state = useProfile()
      await state.loadProfile()

      expect(await state.replaceAvatar('/tmp/private-photo.png')).toBe('success')
      expect(userApi.uploadAvatar).toHaveBeenCalledWith('/tmp/private-photo.png')
      expect(mediaApi.getAccessUrl).toHaveBeenCalledWith('asset-new')
      expect(state.profile.value?.avatarAssetId).toBe('asset-new')
      expect(state.avatarUrl.value).toBe('https://signed/new')
      expect(state.avatarUploading.value).toBe(false)
    })

    it('reports saved_without_preview when upload persists but access URL resolution fails', async () => {
      vi.mocked(userApi.getMyProfile).mockResolvedValue(profileFixture())
      vi.mocked(userApi.uploadAvatar).mockResolvedValue({
        id: 'asset-saved', purpose: 'AVATAR', contentType: 'image/png', sizeBytes: 100, width: 10, height: 10,
      })
      vi.mocked(mediaApi.getAccessUrl).mockRejectedValueOnce(new Error('network'))
      const state = useProfile()
      await state.loadProfile()

      expect(await state.replaceAvatar('/tmp/new.png')).toBe('saved_without_preview')
      expect(state.profile.value?.avatarAssetId).toBe('asset-saved')
      expect(state.avatarUrl.value).toBe('')
      expect(state.error.value).toBe('头像已更新，暂时无法显示，请稍后刷新')
    })

    it('does not let an older resolver overwrite a newer avatar', async () => {
      let resolveOld!: (value: { url: string; expiresInSeconds: number }) => void
      vi.mocked(mediaApi.getAccessUrl)
        .mockImplementationOnce(() => new Promise((resolve) => { resolveOld = resolve }))
        .mockResolvedValueOnce({ url: 'https://signed/new', expiresInSeconds: 300 })
      vi.mocked(userApi.getMyProfile).mockResolvedValue(profileFixture({ avatarAssetId: 'asset-old' }))
      vi.mocked(userApi.uploadAvatar).mockResolvedValue({
        id: 'asset-new', purpose: 'AVATAR', contentType: 'image/png', sizeBytes: 100, width: 10, height: 10,
      })
      const state = useProfile()
      const loading = state.loadProfile()
      await vi.waitFor(() => expect(mediaApi.getAccessUrl).toHaveBeenCalledWith('asset-old'))
      await state.replaceAvatar('/tmp/new.png')
      resolveOld({ url: 'https://signed/old', expiresInSeconds: 300 })
      await loading

      expect(state.avatarUrl.value).toBe('https://signed/new')
    })

    it('does not let a delayed profile GET overwrite an avatar uploaded after the GET started', async () => {
      let finishGet!: (profile: MyProfile) => void
      vi.mocked(userApi.getMyProfile)
        .mockResolvedValueOnce(profileFixture({ avatarAssetId: 'asset-old', nickname: '当前昵称' }))
        .mockImplementationOnce(() => new Promise((resolve) => { finishGet = resolve }))
      vi.mocked(userApi.uploadAvatar).mockResolvedValue({
        id: 'asset-new', purpose: 'AVATAR', contentType: 'image/png', sizeBytes: 100, width: 10, height: 10,
      })
      vi.mocked(mediaApi.getAccessUrl).mockResolvedValue({ url: 'https://signed/new', expiresInSeconds: 300 })
      const state = useProfile()
      await state.loadProfile()
      const oldLoad = state.loadProfile()
      await Promise.resolve()

      expect(await state.replaceAvatar('/tmp/new.png')).toBe('success')
      finishGet(profileFixture({ avatarAssetId: 'asset-old', nickname: '旧昵称' }))
      await oldLoad

      expect(state.profile.value?.avatarAssetId).toBe('asset-new')
      expect(state.profile.value?.nickname).not.toBe('旧昵称')
      expect(state.avatarUrl.value).toBe('https://signed/new')
      expect(state.loading.value).toBe(false)
      expect(state.error.value).toBe('')
    })

    it('keeps the current signed URL visible while a background refresh is pending', async () => {
      vi.useFakeTimers()
      let finishRefresh!: (value: { url: string; expiresInSeconds: number }) => void
      vi.mocked(userApi.getMyProfile).mockResolvedValue(profileFixture({ avatarAssetId: 'asset-old' }))
      vi.mocked(mediaApi.getAccessUrl)
        .mockResolvedValueOnce({ url: 'https://signed/first', expiresInSeconds: 60 })
        .mockImplementationOnce(() => new Promise((resolve) => { finishRefresh = resolve }))
      const state = useProfile()
      await state.loadProfile()

      await vi.advanceTimersByTimeAsync(30_000)

      expect(mediaApi.getAccessUrl).toHaveBeenCalledTimes(2)
      expect(state.avatarUrl.value).toBe('https://signed/first')

      finishRefresh({ url: 'https://signed/refreshed', expiresInSeconds: 60 })
      await Promise.resolve()
      expect(state.avatarUrl.value).toBe('https://signed/refreshed')
    })

    it('retains the signed URL after refresh failure and retries with backoff', async () => {
      vi.useFakeTimers()
      vi.mocked(userApi.getMyProfile).mockResolvedValue(profileFixture({ avatarAssetId: 'asset-old' }))
      vi.mocked(mediaApi.getAccessUrl)
        .mockResolvedValueOnce({ url: 'https://signed/first', expiresInSeconds: 60 })
        .mockRejectedValueOnce(new Error('network'))
        .mockResolvedValueOnce({ url: 'https://signed/retried', expiresInSeconds: 60 })
      const state = useProfile()
      await state.loadProfile()

      await vi.advanceTimersByTimeAsync(30_000)
      expect(state.avatarUrl.value).toBe('https://signed/first')
      expect(mediaApi.getAccessUrl).toHaveBeenCalledTimes(2)

      await vi.advanceTimersByTimeAsync(9_999)
      expect(mediaApi.getAccessUrl).toHaveBeenCalledTimes(2)
      await vi.advanceTimersByTimeAsync(1)
      expect(mediaApi.getAccessUrl).toHaveBeenCalledTimes(3)
      expect(state.avatarUrl.value).toBe('https://signed/retried')
    })

    it('does not schedule a retry when its scope is disposed during refresh', async () => {
      vi.useFakeTimers()
      let failRefresh!: (error: unknown) => void
      vi.mocked(userApi.getMyProfile).mockResolvedValue(profileFixture({ avatarAssetId: 'asset-old' }))
      vi.mocked(mediaApi.getAccessUrl)
        .mockResolvedValueOnce({ url: 'https://signed/first', expiresInSeconds: 60 })
        .mockImplementationOnce(() => new Promise((_resolve, reject) => { failRefresh = reject }))
        .mockResolvedValue({ url: 'https://signed/leaked-retry', expiresInSeconds: 60 })
      const scope = effectScope()
      const state = scope.run(() => useProfile())!
      await state.loadProfile()
      await vi.advanceTimersByTimeAsync(30_000)

      scope.stop()
      failRefresh(new Error('network'))
      await Promise.resolve()
      await vi.advanceTimersByTimeAsync(60_000)

      expect(mediaApi.getAccessUrl).toHaveBeenCalledTimes(2)
      expect(state.avatarUrl.value).toBe('https://signed/first')
    })

    it('supersedes an old-asset refresh that starts while a new avatar is uploading', async () => {
      let finishUpload!: (value: Awaited<ReturnType<typeof userApi.uploadAvatar>>) => void
      let finishOldResolve!: (value: { url: string; expiresInSeconds: number }) => void
      vi.mocked(userApi.getMyProfile).mockResolvedValue(profileFixture({ avatarAssetId: 'asset-old' }))
      vi.mocked(mediaApi.getAccessUrl).mockResolvedValueOnce({ url: 'https://signed/initial', expiresInSeconds: 300 })
      vi.mocked(userApi.uploadAvatar).mockImplementation(() => new Promise((resolve) => { finishUpload = resolve }))
      const state = useProfile()
      await state.loadProfile()

      const replacing = state.replaceAvatar('/tmp/new.png')
      vi.mocked(mediaApi.getAccessUrl).mockImplementationOnce(() => new Promise((resolve) => { finishOldResolve = resolve }))
      const refreshingOld = state.resolveAvatar('asset-old')
      vi.mocked(mediaApi.getAccessUrl).mockResolvedValueOnce({ url: 'https://signed/new', expiresInSeconds: 300 })
      finishUpload({ id: 'asset-new', purpose: 'AVATAR', contentType: 'image/png', sizeBytes: 100, width: 10, height: 10 })
      await Promise.resolve()
      finishOldResolve({ url: 'https://signed/old-late', expiresInSeconds: 300 })
      await refreshingOld
      await replacing

      expect(state.avatarUrl.value).toBe('https://signed/new')
    })

    it.each([
      ['文件格式不支持，只允许 JPG、PNG 或 WebP', '请选择 JPG、PNG 或 WebP 图片'],
      ['文件大小超过限制', '图片文件过大，请重新选择'],
      ['头像图片不能超过 2097152 字节', '图片文件过大，请重新选择'],
      ['图片声明类型与真实格式不一致 private-name.png', '请选择 JPG、PNG 或 WebP 图片'],
      ['图片像素超过限制', '图片尺寸过大，请重新选择'],
      ['图片像素不能超过 20000000', '图片尺寸过大，请重新选择'],
      ['图片解码失败 /tmp/secret.jpg', '图片无法识别，请重新选择'],
    ])('maps backend upload errors to safe product copy', async (message, expected) => {
      vi.mocked(userApi.uploadAvatar).mockRejectedValue(new ApiError(40000, message, 400))
      const state = useProfile()

      expect(await state.replaceAvatar('/tmp/secret.jpg')).toBe('failed')
      expect(state.error.value).toBe(expected)
      expect(state.error.value).not.toContain('/tmp')
      expect(state.avatarUrl.value).toBe('')
    })
  })

  describe('server-owned card style', () => {
    it('loads the server style and resolves only its current background asset', async () => {
      const style = { ...defaultCardStyle, background: 'CUSTOM', backgroundAssetId: 'background-current' } as const
      vi.mocked(userApi.getMyProfile).mockResolvedValue(profileFixture({ cardStyle: style }))
      vi.mocked(mediaApi.getAccessUrl).mockResolvedValue({
        url: 'https://signed/background-current', expiresInSeconds: 300,
      })
      const state = useProfile()

      await state.loadProfile()

      expect(state.cardStyle.value).toEqual(style)
      expect(mediaApi.getAccessUrl).toHaveBeenCalledOnce()
      expect(mediaApi.getAccessUrl).toHaveBeenCalledWith('background-current')
      expect(state.cardBackgroundUrl.value).toBe('https://signed/background-current')
    })

    it('does not request a short URL when the server style has no current asset', async () => {
      vi.mocked(userApi.getMyProfile).mockResolvedValue(profileFixture())
      const state = useProfile()

      await state.loadProfile()

      expect(mediaApi.getAccessUrl).not.toHaveBeenCalled()
      expect(state.cardBackgroundUrl.value).toBe('')
    })

    it('clears a stale background error when a later server style has no asset', async () => {
      vi.mocked(userApi.getMyProfile)
        .mockResolvedValueOnce(profileFixture({
          cardStyle: { ...defaultCardStyle, background: 'CUSTOM', backgroundAssetId: 'background-old' },
        }))
        .mockResolvedValueOnce(profileFixture())
      vi.mocked(mediaApi.getAccessUrl).mockRejectedValueOnce(new Error('network'))
      const state = useProfile()

      await state.loadProfile()
      expect(state.cardBackgroundError.value).toBe('名片背景暂时无法显示')
      await state.loadProfile()

      expect(state.cardBackgroundUrl.value).toBe('')
      expect(state.cardBackgroundError.value).toBe('')
    })

    it('guards duplicate style saves and applies only the successful server response', async () => {
      let finish!: (style: CardStyle) => void
      vi.mocked(userApi.updateCardStyle).mockImplementationOnce(
        () => new Promise((resolve) => { finish = resolve }),
      )
      const state = useProfile()

      const first = state.updateCardStyle(hiddenCardPayload)
      expect(await state.updateCardStyle(hiddenCardPayload)).toBe(false)
      finish({ ...defaultCardStyle, ...hiddenCardPayload })

      await expect(first).resolves.toBe(true)
      expect(userApi.updateCardStyle).toHaveBeenCalledOnce()
      expect(state.cardStyle.value).toEqual({ ...defaultCardStyle, ...hiddenCardPayload })
      expect(state.cardStyleSaving.value).toBe(false)
    })

    it('keeps the last successful server style when a later save fails', async () => {
      const stored = { ...defaultCardStyle, accent: 'FILM' } as const
      vi.mocked(userApi.getMyProfile).mockResolvedValue(profileFixture({ cardStyle: stored }))
      vi.mocked(userApi.updateCardStyle).mockRejectedValue(new Error('network'))
      const state = useProfile()
      await state.loadProfile()

      await expect(state.updateCardStyle(hiddenCardPayload)).resolves.toBe(false)

      expect(state.cardStyle.value).toEqual(stored)
      expect(state.cardStyleError.value).toBe('名片样式保存失败')
    })

    it('keeps the last successful style and URL when a malformed 2xx is rejected safely', async () => {
      const stored = {
        ...defaultCardStyle,
        background: 'CUSTOM',
        backgroundAssetId: 'background-current',
      } as const
      vi.mocked(userApi.getMyProfile).mockResolvedValue(profileFixture({ cardStyle: stored }))
      vi.mocked(mediaApi.getAccessUrl).mockResolvedValue({
        url: 'https://signed/background-current', expiresInSeconds: 300,
      })
      vi.mocked(userApi.updateCardStyle).mockRejectedValue(
        new ApiError(50000, '响应异常，请稍后重试', 200),
      )
      const state = useProfile()
      await state.loadProfile()

      await expect(state.updateCardStyle(hiddenCardPayload)).resolves.toBe(false)

      expect(state.cardStyle.value).toEqual(stored)
      expect(state.cardBackgroundUrl.value).toBe('https://signed/background-current')
      expect(state.cardStyleError.value).toBe('响应异常，请稍后重试')
      expect(state.cardBackgroundError.value).toBe('')
    })

    it('guards duplicate background uploads and resolves the newly bound current asset', async () => {
      let finishUpload!: (style: CardStyle) => void
      const uploaded = {
        ...defaultCardStyle,
        background: 'CUSTOM',
        backgroundAssetId: 'background-new',
      } as const
      vi.mocked(userApi.uploadCardBackground).mockImplementationOnce(
        () => new Promise((resolve) => { finishUpload = resolve }),
      )
      vi.mocked(mediaApi.getAccessUrl).mockResolvedValue({
        url: 'https://signed/background-new', expiresInSeconds: 300,
      })
      const state = useProfile()

      const first = state.uploadCardBackground('/tmp/background.png')
      expect(await state.uploadCardBackground('/tmp/other.png')).toBe(false)
      finishUpload(uploaded)

      await expect(first).resolves.toBe(true)
      expect(userApi.uploadCardBackground).toHaveBeenCalledOnce()
      expect(mediaApi.getAccessUrl).toHaveBeenCalledWith('background-new')
      expect(state.cardStyle.value).toEqual(uploaded)
      expect(state.cardBackgroundUrl.value).toBe('https://signed/background-new')
      expect(state.cardBackgroundUploading.value).toBe(false)
    })

    it('keeps the last successful style and URL when a background upload fails', async () => {
      const stored = {
        ...defaultCardStyle,
        background: 'CUSTOM',
        backgroundAssetId: 'background-current',
      } as const
      vi.mocked(userApi.getMyProfile).mockResolvedValue(profileFixture({ cardStyle: stored }))
      vi.mocked(mediaApi.getAccessUrl).mockResolvedValue({
        url: 'https://signed/background-current', expiresInSeconds: 300,
      })
      vi.mocked(userApi.uploadCardBackground).mockRejectedValue(new Error('network'))
      const state = useProfile()
      await state.loadProfile()

      await expect(state.uploadCardBackground('/tmp/background.png')).resolves.toBe(false)

      expect(state.cardStyle.value).toEqual(stored)
      expect(state.cardBackgroundUrl.value).toBe('https://signed/background-current')
      expect(state.cardStyleError.value).toBe('名片背景上传失败，请稍后重试')
    })

    it('keeps mutation errors separate when a scheduled background refresh succeeds', async () => {
      vi.useFakeTimers()
      const stored = {
        ...defaultCardStyle,
        background: 'CUSTOM',
        backgroundAssetId: 'background-current',
      } as const
      vi.mocked(userApi.getMyProfile).mockResolvedValue(profileFixture({ cardStyle: stored }))
      vi.mocked(mediaApi.getAccessUrl)
        .mockResolvedValueOnce({ url: 'https://signed/first', expiresInSeconds: 60 })
        .mockResolvedValueOnce({ url: 'https://signed/refreshed', expiresInSeconds: 60 })
      vi.mocked(userApi.updateCardStyle).mockRejectedValue(new Error('network'))
      const state = useProfile()
      await state.loadProfile()
      await state.updateCardStyle(hiddenCardPayload)

      await vi.advanceTimersByTimeAsync(30_000)

      expect(state.cardBackgroundUrl.value).toBe('https://signed/refreshed')
      expect(state.cardBackgroundError.value).toBe('')
      expect(state.cardStyleError.value).toBe('名片样式保存失败')
    })

    it('clears an expired URL, keeps retrying beyond four failures, then recovers', async () => {
      vi.useFakeTimers()
      const stored = {
        ...defaultCardStyle,
        background: 'CUSTOM',
        backgroundAssetId: 'background-current',
      } as const
      vi.mocked(userApi.getMyProfile).mockResolvedValue(profileFixture({ cardStyle: stored }))
      vi.mocked(mediaApi.getAccessUrl)
        .mockResolvedValueOnce({ url: 'https://signed/first', expiresInSeconds: 5 })
        .mockRejectedValueOnce(new Error('refresh-1'))
        .mockRejectedValueOnce(new Error('refresh-2'))
        .mockRejectedValueOnce(new Error('refresh-3'))
        .mockRejectedValueOnce(new Error('refresh-4'))
        .mockResolvedValueOnce({ url: 'https://signed/recovered', expiresInSeconds: 60 })
      const state = useProfile()
      await state.loadProfile()

      await vi.advanceTimersByTimeAsync(1_000)
      expect(state.cardBackgroundUrl.value).toBe('https://signed/first')
      expect(state.cardBackgroundError.value).toBe('名片背景暂时无法显示')

      await vi.advanceTimersByTimeAsync(4_000)
      expect(state.cardBackgroundUrl.value).toBe('')
      expect(mediaApi.getAccessUrl).toHaveBeenCalledTimes(3)

      await vi.advanceTimersByTimeAsync(20_000)
      await vi.advanceTimersByTimeAsync(40_000)
      expect(mediaApi.getAccessUrl).toHaveBeenCalledTimes(5)
      expect(state.cardBackgroundUrl.value).toBe('')

      await vi.advanceTimersByTimeAsync(40_000)
      expect(mediaApi.getAccessUrl).toHaveBeenCalledTimes(6)
      expect(state.cardBackgroundUrl.value).toBe('https://signed/recovered')
      expect(state.cardBackgroundError.value).toBe('')
    })

    it('ignores an old refresh failure after an interleaved upload binds a new asset', async () => {
      vi.useFakeTimers()
      let failOldRefresh!: (error: unknown) => void
      const oldStyle = {
        ...defaultCardStyle,
        background: 'CUSTOM',
        backgroundAssetId: 'background-old',
      } as const
      const uploaded = {
        ...defaultCardStyle,
        background: 'CUSTOM',
        backgroundAssetId: 'background-new',
      } as const
      vi.mocked(userApi.getMyProfile).mockResolvedValue(profileFixture({ cardStyle: oldStyle }))
      vi.mocked(userApi.uploadCardBackground).mockResolvedValue(uploaded)
      vi.mocked(mediaApi.getAccessUrl)
        .mockResolvedValueOnce({ url: 'https://signed/old', expiresInSeconds: 31 })
        .mockImplementationOnce(() => new Promise((_resolve, reject) => { failOldRefresh = reject }))
        .mockResolvedValueOnce({ url: 'https://signed/new', expiresInSeconds: 300 })
      const state = useProfile()
      await state.loadProfile()
      await vi.advanceTimersByTimeAsync(1_000)

      await expect(state.uploadCardBackground('/tmp/new.png')).resolves.toBe(true)
      failOldRefresh(new Error('late old failure'))
      await Promise.resolve()

      expect(state.cardStyle.value).toEqual(uploaded)
      expect(state.cardBackgroundUrl.value).toBe('https://signed/new')
      expect(state.cardBackgroundError.value).toBe('')
      expect(state.cardStyleError.value).toBe('')
    })

    it('discards a late background URL after the server switches to a built-in style', async () => {
      let finishUrl!: (value: { url: string; expiresInSeconds: number }) => void
      vi.mocked(userApi.getMyProfile)
        .mockResolvedValueOnce(profileFixture({
          cardStyle: { ...defaultCardStyle, background: 'CUSTOM', backgroundAssetId: 'background-old' },
        }))
        .mockResolvedValueOnce(profileFixture())
      vi.mocked(mediaApi.getAccessUrl).mockImplementationOnce(
        () => new Promise((resolve) => { finishUrl = resolve }),
      )
      const state = useProfile()

      const oldLoad = state.loadProfile()
      await vi.waitFor(() => expect(mediaApi.getAccessUrl).toHaveBeenCalledWith('background-old'))
      await state.loadProfile()
      finishUrl({ url: 'https://signed/background-old-late', expiresInSeconds: 300 })
      await oldLoad

      expect(state.cardStyle.value).toEqual(defaultCardStyle)
      expect(state.cardBackgroundUrl.value).toBe('')
    })

    it('does not mutate card state when a save resolves after scope disposal', async () => {
      let finish!: (style: CardStyle) => void
      vi.mocked(userApi.updateCardStyle).mockImplementationOnce(
        () => new Promise((resolve) => { finish = resolve }),
      )
      const scope = effectScope()
      const state = scope.run(() => useProfile())!
      const saving = state.updateCardStyle(hiddenCardPayload)

      scope.stop()
      finish({ ...defaultCardStyle, ...hiddenCardPayload })
      await saving

      expect(state.cardStyle.value).toEqual(defaultCardStyle)
    })

    it('releases the save guard when a later profile reload supersedes its response', async () => {
      let finish!: (style: CardStyle) => void
      vi.mocked(userApi.updateCardStyle).mockImplementationOnce(
        () => new Promise((resolve) => { finish = resolve }),
      )
      vi.mocked(userApi.getMyProfile).mockResolvedValue(profileFixture())
      const state = useProfile()

      const saving = state.updateCardStyle(hiddenCardPayload)
      await state.loadProfile()
      finish({ ...defaultCardStyle, ...hiddenCardPayload })
      await saving

      expect(state.cardStyle.value).toEqual(defaultCardStyle)
      expect(state.cardStyleSaving.value).toBe(false)
    })

    it('accepts a successful save response when a later profile reload fails', async () => {
      let finish!: (style: CardStyle) => void
      const stored = { ...defaultCardStyle, ...hiddenCardPayload }
      vi.mocked(userApi.updateCardStyle).mockImplementationOnce(
        () => new Promise((resolve) => { finish = resolve }),
      )
      vi.mocked(userApi.getMyProfile).mockRejectedValueOnce(new Error('network'))
      const state = useProfile()

      const saving = state.updateCardStyle(hiddenCardPayload)
      await state.loadProfile()
      finish(stored)

      await expect(saving).resolves.toBe(true)
      expect(state.cardStyle.value).toEqual(stored)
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

    it('reconciles the independent card state from the returned profile authority', async () => {
      const oldStyle = {
        ...defaultCardStyle, background: 'CUSTOM', backgroundAssetId: 'background-old',
      } as const
      const newStyle = {
        ...defaultCardStyle, background: 'CUSTOM', backgroundAssetId: 'background-new',
      } as const
      vi.mocked(userApi.getMyProfile).mockResolvedValue(profileFixture({ cardStyle: oldStyle }))
      vi.mocked(userApi.updateMyProfile).mockResolvedValue(profileFixture({ cardStyle: newStyle }))
      vi.mocked(mediaApi.getAccessUrl)
        .mockResolvedValueOnce({ url: 'https://signed/background-old', expiresInSeconds: 300 })
        .mockResolvedValueOnce({ url: 'https://signed/background-new', expiresInSeconds: 300 })
      const state = useProfile()
      await state.loadProfile()

      await expect(state.updateProfile(updatePayload)).resolves.toBe(true)

      expect(state.profile.value?.cardStyle).toEqual(newStyle)
      expect(state.cardStyle.value).toEqual(newStyle)
      expect(state.cardBackgroundUrl.value).toBe('https://signed/background-new')
      expect(mediaApi.getAccessUrl).toHaveBeenLastCalledWith('background-new')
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

    it('clears the former background state when the returned profile uses a built-in style', async () => {
      const oldStyle = {
        ...defaultCardStyle, background: 'CUSTOM', backgroundAssetId: 'background-old',
      } as const
      vi.mocked(userApi.getMyProfile).mockResolvedValue(profileFixture({ cardStyle: oldStyle }))
      vi.mocked(userApi.updateMyProfile).mockResolvedValue(profileFixture())
      vi.mocked(mediaApi.getAccessUrl).mockResolvedValue({
        url: 'https://signed/background-old', expiresInSeconds: 300,
      })
      const state = useProfile()
      await state.loadProfile()

      const result = await state.saveProfileAndContacts(updatePayload)

      expect(result.ok).toBe(true)
      expect(state.profile.value?.cardStyle).toEqual(defaultCardStyle)
      expect(state.cardStyle.value).toEqual(defaultCardStyle)
      expect(state.cardBackgroundUrl.value).toBe('')
      expect(mediaApi.getAccessUrl).toHaveBeenCalledOnce()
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
