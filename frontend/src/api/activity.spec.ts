import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('./request', () => ({
  http: {
    get: vi.fn(),
  },
}))

import { activityApi } from './activity'
import { http } from './request'

describe('activityApi', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('requests the authenticated member activity page with deterministic defaults', async () => {
    vi.mocked(http.get).mockResolvedValue({ items: [], page: 1, pageSize: 4, total: 0 } as never)

    await activityApi.list()

    expect(http.get).toHaveBeenCalledWith('/activities', {
      page: 1,
      pageSize: 4,
    })
  })

  it('forwards an explicit page without adding member or city search parameters', async () => {
    vi.mocked(http.get).mockResolvedValue({ items: [], page: 2, pageSize: 8, total: 0 } as never)

    await activityApi.list({ page: 2, pageSize: 8 })

    expect(http.get).toHaveBeenCalledWith('/activities', {
      page: 2,
      pageSize: 8,
    })
  })
})
