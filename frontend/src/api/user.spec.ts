import { describe, it, expect, vi, beforeEach } from 'vitest'

// Mock the request module - vi.mock is hoisted, so factory must be self-contained
vi.mock('./request', () => ({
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
import { http } from './request'
import type { CardStyle, MyProfile, UpdateCardStylePayload, UpdateMyProfilePayload } from '@/types'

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
  })

  describe('updateMyProfile', () => {
    it('should call PUT /users/me with payload', async () => {
      vi.mocked(http.put).mockResolvedValue(profileFixture)

      const result = await userApi.updateMyProfile(updateProfilePayload)

      expect(http.put).toHaveBeenCalledWith('/users/me', updateProfilePayload)
      expect(result).toEqual(profileFixture)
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
      vi.mocked(http.get).mockResolvedValue({ userId: 'u1' } as never)

      await userApi.getDetail('u1')

      expect(http.get).toHaveBeenCalledWith('/users/u1')
    })

    it('should encode the user id path parameter', async () => {
      vi.mocked(http.get).mockResolvedValue({ userId: 'u/1' } as never)

      await userApi.getDetail('u/1')

      expect(http.get).toHaveBeenCalledWith('/users/u%2F1')
    })

    it('returns the public detail card style instead of the directory-list shape', async () => {
      const detail = { userId: 'u1', cardStyle: cardStyleFixture } as never
      vi.mocked(http.get).mockResolvedValue(detail)

      const result = await userApi.getDetail('u1')

      expect(result.cardStyle).toEqual(cardStyleFixture)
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

    it('uploads a selected file through the dedicated multipart endpoint', async () => {
      const uploaded = {
        ...cardStyleFixture,
        background: 'CUSTOM',
        backgroundAssetId: 'asset-background',
      } satisfies CardStyle
      vi.mocked(http.upload).mockResolvedValue(uploaded)

      const result = await userApi.uploadCardBackground('/tmp/private-background.png')

      expect(http.upload).toHaveBeenCalledWith(
        '/users/me/card-background',
        '/tmp/private-background.png',
      )
      expect(result).toEqual(uploaded)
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
