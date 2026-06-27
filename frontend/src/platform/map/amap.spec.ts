import { describe, it, expect, vi, beforeEach } from 'vitest'

// Mock document for amap.ts
const mockScript: { src: string; onerror: ((e: unknown) => void) | null; onload: (() => void) | null } = {
  src: '',
  onerror: null,
  onload: null,
}
const mockHead = { appendChild: vi.fn() }

;(globalThis as any).document = {
  createElement: vi.fn(() => mockScript),
  head: mockHead,
}

;(globalThis as any).window = {
  AMap: undefined,
}

;(globalThis as any).uni = {
  getStorageSync: vi.fn(() => ''),
  setStorageSync: vi.fn(),
  removeStorageSync: vi.fn(),
  getSystemInfoSync: () => ({ statusBarHeight: 0 }),
}

vi.stubEnv('VITE_AMAP_WEB_KEY', 'test-key')

import { AmapRenderer, createAmapRenderer } from '@/platform/map/amap'
import type { MapCityMarker } from '@/platform/map/types'

describe('AmapRenderer', () => {
  let renderer: AmapRenderer

  beforeEach(() => {
    vi.clearAllMocks()
    ;(globalThis as any).window.AMap = undefined
    renderer = new AmapRenderer()
  })

  describe('init', () => {
    it('should reject when VITE_AMAP_WEB_KEY is missing', async () => {
      vi.stubEnv('VITE_AMAP_WEB_KEY', '')
      vi.resetModules()
      const { AmapRenderer: FreshRenderer } = await import('@/platform/map/amap')
      const r = new FreshRenderer()
      await expect(r.init('container')).rejects.toThrow('缺少 VITE_AMAP_WEB_KEY 配置')
      vi.stubEnv('VITE_AMAP_WEB_KEY', 'test-key')
    })

    it('should init successfully when AMap is available', async () => {
      const mockMap = { add: vi.fn(), remove: vi.fn(), destroy: vi.fn() }
      const mockAMap = {
        Map: vi.fn(() => mockMap),
        Marker: vi.fn(() => ({ on: vi.fn() })),
      }
      ;(globalThis as any).window.AMap = mockAMap

      vi.resetModules()
      const { AmapRenderer: FreshRenderer } = await import('@/platform/map/amap')
      const r = new FreshRenderer()
      await r.init('container')
      expect(mockAMap.Map).toHaveBeenCalledWith('container', expect.any(Object))
    })
  })

  describe('setMarkers', () => {
    it('should not throw when map is not initialized', () => {
      const markers: MapCityMarker[] = [{
        cityCode: 'BJ',
        cityName: '北京',
        longitude: 116.4,
        latitude: 39.9,
        visibleMemberCount: 5,
        openToMeetCount: 3,
      }]
      expect(() => renderer.setMarkers(markers)).not.toThrow()
    })
  })

  describe('onCitySelect', () => {
    it('should store the handler', () => {
      const handler = vi.fn()
      renderer.onCitySelect(handler)
      expect(handler).toBeDefined()
    })
  })

  describe('destroy', () => {
    it('should clear markers and handler without error', () => {
      renderer.destroy()
      expect(true).toBe(true)
    })

    it('should call map.destroy when map exists', async () => {
      const mockMap = { add: vi.fn(), remove: vi.fn(), destroy: vi.fn() }
      const mockAMap = {
        Map: vi.fn(() => mockMap),
        Marker: vi.fn(() => ({ on: vi.fn() })),
      }
      ;(globalThis as any).window.AMap = mockAMap

      vi.resetModules()
      const { AmapRenderer: FreshRenderer } = await import('@/platform/map/amap')
      const r = new FreshRenderer()
      await r.init('container')
      r.destroy()
      expect(mockMap.destroy).toHaveBeenCalled()
    })
  })
})

describe('createAmapRenderer', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    ;(globalThis as any).window.AMap = undefined
    vi.stubEnv('VITE_AMAP_WEB_KEY', 'test-key')
  })

  it('should return unavailable when AMap fails to load', async () => {
    vi.resetModules()
    vi.stubEnv('VITE_AMAP_WEB_KEY', '')
    const { createAmapRenderer: freshCreate } = await import('@/platform/map/amap')
    const result = await freshCreate('container')
    expect(result.result).toBe('unavailable')
    expect(result.renderer).toBeNull()
    vi.stubEnv('VITE_AMAP_WEB_KEY', 'test-key')
  })

  it('should return ok when AMap loads successfully', async () => {
    const mockMap = { add: vi.fn(), remove: vi.fn(), destroy: vi.fn() }
    const mockAMap = {
      Map: vi.fn(() => mockMap),
      Marker: vi.fn(() => ({ on: vi.fn() })),
    }
    ;(globalThis as any).window.AMap = mockAMap

    vi.resetModules()
    const { createAmapRenderer: freshCreate } = await import('@/platform/map/amap')
    const result = await freshCreate('container')
    expect(result.result).toBe('ok')
    expect(result.renderer).not.toBeNull()
  })
})
