import { describe, it, expect, vi, beforeEach } from 'vitest'

// Mock the request module - vi.mock is hoisted, so factory must be self-contained
vi.mock('./request', () => ({
  http: {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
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

describe('userApi', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('getMyProfile', () => {
    it('should call GET /users/me', async () => {
      const mockProfile = { userId: 'u1' } as never
      vi.mocked(http.get).mockResolvedValue(mockProfile)

      const result = await userApi.getMyProfile()

      expect(http.get).toHaveBeenCalledWith('/users/me')
      expect(result).toEqual(mockProfile)
    })
  })

  describe('updateMyProfile', () => {
    it('should call PUT /users/me with payload', async () => {
      const mockProfile = { userId: 'u1' } as never
      vi.mocked(http.put).mockResolvedValue(mockProfile)
      const payload = { realName: '张三' } as never

      const result = await userApi.updateMyProfile(payload)

      expect(http.put).toHaveBeenCalledWith('/users/me', payload)
      expect(result).toEqual(mockProfile)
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
  })

  describe('revealContact', () => {
    it('should call POST /users/{userId}/contacts/reveal with contactType', async () => {
      vi.mocked(http.post).mockResolvedValue({ contact: 'email@test.com' } as never)

      await userApi.revealContact('u1', 'EMAIL')

      expect(http.post).toHaveBeenCalledWith('/users/u1/contacts/reveal', { contactType: 'EMAIL' })
    })
  })
})
