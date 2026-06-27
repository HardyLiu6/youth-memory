import { describe, it, expect, vi, beforeEach } from 'vitest'

// Mock uni API
const mockGetSystemInfoSync = vi.fn(() => ({ statusBarHeight: 20 }))

;(globalThis as Record<string, unknown>).uni = {
  getSystemInfoSync: mockGetSystemInfoSync,
  getStorageSync: () => '',
  setStorageSync: () => {},
  removeStorageSync: () => {},
}

import { getStatusBarHeight, getNavBarHeight } from '@/utils/statusbar'

describe('statusbar utils', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockGetSystemInfoSync.mockReturnValue({ statusBarHeight: 20 })
  })

  describe('getStatusBarHeight', () => {
    it('should return statusBarHeight from uni.getSystemInfoSync', () => {
      expect(getStatusBarHeight()).toBe(20)
      expect(mockGetSystemInfoSync).toHaveBeenCalled()
    })

    it('should return 0 when statusBarHeight is undefined', () => {
      mockGetSystemInfoSync.mockReturnValue({ statusBarHeight: undefined as unknown as number })
      expect(getStatusBarHeight()).toBe(0)
    })

    it('should return 0 when getSystemInfoSync throws', () => {
      mockGetSystemInfoSync.mockImplementation(() => {
        throw new Error('not available')
      })
      expect(getStatusBarHeight()).toBe(0)
    })
  })

  describe('getNavBarHeight', () => {
    it('should return statusBarHeight + 44', () => {
      mockGetSystemInfoSync.mockReturnValue({ statusBarHeight: 20 })
      expect(getNavBarHeight()).toBe(64)
    })

    it('should return 44 when statusBarHeight is 0', () => {
      mockGetSystemInfoSync.mockReturnValue({ statusBarHeight: 0 })
      expect(getNavBarHeight()).toBe(44)
    })
  })
})
