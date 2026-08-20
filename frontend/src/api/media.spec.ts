import { beforeEach, describe, expect, it, vi } from 'vitest'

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
  },
}))

import { mediaApi } from './media'
import { ApiError, http } from './request'

describe('mediaApi', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('getAccessUrl', () => {
    it('should get the short-lived access URL for a media asset', async () => {
      const response = {
        url: 'https://media.example/asset-1?signature=redacted',
        expiresInSeconds: 300,
      }
      vi.mocked(http.get).mockResolvedValue(response)

      const result = await mediaApi.getAccessUrl('asset-1')

      expect(http.get).toHaveBeenCalledWith('/media/asset-1/access-url')
      expect(result).toEqual(response)
    })

    it('should encode the asset id path parameter', async () => {
      vi.mocked(http.get).mockResolvedValue({ url: 'https://media.example/private', expiresInSeconds: 300 })

      await mediaApi.getAccessUrl('asset/1')

      expect(http.get).toHaveBeenCalledWith('/media/asset%2F1/access-url')
    })

    it.each([
      ['unsafe URL protocol', { url: 'javascript:alert(1)', expiresInSeconds: 300 }],
      ['non-positive TTL', { url: 'https://media.example/private', expiresInSeconds: 0 }],
      ['TTL above backend maximum', { url: 'https://media.example/private', expiresInSeconds: 301 }],
    ])('rejects a successful response with %s using a fixed safe error', async (_caseName, response) => {
      vi.mocked(http.get).mockResolvedValue(response)

      const error = await mediaApi.getAccessUrl('asset-1').catch((reason: unknown) => reason)

      expect(error).toBeInstanceOf(ApiError)
      expect(error).toMatchObject({ code: 50000, message: '响应异常，请稍后重试', statusCode: 200 })
    })
  })
})
