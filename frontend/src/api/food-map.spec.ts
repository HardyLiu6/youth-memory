import { describe, it, expect, vi, beforeEach } from 'vitest'

// Mock the request module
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
    patch: vi.fn(),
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

import { foodMapApi } from '@/api/food-map'
import { ApiError, http } from './request'
import type { PublicFoodMapProfile } from '@/types'

const publicFoodMapProfile = {
  userId: '22222222-2222-4222-8222-222222222222',
  nickname: '拾光同学',
  avatarAssetId: null,
  cityCode: '110100',
  districtCode: null,
  locationPrecision: 'CITY',
  locationLat: null,
  locationLng: null,
  locationText: null,
  availabilityStatus: 'OPEN_TO_MEET',
  foodTags: ['COFFEE'],
  message: null,
  updatedAt: '2026-08-20T12:00:00+08:00',
} satisfies PublicFoodMapProfile

async function expectSafeApiError(promise: Promise<unknown>) {
  const error = await promise.catch((reason: unknown) => reason)
  expect(error).toBeInstanceOf(ApiError)
  expect(error).toMatchObject({ code: 50000, message: '响应异常，请稍后重试', statusCode: 200 })
}

describe('foodMapApi', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('listCities', () => {
    it('should call GET /cities', async () => {
      const mockCities = [{ cityCode: 'BJ', cityName: '北京' }] as never
      vi.mocked(http.get).mockResolvedValue(mockCities)

      const result = await foodMapApi.listCities()

      expect(http.get).toHaveBeenCalledWith('/cities')
      expect(result).toEqual(mockCities)
    })
  })

  describe('listDistricts', () => {
    it('trims the city code, encodes the path segment and calls the district endpoint', async () => {
      const encodeSpy = vi.spyOn(globalThis, 'encodeURIComponent')
      const districts = [{ cityCode: '310100', districtCode: '310115' }] as never
      vi.mocked(http.get).mockResolvedValue(districts)

      const result = await foodMapApi.listDistricts(' 310100 ')

      expect(encodeSpy).toHaveBeenCalledWith('310100')
      expect(http.get).toHaveBeenCalledWith('/cities/310100/districts')
      expect(result).toEqual(districts)
      encodeSpy.mockRestore()
    })

    it.each(['', '31010', '310100x', '310100/'])('rejects invalid city code %j before making a request', async (cityCode) => {
      await expect(foodMapApi.listDistricts(cityCode)).rejects.toThrow('城市编码必须为 6 位数字')

      expect(http.get).not.toHaveBeenCalled()
    })
  })

  describe('listCityAggregations', () => {
    it('should call GET /food-map/cities with params', async () => {
      const mockCities = [{ cityCode: 'BJ', visibleMemberCount: 5 }] as never
      vi.mocked(http.get).mockResolvedValue(mockCities)

      await foodMapApi.listCityAggregations({ status: 'OPEN_TO_MEET', tag: 'COFFEE' })

      expect(http.get).toHaveBeenCalledWith('/food-map/cities', { status: 'OPEN_TO_MEET', tag: 'COFFEE' })
    })

    it('should call GET /food-map/cities with undefined params', async () => {
      vi.mocked(http.get).mockResolvedValue([] as never)

      await foodMapApi.listCityAggregations({})

      expect(http.get).toHaveBeenCalledWith('/food-map/cities', {})
    })
  })

  describe('listMembers', () => {
    it('should call GET /food-map/members with cityCode and params', async () => {
      const mockData = { items: [], total: 0, page: 1, pageSize: 20 } as never
      vi.mocked(http.get).mockResolvedValue(mockData)

      await foodMapApi.listMembers('BJ', {
        page: 1,
        pageSize: 20,
        status: 'OPEN_TO_MEET',
        tag: 'COFFEE',
      })

      expect(http.get).toHaveBeenCalledWith('/food-map/members', {
        cityCode: 'BJ',
        page: 1,
        pageSize: 20,
        status: 'OPEN_TO_MEET',
        tag: 'COFFEE',
      })
    })

    it('should call GET /food-map/members with keyword', async () => {
      vi.mocked(http.get).mockResolvedValue({ items: [], total: 0 } as never)

      await foodMapApi.listMembers('SH', {
        page: 1,
        pageSize: 10,
        keyword: 'Alice',
      })

      expect(http.get).toHaveBeenCalledWith('/food-map/members', {
        cityCode: 'SH',
        page: 1,
        pageSize: 10,
        keyword: 'Alice',
      })
    })

    it('forwards excludeSelf for dashboard same-city recommendations', async () => {
      vi.mocked(http.get).mockResolvedValue({ items: [], total: 0 } as never)

      await foodMapApi.listMembers('SH', {
        page: 1,
        pageSize: 4,
        excludeSelf: true,
      })

      expect(http.get).toHaveBeenCalledWith('/food-map/members', {
        cityCode: 'SH',
        page: 1,
        pageSize: 4,
        excludeSelf: true,
      })
    })
  })

  describe('getMyProfile', () => {
    it('should call GET /food-map/me', async () => {
      const mockProfile = { visible: true } as never
      vi.mocked(http.get).mockResolvedValue(mockProfile)

      const result = await foodMapApi.getMyProfile()

      expect(http.get).toHaveBeenCalledWith('/food-map/me')
      expect(result).toEqual(mockProfile)
    })
  })

  describe('getPublicMember', () => {
    it('loads the encoded target from the dedicated public member endpoint', async () => {
      vi.mocked(http.get).mockResolvedValue(publicFoodMapProfile)

      const result = await foodMapApi.getPublicMember('member/1')

      expect(http.get).toHaveBeenCalledWith('/food-map/members/member%2F1')
      expect(result).toEqual(publicFoodMapProfile)
    })

    it('rejects a successful public detail containing a private contact projection', async () => {
      vi.mocked(http.get).mockResolvedValue({ ...publicFoodMapProfile, contacts: [] })

      await expectSafeApiError(foodMapApi.getPublicMember('member/1'))
    })
  })

  describe('updateMyProfile', () => {
    it('should call PUT /food-map/me with payload', async () => {
      const mockProfile = { visible: true } as never
      vi.mocked(http.put).mockResolvedValue(mockProfile)
      const payload = { cityCode: 'BJ', visible: true } as never

      const result = await foodMapApi.updateMyProfile(payload)

      expect(http.put).toHaveBeenCalledWith('/food-map/me', payload)
      expect(result).toEqual(mockProfile)
    })
  })

  describe('updateMyVisibility', () => {
    it('calls the dedicated PATCH endpoint so closing does not resend profile fields', async () => {
      const stored = { visible: false, locationPrecision: 'PRECISE' } as never
      vi.mocked(http.patch).mockResolvedValue(stored)

      const result = await foodMapApi.updateMyVisibility(false)

      expect(http.patch).toHaveBeenCalledWith('/food-map/me/visibility', { visible: false })
      expect(result).toEqual(stored)
    })
  })

  describe('getOptions', () => {
    it('should call GET /food-map/options', async () => {
      const mockOptions = {
        availabilityStatuses: ['OPEN_TO_MEET'],
        foodTags: ['COFFEE'],
        privacyPolicyVersion: 'v1',
        privacyPolicyText: 'text',
      } as never
      vi.mocked(http.get).mockResolvedValue(mockOptions)

      const result = await foodMapApi.getOptions()

      expect(http.get).toHaveBeenCalledWith('/food-map/options')
      expect(result).toEqual(mockOptions)
    })
  })
})
