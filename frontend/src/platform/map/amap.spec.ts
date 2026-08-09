import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { MapCityMarker } from '@/platform/map/types'

interface AmapMarkerOptions {
  content: string;
  position: [number, number];
}

async function importAmapModule() {
  vi.resetModules()
  return import('@/platform/map/amap')
}

function createAmapMock(options: {
  onCreateMap?: (container: HTMLElement, mapOptions: unknown) => void,
  districtSearchResult?: unknown,
} = {}) {
  const mockMap = {
    add: vi.fn(),
    remove: vi.fn(),
    destroy: vi.fn(),
    getZoom: vi.fn(() => 4),
    setZoom: vi.fn(),
    setZoomAndCenter: vi.fn(),
    setFitView: vi.fn(),
  }
  const createMarker = () => ({
    setExtData: vi.fn(),
    on: vi.fn(),
    setLabel: vi.fn(),
  })
  const markerEntries: Array<{
    options: AmapMarkerOptions;
    marker: ReturnType<typeof createMarker>;
  }> = []
  const mockCountryLayer = {
    setStyles: vi.fn(),
  }
  const mockProvinceLayer = {
    setStyles: vi.fn(),
  }
  const mockPolygon = {}
  const mockDistrictSearch = {
    search: vi.fn((_keyword: string, callback: (status: string, result: unknown) => void) => {
      callback('complete', options.districtSearchResult || {
        districtList: [{
          boundaries: [
            [[113.2, 22.8], [114.4, 22.9], [114.2, 23.6], [113.2, 22.8]],
          ],
        }],
      })
    }),
  }
  const mockAMap = {
    Map: vi.fn((container: HTMLElement, mapOptions: unknown) => {
      options.onCreateMap?.(container, mapOptions)
      return mockMap
    }),
    Marker: vi.fn((options: AmapMarkerOptions) => {
      const marker = createMarker()
      markerEntries.push({ options, marker })
      return marker
    }),
    Pixel: vi.fn((x: number, y: number) => ({ x, y })),
    Polygon: vi.fn(() => mockPolygon),
    DistrictLayer: {
      Country: vi.fn(() => mockCountryLayer),
      Province: vi.fn(() => mockProvinceLayer),
    },
    DistrictSearch: vi.fn(() => mockDistrictSearch),
    plugin: vi.fn((_plugins: string | string[], callback: () => void) => callback()),
  }
  return {
    mockAMap,
    mockMap,
    mockCountryLayer,
    mockProvinceLayer,
    mockPolygon,
    mockDistrictSearch,
    findMarker(predicate: (options: AmapMarkerOptions) => boolean) {
      const entry = markerEntries.find(({ options }) => predicate(options))
      if (!entry) throw new Error('Expected marker was not created')
      return entry.marker
    },
  }
}

function installAmapMock(options: {
  onCreateMap?: (container: HTMLElement, mapOptions: unknown) => void,
} = {}) {
  const mocks = createAmapMock(options)
  const { mockAMap } = mocks
  ;(window as any).AMap = mockAMap
  return mocks
}

function appendContainer(id = 'container') {
  const el = document.createElement('div')
  el.id = id
  document.body.appendChild(el)
  return el
}

describe('AmapRenderer', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    document.head.innerHTML = ''
    delete (window as any).AMap
    delete (window as any)._AMapSecurityConfig
    delete (window as any).__YM_RUNTIME_CONFIG__
    vi.stubEnv('VITE_AMAP_WEB_KEY', 'test-key')
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
  })

  describe('init', () => {
    it('rejects when VITE_AMAP_WEB_KEY is missing', async () => {
      const el = appendContainer()
      vi.stubEnv('VITE_AMAP_WEB_KEY', '')
      const { AmapRenderer } = await importAmapModule()

      await expect(new AmapRenderer().init(el)).rejects.toThrow('缺少高德地图 Web Key 配置')
    })

    it('initializes with an existing container id', async () => {
      const el = appendContainer()
      const { mockAMap } = installAmapMock()
      const { AmapRenderer } = await importAmapModule()

      await new AmapRenderer().init('container')

      expect(mockAMap.Map).toHaveBeenCalledWith(el, expect.objectContaining({
        center: [104.0, 35.0],
        zoom: 4,
      }))
    })

    it('waits for a delayed container id before initializing', async () => {
      vi.useFakeTimers()
      const { mockAMap } = installAmapMock()
      const { AmapRenderer } = await importAmapModule()

      const initPromise = new AmapRenderer().init('container')
      setTimeout(() => appendContainer(), 60)

      await vi.advanceTimersByTimeAsync(100)
      await initPromise

      expect(mockAMap.Map).toHaveBeenCalledWith(document.getElementById('container'), expect.any(Object))
    })

    it('uses an HTMLElement container directly', async () => {
      const el = appendContainer()
      const { mockAMap } = installAmapMock()
      const { AmapRenderer } = await importAmapModule()

      await new AmapRenderer().init(el)

      expect(mockAMap.Map).toHaveBeenCalledWith(el, expect.any(Object))
    })

    it('creates a native div container inside uni-app view elements', async () => {
      const host = document.createElement('uni-view') as HTMLElement
      host.id = 'container'
      document.body.appendChild(host)
      const { mockAMap } = installAmapMock()
      const { AmapRenderer } = await importAmapModule()

      await new AmapRenderer().init(host)

      const mapContainer = mockAMap.Map.mock.calls[0][0] as HTMLElement
      expect(mapContainer).not.toBe(host)
      expect(mapContainer.tagName).toBe('DIV')
      expect(host.contains(mapContainer)).toBe(true)
    })

    it('sets willReadFrequently for AMap 2d canvas readbacks', async () => {
      const el = appendContainer()
      const getContextSpy = vi
        .spyOn(HTMLCanvasElement.prototype, 'getContext')
        .mockImplementation((_contextId: string, _options?: unknown) => ({}) as any)
      installAmapMock({
        onCreateMap: () => {
          document.createElement('canvas').getContext('2d')
        },
      })
      const { AmapRenderer } = await importAmapModule()

      await new AmapRenderer().init(el)

      expect(getContextSpy).toHaveBeenCalledWith('2d', expect.objectContaining({
        willReadFrequently: true,
      }))
    })

    it('restores the canvas context patch when destroyed', async () => {
      const originalGetContext = HTMLCanvasElement.prototype.getContext
      appendContainer()
      installAmapMock()
      const { AmapRenderer } = await importAmapModule()
      const renderer = new AmapRenderer()

      await renderer.init('container')
      expect(HTMLCanvasElement.prototype.getContext).not.toBe(originalGetContext)

      renderer.destroy()
      expect(HTMLCanvasElement.prototype.getContext).toBe(originalGetContext)
    })
  })

  describe('setMarkers', () => {
    it('does not throw when map is not initialized', async () => {
      const { AmapRenderer } = await importAmapModule()
      const markers: MapCityMarker[] = [{
        cityCode: 'BJ',
        cityName: '北京',
        longitude: 116.4,
        latitude: 39.9,
        visibleMemberCount: 5,
        openToMeetCount: 3,
      }]

      expect(() => new AmapRenderer().setMarkers(markers)).not.toThrow()
    })

    it('uses province-level anchor content for city markers when scope is province', async () => {
      appendContainer()
      const { mockAMap } = installAmapMock()
      const { AmapRenderer } = await importAmapModule()
      const renderer = new AmapRenderer()

      await renderer.init('container')
      ;(renderer as any).setScope({ level: 'province', name: '广东省', adcode: '440000' })
      renderer.setMarkers([{
        cityCode: 'guangzhou',
        cityName: '广州',
        longitude: 113.2644,
        latitude: 23.1291,
        visibleMemberCount: 12,
        openToMeetCount: 7,
      }])

      expect(mockAMap.Marker).toHaveBeenCalledWith(expect.objectContaining({
        content: expect.stringContaining('amap-city-pin--province'),
      }))
      expect(mockAMap.Marker).toHaveBeenCalledWith(expect.objectContaining({
        content: expect.stringContaining('广州 · 12'),
      }))
    })

    it('uses the city marker visual for province-level markers', async () => {
      appendContainer()
      const { mockAMap } = installAmapMock()
      const { AmapRenderer } = await importAmapModule()
      const renderer = new AmapRenderer()

      await renderer.init('container')
      renderer.setMarkers([{
        cityCode: 'province:广东省',
        cityName: '广东省',
        provinceName: '广东省',
        longitude: 113.7,
        latitude: 22.8,
        visibleMemberCount: 28,
        openToMeetCount: 17,
        markerLevel: 'province',
      }])

      expect(mockAMap.Marker).toHaveBeenCalledWith(expect.objectContaining({
        content: expect.stringContaining('amap-city-pin--city'),
      }))
      expect(mockAMap.Marker).toHaveBeenCalledWith(expect.objectContaining({
        content: expect.not.stringContaining('amap-city-pin--province'),
      }))
    })

    it('renders the selected city as marker state without a separate long label', async () => {
      appendContainer()
      const { mockAMap } = installAmapMock()
      const { AmapRenderer } = await importAmapModule()
      const renderer = new AmapRenderer()

      await renderer.init('container')
      renderer.setSelectedCity('nanjing')
      renderer.setMarkers([{
        cityCode: 'nanjing',
        cityName: '南京',
        longitude: 118.7969,
        latitude: 32.0603,
        visibleMemberCount: 8,
        openToMeetCount: 4,
      }])

      expect(mockAMap.Marker).toHaveBeenCalledWith(expect.objectContaining({
        content: expect.stringContaining('amap-city-pin--selected'),
      }))
      expect(mockAMap.Marker).toHaveBeenCalledWith(expect.objectContaining({
        content: expect.not.stringContaining('愿意约饭'),
      }))
      const marker = mockAMap.Marker.mock.results[0].value
      expect(marker.setLabel).not.toHaveBeenCalled()
    })

    it('can update selected markers without fitting the map view', async () => {
      appendContainer()
      const { mockMap } = installAmapMock()
      const { AmapRenderer } = await importAmapModule()
      const renderer = new AmapRenderer()

      await renderer.init('container')
      vi.clearAllMocks()
      renderer.setMarkers([{
        cityCode: 'nanjing',
        cityName: '南京',
        longitude: 118.7969,
        latitude: 32.0603,
        visibleMemberCount: 8,
        openToMeetCount: 4,
      }], { fitView: false } as never)

      expect(mockMap.setFitView).not.toHaveBeenCalled()
    })

    it('emits select on single click and drill on double click without mixing the two actions', async () => {
      vi.useFakeTimers()
      appendContainer()
      const { mockAMap } = installAmapMock()
      const { AmapRenderer } = await importAmapModule()
      const renderer = new AmapRenderer()
      const handler = vi.fn()

      await renderer.init('container')
      renderer.onCitySelect(handler)
      renderer.setMarkers([{
        cityCode: 'province:广东省',
        cityName: '广东省',
        provinceName: '广东省',
        provinceAdcode: '440000',
        longitude: 113.7,
        latitude: 22.8,
        visibleMemberCount: 28,
        openToMeetCount: 17,
        markerLevel: 'province',
      }])

      const marker = mockAMap.Marker.mock.results[0].value
      const clickHandler = marker.on.mock.calls.find((call: unknown[]) => call[0] === 'click')?.[1]
      const dblClickHandler = marker.on.mock.calls.find((call: unknown[]) => call[0] === 'dblclick')?.[1]

      clickHandler()
      await vi.advanceTimersByTimeAsync(220)
      expect(handler).toHaveBeenNthCalledWith(1, expect.objectContaining({
        action: 'select',
        level: 'province',
        provinceName: '广东省',
      }))

      handler.mockClear()
      clickHandler()
      dblClickHandler()
      await vi.advanceTimersByTimeAsync(220)

      expect(handler).toHaveBeenCalledTimes(1)
      expect(handler).toHaveBeenNthCalledWith(1, expect.objectContaining({
        action: 'drill',
        level: 'province',
        provinceName: '广东省',
      }))
    })
  })

  describe('setScope', () => {
    it('adds a province district layer, draws a highlighted boundary, and focuses the province', async () => {
      appendContainer()
      const { mockAMap, mockMap, mockProvinceLayer, mockPolygon } = installAmapMock()
      const { AmapRenderer } = await importAmapModule()
      const renderer = new AmapRenderer()

      await renderer.init('container')
      ;(renderer as any).setScope({ level: 'province', name: '广东省', adcode: '440000' })

      expect(mockAMap.DistrictLayer.Province).toHaveBeenCalledWith(expect.objectContaining({
        adcode: '440000',
        depth: 2,
      }))
      expect(mockProvinceLayer.setStyles).toHaveBeenCalledWith(expect.objectContaining({
        fill: expect.any(Function),
      }))
      expect(mockAMap.DistrictSearch).toHaveBeenCalledWith(expect.objectContaining({
        extensions: 'all',
        level: 'province',
      }))
      expect(mockAMap.Polygon).toHaveBeenCalledWith(expect.objectContaining({
        fillColor: expect.any(String),
        path: expect.any(Array),
      }))
      expect(mockMap.add).toHaveBeenCalledWith(mockProvinceLayer)
      expect(mockMap.add).toHaveBeenCalledWith([mockPolygon])
      expect(mockMap.setFitView).toHaveBeenCalledWith([mockPolygon], false, [60, 60, 60, 60])
    })

    it('does not refocus the same administrative scope', async () => {
      appendContainer()
      const { mockAMap, mockMap } = installAmapMock()
      const { AmapRenderer } = await importAmapModule()
      const renderer = new AmapRenderer()

      await renderer.init('container')
      ;(renderer as any).setScope({ level: 'province', name: '广东省', adcode: '440000' })
      vi.clearAllMocks()
      ;(renderer as any).setScope({ level: 'province', name: '广东省', adcode: '440000' })

      expect(mockAMap.DistrictSearch).not.toHaveBeenCalled()
      expect(mockMap.setFitView).not.toHaveBeenCalled()
    })

    it('clears previous district layers and boundaries when returning to country scope', async () => {
      appendContainer()
      const { mockMap, mockCountryLayer, mockProvinceLayer, mockPolygon } = installAmapMock()
      const { AmapRenderer } = await importAmapModule()
      const renderer = new AmapRenderer()

      await renderer.init('container')
      ;(renderer as any).setScope({ level: 'province', name: '广东省', adcode: '440000' })
      ;(renderer as any).setScope({ level: 'country' })

      expect(mockMap.remove).toHaveBeenCalledWith(mockProvinceLayer)
      expect(mockMap.remove).toHaveBeenCalledWith([mockPolygon])
      expect(mockMap.add).toHaveBeenCalledWith(mockCountryLayer)
    })
  })

  describe('onCitySelect', () => {
    it('stores the handler without throwing', async () => {
      const { AmapRenderer } = await importAmapModule()
      const handler = vi.fn()

      expect(() => new AmapRenderer().onCitySelect(handler)).not.toThrow()
    })
  })

  describe('member markers', () => {
    it('renders independent markers with static content and emits only the selected member id', async () => {
      appendContainer()
      const { mockAMap, mockMap, findMarker } = installAmapMock()
      const { AmapRenderer } = await importAmapModule()
      const renderer = new AmapRenderer()
      const handler = vi.fn()

      await renderer.init('container')
      renderer.onMemberSelect(handler)
      renderer.setMemberMarkers([{ memberId: 'member-1', longitude: 114.0579, latitude: 22.5431 }])

      const memberMarker = findMarker((options) =>
        options.content.includes('amap-member-pin')
        && options.position[0] === 114.0579
        && options.position[1] === 22.5431,
      )
      expect(mockAMap.Marker).toHaveBeenCalledWith(expect.objectContaining({
        position: [114.0579, 22.5431],
        content: expect.stringContaining('width: 18px'),
        zIndex: 130,
      }))
      const content = mockAMap.Marker.mock.calls[0][0].content as string
      expect(content).toContain('height: 18px')
      expect(content).toContain('background:')
      expect(content).toContain('border:')
      expect(content).toContain('box-shadow:')
      expect(content).not.toContain('member-1')
      expect(content).not.toContain('李同学')
      expect(mockMap.add).toHaveBeenCalledWith([memberMarker])

      const clickHandler = memberMarker.on.mock.calls.find((call: unknown[]) => call[0] === 'click')?.[1]
      clickHandler()
      expect(handler).toHaveBeenCalledWith({ memberId: 'member-1' })

      renderer.destroy()
      clickHandler()
      expect(handler).toHaveBeenCalledTimes(1)
    })

    it('keeps city and member marker lifecycles isolated and clears both on destroy', async () => {
      appendContainer()
      const { findMarker, mockMap } = installAmapMock()
      const { AmapRenderer } = await importAmapModule()
      const renderer = new AmapRenderer()

      await renderer.init('container')
      renderer.setMarkers([{
        cityCode: 'shenzhen',
        cityName: '深圳',
        longitude: 114.0579,
        latitude: 22.5431,
        visibleMemberCount: 1,
        openToMeetCount: 1,
      }])
      renderer.setMemberMarkers([{ memberId: 'member-1', longitude: 114.0579, latitude: 22.5431 }])
      const firstCityMarker = findMarker((options) =>
        options.content.includes('amap-city-pin')
        && options.position[0] === 114.0579
        && options.position[1] === 22.5431,
      )
      const firstMemberMarker = findMarker((options) =>
        options.content.includes('amap-member-pin')
        && options.position[0] === 114.0579
        && options.position[1] === 22.5431,
      )

      mockMap.remove.mockClear()
      renderer.setMemberMarkers([{ memberId: 'member-2', longitude: 114.058, latitude: 22.544 }])
      const secondMemberMarker = findMarker((options) =>
        options.content.includes('amap-member-pin')
        && options.position[0] === 114.058
        && options.position[1] === 22.544,
      )
      expect(mockMap.remove).toHaveBeenCalledWith(firstMemberMarker)
      expect(mockMap.remove).not.toHaveBeenCalledWith(firstCityMarker)

      mockMap.remove.mockClear()
      renderer.setMarkers([{
        cityCode: 'guangzhou',
        cityName: '广州',
        longitude: 113.2644,
        latitude: 23.1291,
        visibleMemberCount: 1,
        openToMeetCount: 1,
      }])
      const secondCityMarker = findMarker((options) =>
        options.content.includes('amap-city-pin')
        && options.position[0] === 113.2644
        && options.position[1] === 23.1291,
      )
      expect(mockMap.remove).toHaveBeenCalledWith(firstCityMarker)
      expect(mockMap.remove).not.toHaveBeenCalledWith(secondMemberMarker)

      mockMap.remove.mockClear()
      renderer.destroy()
      expect(mockMap.remove).toHaveBeenCalledWith(secondCityMarker)
      expect(mockMap.remove).toHaveBeenCalledWith(secondMemberMarker)
    })

    it('removes members without replacing city markers or adding an empty marker layer', async () => {
      appendContainer()
      const { findMarker, mockMap } = installAmapMock()
      const { AmapRenderer } = await importAmapModule()
      const renderer = new AmapRenderer()

      await renderer.init('container')
      renderer.setMarkers([{
        cityCode: 'shenzhen',
        cityName: '深圳',
        longitude: 114.0579,
        latitude: 22.5431,
        visibleMemberCount: 1,
        openToMeetCount: 1,
      }])
      renderer.setMemberMarkers([{ memberId: 'member-1', longitude: 114.0579, latitude: 22.5431 }])
      const cityMarker = findMarker((options) => options.content.includes('amap-city-pin'))
      const memberMarker = findMarker((options) => options.content.includes('amap-member-pin'))

      mockMap.remove.mockClear()
      mockMap.add.mockClear()
      renderer.setMemberMarkers([])

      expect(mockMap.remove).toHaveBeenCalledWith(memberMarker)
      expect(mockMap.remove).not.toHaveBeenCalledWith(cityMarker)
      expect(mockMap.add).not.toHaveBeenCalled()
    })

    it('ignores click events from member markers replaced by a newer layer', async () => {
      appendContainer()
      const { findMarker } = installAmapMock()
      const { AmapRenderer } = await importAmapModule()
      const renderer = new AmapRenderer()
      const handler = vi.fn()

      await renderer.init('container')
      renderer.onMemberSelect(handler)
      renderer.setMemberMarkers([{ memberId: 'member-old', longitude: 114.0579, latitude: 22.5431 }])
      const oldMarker = findMarker((options) =>
        options.content.includes('amap-member-pin')
        && options.position[0] === 114.0579,
      )
      const oldClickHandler = oldMarker.on.mock.calls.find((call: unknown[]) => call[0] === 'click')?.[1]

      renderer.setMemberMarkers([{ memberId: 'member-current', longitude: 114.058, latitude: 22.544 }])
      const currentMarker = findMarker((options) =>
        options.content.includes('amap-member-pin')
        && options.position[0] === 114.058,
      )
      const currentClickHandler = currentMarker.on.mock.calls.find((call: unknown[]) => call[0] === 'click')?.[1]

      oldClickHandler()
      expect(handler).not.toHaveBeenCalled()
      currentClickHandler()
      expect(handler).toHaveBeenCalledWith({ memberId: 'member-current' })
    })
  })

  describe('map controls', () => {
    it('zooms by delta with bounded zoom levels', async () => {
      appendContainer()
      const { mockMap } = installAmapMock()
      const { AmapRenderer } = await importAmapModule()
      const renderer = new AmapRenderer()

      await renderer.init('container')
      renderer.zoom(1)
      renderer.zoom(-10)

      expect(mockMap.setZoom).toHaveBeenNthCalledWith(1, 5)
      expect(mockMap.setZoom).toHaveBeenNthCalledWith(2, 3)
    })

    it('resets view to markers when markers exist', async () => {
      appendContainer()
      const { mockMap } = installAmapMock()
      const { AmapRenderer } = await importAmapModule()
      const renderer = new AmapRenderer()

      await renderer.init('container')
      renderer.setMarkers([{
        cityCode: 'beijing',
        cityName: '北京',
        longitude: 116.4074,
        latitude: 39.9042,
        visibleMemberCount: 31,
        openToMeetCount: 18,
      }])
      vi.clearAllMocks()
      renderer.resetView()

      expect(mockMap.setFitView).toHaveBeenCalledWith(expect.any(Array), false, [60, 60, 60, 60])
      expect(mockMap.setZoomAndCenter).not.toHaveBeenCalled()
    })

    it('resets view to the default China view without markers', async () => {
      appendContainer()
      const { mockMap } = installAmapMock()
      const { AmapRenderer } = await importAmapModule()
      const renderer = new AmapRenderer()

      await renderer.init('container')
      renderer.resetView()

      expect(mockMap.setZoomAndCenter).toHaveBeenCalledWith(4, [104.0, 35.0])
    })
  })

  describe('destroy', () => {
    it('calls map.destroy when map exists', async () => {
      appendContainer()
      const { mockMap } = installAmapMock()
      const { AmapRenderer } = await importAmapModule()
      const renderer = new AmapRenderer()

      await renderer.init('container')
      renderer.destroy()

      expect(mockMap.destroy).toHaveBeenCalled()
    })
  })
})

describe('createAmapRenderer', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    document.head.innerHTML = ''
    delete (window as any).AMap
    delete (window as any)._AMapSecurityConfig
    delete (window as any).__YM_RUNTIME_CONFIG__
    vi.stubEnv('VITE_AMAP_WEB_KEY', 'test-key')
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
  })

  it('returns unavailable when AMap fails to load', async () => {
    vi.stubEnv('VITE_AMAP_WEB_KEY', '')
    const { createAmapRenderer } = await importAmapModule()

    const result = await createAmapRenderer('container')

    expect(result.result).toBe('unavailable')
    expect(result.renderer).toBeNull()
  })

  it('returns ok when AMap loads successfully', async () => {
    appendContainer()
    installAmapMock()
    const { createAmapRenderer } = await importAmapModule()

    const result = await createAmapRenderer('container')

    expect(result.result).toBe('ok')
    expect(result.renderer).not.toBeNull()
  })

  it('does not print the AMap script url unless debug logging is enabled', async () => {
    appendContainer()
    const { mockAMap } = createAmapMock()
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => undefined)
    const appendChild = document.head.appendChild.bind(document.head)
    vi.spyOn(document.head, 'appendChild').mockImplementation((node: Node) => {
      const result = appendChild(node)
      if (node instanceof HTMLScriptElement) {
        const callback = new URL(node.src).searchParams.get('callback')
        ;(window as any).AMap = mockAMap
        if (callback) (window as any)[callback]?.()
      }
      return result
    })
    const { createAmapRenderer } = await importAmapModule()

    const result = await createAmapRenderer('container')

    expect(result.result).toBe('ok')
    expect(logSpy).not.toHaveBeenCalled()
  })
})
