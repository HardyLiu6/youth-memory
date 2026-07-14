import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('./request', () => ({
  http: {
    get: vi.fn(),
  },
}))

import { mediaApi } from './media'
import { http } from './request'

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
      vi.mocked(http.get).mockResolvedValue({ url: '', expiresInSeconds: 0 })

      await mediaApi.getAccessUrl('asset/1')

      expect(http.get).toHaveBeenCalledWith('/media/asset%2F1/access-url')
    })
  })
})
