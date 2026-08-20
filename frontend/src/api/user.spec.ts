import { describe, it, expect, vi, beforeEach } from 'vitest'

// Mock the request module - vi.mock is hoisted, so factory must be self-contained
vi.mock('./request', () => ({
  ApiError: class ApiError extends Error {
    code: string | number
    statusCode: number
    constructor(code: string | number, message: string, statusCode: number) {
      super(message)
      this.name = 'ApiError'
      this.code = code
      this.statusCode = statusCode
    }
  },
  http: {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    upload: vi.fn(),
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

import { userApi } from '@/api/user'
import { ApiError, http } from './request'
import type { CardStyle, MyProfile, PublicUserProfile, UpdateCardStylePayload, UpdateMyProfilePayload } from '@/types'

const USER_ID = '22222222-2222-4222-8222-222222222222'
const BACKGROUND_ASSET_ID = '66666666-6666-4666-8666-666666666666'

const cardStyleFixture = {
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
} satisfies CardStyle

const profileFixture = {
  nickname: '小林',
  realName: '林同学',
  className: '计科1班',
  major: '计算机科学与技术',
  graduationYear: 2026,
  currentCityCode: '310000',
  currentStatus: 'WORKING',
  bio: '欢迎联系',
  avatarAssetId: null,
  directoryVisible: true,
  showRealName: false,
  showAvatar: false,
  contacts: [],
  cardStyle: cardStyleFixture,
} satisfies MyProfile

const publicProfileFixture = {
  userId: USER_ID,
  nickname: '小林',
  realName: '林同学',
  className: '计科1班',
  major: '计算机科学与技术',
  graduationYear: 2026,
  currentCityCode: '310000',
  currentStatus: 'WORKING',
  bio: '欢迎联系',
  avatarAssetId: null,
  contacts: [],
  cardStyle: cardStyleFixture,
} satisfies PublicUserProfile

async function expectSafeApiError(promise: Promise<unknown>) {
  const error = await promise.catch((reason: unknown) => reason)
  expect(error).toBeInstanceOf(ApiError)
  expect(error).toMatchObject({ code: 50000, message: '响应异常，请稍后重试', statusCode: 200 })
}

const updateProfilePayload = {
  nickname: '小林',
  realName: '林同学',
  className: '计科1班',
  major: '计算机科学与技术',
  graduationYear: 2026,
  currentCityCode: '310000',
  currentStatus: 'WORKING',
  bio: '欢迎联系',
  directoryVisible: true,
  showRealName: false,
  showAvatar: false,
} satisfies UpdateMyProfilePayload

describe('userApi', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('getMyProfile', () => {
    it('should call GET /users/me', async () => {
      vi.mocked(http.get).mockResolvedValue(profileFixture)

      const result = await userApi.getMyProfile()

      expect(http.get).toHaveBeenCalledWith('/users/me')
      expect(result).toEqual(profileFixture)
    })

    it('rejects a malformed successful profile instead of returning partial state', async () => {
      vi.mocked(http.get).mockResolvedValue({
        ...profileFixture,
        cardStyle: { ...cardStyleFixture, showCity: 'true' },
      })

      await expectSafeApiError(userApi.getMyProfile())
    })
  })

  describe('updateMyProfile', () => {
    it('should call PUT /users/me with payload', async () => {
      vi.mocked(http.put).mockResolvedValue(profileFixture)

      const result = await userApi.updateMyProfile(updateProfilePayload)

      expect(http.put).toHaveBeenCalledWith('/users/me', updateProfilePayload)
      expect(result).toEqual(profileFixture)
    })

    it('rejects sensitive fields added to a successful update response', async () => {
      vi.mocked(http.put).mockResolvedValue({ ...profileFixture, email: 'private@example.invalid' })

      await expectSafeApiError(userApi.updateMyProfile(updateProfilePayload))
    })
  })

  describe('listDirectory', () => {
    it('should call GET /users with params', async () => {
      const mockData = { items: [], total: 0, page: 1, pageSize: 20 } as never
      vi.mocked(http.get).mockResolvedValue(mockData)

      const params = {
        page: 1,
        pageSize: 20,
        keyword: 'test',
        cityCode: 'BJ',
        currentStatus: 'WORKING',
        className: 'CS101',
        graduationYear: 2024,
      }

      await userApi.listDirectory(params)

      expect(http.get).toHaveBeenCalledWith('/users', {
        page: 1,
        pageSize: 20,
        keyword: 'test',
        cityCode: 'BJ',
        currentStatus: 'WORKING',
        className: 'CS101',
        graduationYear: 2024,
      })
    })

    it('should pass empty strings for empty optional params', async () => {
      vi.mocked(http.get).mockResolvedValue({ items: [], total: 0 } as never)

      await userApi.listDirectory({
        page: 1,
        pageSize: 20,
        keyword: '',
        cityCode: '',
        currentStatus: '',
        className: '',
        graduationYear: '' as unknown as number,
      })

      expect(http.get).toHaveBeenCalledWith('/users', {
        page: 1,
        pageSize: 20,
        keyword: '',
        cityCode: '',
        currentStatus: '',
        className: '',
        graduationYear: '',
      })
    })
  })

  describe('getDetail', () => {
    it('should call GET /users/{userId}', async () => {
      vi.mocked(http.get).mockResolvedValue(publicProfileFixture)

      await userApi.getDetail('u1')

      expect(http.get).toHaveBeenCalledWith('/users/u1')
    })

    it('should encode the user id path parameter', async () => {
      vi.mocked(http.get).mockResolvedValue(publicProfileFixture)

      await userApi.getDetail('u/1')

      expect(http.get).toHaveBeenCalledWith('/users/u%2F1')
    })

    it('returns the public detail card style instead of the directory-list shape', async () => {
      vi.mocked(http.get).mockResolvedValue(publicProfileFixture)

      const result = await userApi.getDetail('u1')

      expect(result.cardStyle).toEqual(cardStyleFixture)
    })

    it('rejects a successful public detail that contains private profile flags', async () => {
      vi.mocked(http.get).mockResolvedValue({ ...publicProfileFixture, directoryVisible: true })

      await expectSafeApiError(userApi.getDetail(USER_ID))
    })
  })

  describe('card style', () => {
    it('fully replaces every controlled field without sending an asset id', async () => {
      const payload = {
        background: 'FILMSTRIP',
        accent: 'BLUE',
        avatarShape: 'SQUIRCLE',
        showAvatar: false,
        showRealNameBadge: false,
        showBio: true,
        showCity: false,
        showGraduationYear: true,
        showClassName: false,
        showCurrentStatus: true,
      } satisfies UpdateCardStylePayload
      vi.mocked(http.put).mockResolvedValue({ ...cardStyleFixture, ...payload })

      await userApi.updateCardStyle(payload)

      expect(http.put).toHaveBeenCalledWith('/users/me/card-style', payload)
      expect(vi.mocked(http.put).mock.calls[0]?.[1]).not.toHaveProperty('backgroundAssetId')
    })

    it('rejects an invalid enum in a successful style update response', async () => {
      vi.mocked(http.put).mockResolvedValue({ ...cardStyleFixture, accent: 'purple' })

      await expectSafeApiError(userApi.updateCardStyle({
        background: 'GRAIN', accent: 'DEFAULT', avatarShape: 'CIRCLE',
        showAvatar: true, showRealNameBadge: true, showBio: true, showCity: true,
        showGraduationYear: true, showClassName: true, showCurrentStatus: true,
      }))
    })

    it('uploads a selected file through the dedicated multipart endpoint', async () => {
      const uploaded = {
        ...cardStyleFixture,
        background: 'CUSTOM',
        backgroundAssetId: BACKGROUND_ASSET_ID,
      } satisfies CardStyle
      vi.mocked(http.upload).mockResolvedValue(uploaded)

      const result = await userApi.uploadCardBackground('/tmp/private-background.png')

      expect(http.upload).toHaveBeenCalledWith(
        '/users/me/card-background',
        '/tmp/private-background.png',
      )
      expect(result).toEqual(uploaded)
    })

    it('rejects a successful upload response whose CUSTOM asset id is malformed', async () => {
      vi.mocked(http.upload).mockResolvedValue({
        ...cardStyleFixture, background: 'CUSTOM', backgroundAssetId: 'asset-background',
      })

      await expectSafeApiError(userApi.uploadCardBackground('/tmp/private-background.png'))
    })
  })

  describe('revealContact', () => {
    it('should call POST /users/{userId}/contacts/reveal with contactType', async () => {
      vi.mocked(http.post).mockResolvedValue({ contact: 'email@test.com' } as never)

      await userApi.revealContact('u1', 'EMAIL')

      expect(http.post).toHaveBeenCalledWith('/users/u1/contacts/reveal', { contactType: 'EMAIL' })
    })

    it('should encode the user id when revealing a contact', async () => {
      vi.mocked(http.post).mockResolvedValue({ contactType: 'QQ', value: '123456', displaySeconds: 60 } as never)

      await userApi.revealContact('u/1', 'QQ')

      expect(http.post).toHaveBeenCalledWith('/users/u%2F1/contacts/reveal', { contactType: 'QQ' })
    })
  })

  describe('updateContacts', () => {
    it('should replace contacts with the backend wrapper shape', async () => {
      const contacts = [{ type: 'QQ', value: '123456', visibleToActiveUsers: true }] as const
      vi.mocked(http.put).mockResolvedValue([
        { type: 'QQ', maskedValue: '12****56', visibleToActiveUsers: true },
      ] as never)

      await userApi.updateContacts([...contacts])

      expect(http.put).toHaveBeenCalledWith('/users/me/contacts', { contacts })
    })
  })

  describe('uploadAvatar', () => {
    it('should upload the selected file to the current user avatar endpoint', async () => {
      const uploaded = {
        id: 'asset-1',
        purpose: 'AVATAR',
        contentType: 'image/jpeg',
        sizeBytes: 1024,
        width: 320,
        height: 320,
      } as const
      vi.mocked(http.upload).mockResolvedValue(uploaded as never)

      const result = await userApi.uploadAvatar('/tmp/avatar.jpg')

      expect(http.upload).toHaveBeenCalledWith('/users/me/avatar', '/tmp/avatar.jpg')
      expect(result).toEqual(uploaded)
    })
  })

  describe('requestDeletion', () => {
    it('should post the deletion request for the current user', async () => {
      vi.mocked(http.post).mockResolvedValue(undefined as never)

      await userApi.requestDeletion()

      expect(http.post).toHaveBeenCalledWith('/users/me/deletion-request')
    })
  })
})
