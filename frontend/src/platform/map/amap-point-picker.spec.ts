import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AddressCascadeValue } from '@/components/ym-address-cascade/address-data'

type Point = [number, number]

interface MockMap {
  destroy: ReturnType<typeof vi.fn>
  getCenter: ReturnType<typeof vi.fn>
  off: ReturnType<typeof vi.fn>
  on: ReturnType<typeof vi.fn>
  setCenter: ReturnType<typeof vi.fn>
  setStatus?: ReturnType<typeof vi.fn>
}

function createAddress(overrides: Partial<AddressCascadeValue> = {}): AddressCascadeValue {
  return {
    province: '上海市',
    provinceCode: '310000',
    city: '上海市',
    cityCode: '310100',
    cityAdcode: '310100',
    district: '浦东新区',
    districtCode: '310115',
    ...overrides,
  }
}

function createAmapMock() {
  let center: Point = [121.5, 31.2]
  let mapContainer: HTMLElement | null = null
  const handlers = new Map<string, (event?: unknown) => void>()
  const mockMap: MockMap = {
    destroy: vi.fn(),
    getCenter: vi.fn(() => ({
      getLng: () => center[0],
      getLat: () => center[1],
    })),
    off: vi.fn((event: string) => handlers.delete(event)),
    on: vi.fn((event: string, handler: (event?: unknown) => void) => handlers.set(event, handler)),
    setCenter: vi.fn((nextCenter: Point) => {
      center = nextCenter
    }),
    setStatus: vi.fn(),
  }
  const AMap = {
    Map: vi.fn((container: HTMLElement, options: { center: Point }) => {
      center = options.center
      mapContainer = container
      return mockMap
    }),
  }

  return {
    AMap,
    mockMap,
    getMapContainer() {
      return mapContainer
    },
    emit(event: 'click' | 'moveend', payload?: unknown) {
      handlers.get(event)?.(payload)
    },
    getHandler(event: 'click' | 'moveend') {
      return handlers.get(event)
    },
    setActualCenter(nextCenter: Point) {
      center = nextCenter
    },
  }
}

function appendContainer(id = 'point-picker-map') {
  const element = document.createElement('div')
  element.id = id
  document.body.appendChild(element)
  return element
}

function createDeferred<T>() {
  let resolve: ((value: T) => void) | undefined
  const promise = new Promise<T>((resolvePromise) => {
    resolve = resolvePromise
  })
  return {
    promise,
    resolve(value: T) {
      resolve?.(value)
    },
  }
}

async function createPicker(options: {
  reverseGeocodeAddress?: ReturnType<typeof vi.fn>,
} = {}) {
  const { AmapPointPicker } = await import('@/platform/map/amap-point-picker')
  const amap = createAmapMock()
  const reverseGeocodeAddress = options.reverseGeocodeAddress || vi.fn(async (longitude: number, latitude: number) => ({
    longitude,
    latitude,
    address: createAddress(),
  }))
  const picker = new AmapPointPicker({
    loadAmapSdk: vi.fn(async () => amap.AMap),
    reverseGeocodeAddress,
  })
  return { amap, picker, reverseGeocodeAddress }
}

describe('AmapPointPicker', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    vi.resetModules()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('sets the map center to the real click coordinate', async () => {
    const container = appendContainer()
    const { amap, picker } = await createPicker()

    await picker.init(container, [121.5, 31.2])
    amap.emit('click', {
      lnglat: { getLng: () => 121.52, getLat: () => 31.21 },
    })

    expect(amap.mockMap.setCenter).toHaveBeenCalledWith([121.52, 31.21])
  })

  it('applies a pre-init disabled interaction state and preserves it across reinitialization', async () => {
    const { amap, picker } = await createPicker()
    const disabledStatus = {
      dragEnable: false,
      keyboardEnable: false,
      doubleClickZoom: false,
      zoomEnable: false,
      scrollWheel: false,
      touchZoom: false,
      jogEnable: false,
    }

    expect(() => picker.setInteractionEnabled(false)).not.toThrow()
    await picker.init(appendContainer(), [121.5, 31.2])
    expect(amap.mockMap.setStatus).toHaveBeenLastCalledWith(disabledStatus)

    await picker.init(appendContainer('replacement'), [121.6, 31.3])
    expect(amap.mockMap.setStatus).toHaveBeenCalledTimes(2)
    expect(amap.mockMap.setStatus).toHaveBeenLastCalledWith(disabledStatus)
  })

  it('synchronizes initialized map interactions when enabled state changes', async () => {
    const { amap, picker } = await createPicker()
    await picker.init(appendContainer(), [121.5, 31.2])

    expect(amap.mockMap.setStatus).toHaveBeenLastCalledWith(expect.objectContaining({
      dragEnable: true,
      keyboardEnable: true,
      doubleClickZoom: true,
      zoomEnable: true,
      scrollWheel: true,
    }))

    picker.setInteractionEnabled(false)
    expect(amap.mockMap.setStatus).toHaveBeenLastCalledWith(expect.objectContaining({
      dragEnable: false,
      keyboardEnable: false,
      doubleClickZoom: false,
      zoomEnable: false,
      scrollWheel: false,
    }))

    picker.setInteractionEnabled(true)
    expect(amap.mockMap.setStatus).toHaveBeenLastCalledWith(expect.objectContaining({
      dragEnable: true,
      keyboardEnable: true,
      doubleClickZoom: true,
      zoomEnable: true,
      scrollWheel: true,
    }))
  })

  it('safely degrades when the SDK map has no setStatus capability', async () => {
    const { amap, picker } = await createPicker()
    delete amap.mockMap.setStatus

    picker.setInteractionEnabled(false)
    await expect(picker.init(appendContainer(), [121.5, 31.2])).resolves.toBeUndefined()
    expect(() => picker.setInteractionEnabled(true)).not.toThrow()
  })

  it('notifies the latest center-change handler without SDK data for click, nudge, and valid moveend', async () => {
    const { amap, picker } = await createPicker()
    const firstHandler = vi.fn()
    const latestHandler = vi.fn()

    picker.onCenterChange(firstHandler)
    await picker.init(appendContainer(), [121.5, 31.2])
    amap.emit('click', {
      lnglat: { getLng: () => 121.52, getLat: () => 31.21 },
      technicalSecret: 'sdk-payload',
    })
    expect(firstHandler).toHaveBeenCalledTimes(1)
    expect(firstHandler).toHaveBeenLastCalledWith()

    picker.onCenterChange(latestHandler)
    picker.nudge('up')
    amap.setActualCenter([121.53, 31.22])
    amap.emit('moveend', { technicalSecret: 'sdk-payload' })

    expect(firstHandler).toHaveBeenCalledTimes(1)
    expect(latestHandler).toHaveBeenCalledTimes(2)
    expect(latestHandler).toHaveBeenNthCalledWith(1)
    expect(latestHandler).toHaveBeenNthCalledWith(2)
  })

  it('does not notify from invalid or destroyed map events', async () => {
    const { amap, picker } = await createPicker()
    const handler = vi.fn()

    picker.onCenterChange(handler)
    await picker.init(appendContainer(), [121.5, 31.2])
    amap.emit('click', { lnglat: { getLng: () => 181, getLat: () => 91 } })
    amap.setActualCenter([181, 91])
    amap.emit('moveend')
    expect(handler).not.toHaveBeenCalled()

    const staleClickHandler = amap.getHandler('click')
    picker.destroy()
    staleClickHandler?.({ lnglat: { getLng: () => 121.52, getLat: () => 31.21 } })

    expect(handler).not.toHaveBeenCalled()
  })

  it('expires a pending confirmation when a valid click changes the selection', async () => {
    const pendingReverse = createDeferred<{ longitude: number, latitude: number, address: AddressCascadeValue }>()
    const { amap, picker } = await createPicker({
      reverseGeocodeAddress: vi.fn(() => pendingReverse.promise),
    })

    await picker.init(appendContainer(), [121.5, 31.2])
    picker.setExpectedAddress({ cityCode: '310100', districtCode: '310115' })
    const confirmation = picker.confirmCenter()
    amap.emit('click', { lnglat: { getLng: () => 121.51, getLat: () => 31.21 } })
    pendingReverse.resolve({ longitude: 121.5, latitude: 31.2, address: createAddress() })

    await expect(confirmation).rejects.toThrow('选点结果已过期')
  })

  it('expires a pending confirmation when a nudge changes the selection', async () => {
    const pendingReverse = createDeferred<{ longitude: number, latitude: number, address: AddressCascadeValue }>()
    const { picker } = await createPicker({
      reverseGeocodeAddress: vi.fn(() => pendingReverse.promise),
    })

    await picker.init(appendContainer(), [121.5, 31.2])
    picker.setExpectedAddress({ cityCode: '310100', districtCode: '310115' })
    const confirmation = picker.confirmCenter()
    picker.nudge('up')
    pendingReverse.resolve({ longitude: 121.5, latitude: 31.2, address: createAddress() })

    await expect(confirmation).rejects.toThrow('选点结果已过期')
  })

  it('expires a pending confirmation when moveend changes the selection', async () => {
    const pendingReverse = createDeferred<{ longitude: number, latitude: number, address: AddressCascadeValue }>()
    const { amap, picker } = await createPicker({
      reverseGeocodeAddress: vi.fn(() => pendingReverse.promise),
    })

    await picker.init(appendContainer(), [121.5, 31.2])
    picker.setExpectedAddress({ cityCode: '310100', districtCode: '310115' })
    const confirmation = picker.confirmCenter()
    amap.setActualCenter([121.51, 31.21])
    amap.emit('moveend')
    pendingReverse.resolve({ longitude: 121.5, latitude: 31.2, address: createAddress() })

    await expect(confirmation).rejects.toThrow('选点结果已过期')
  })

  it('confirms the actual latest map center after moveend', async () => {
    const { amap, picker, reverseGeocodeAddress } = await createPicker()

    await picker.init(appendContainer(), [121.5, 31.2])
    picker.setExpectedAddress({ cityCode: '310100', districtCode: '310115' })
    amap.setActualCenter([121.533333, 31.244444])
    amap.emit('moveend')

    await expect(picker.confirmCenter()).resolves.toMatchObject({
      longitude: 121.533333,
      latitude: 31.244444,
    })
    expect(amap.mockMap.getCenter).toHaveBeenCalled()
    expect(reverseGeocodeAddress).toHaveBeenCalledWith(121.533333, 31.244444)
  })

  it.each([
    ['up', [121.5, 31.2005]],
    ['down', [121.5, 31.1995]],
    ['left', [121.4995, 31.2]],
    ['right', [121.5005, 31.2]],
  ] as const)('nudges %s predictably', async (direction, expectedCenter) => {
    const { amap, picker } = await createPicker()

    await picker.init(appendContainer(), [121.5, 31.2])
    picker.nudge(direction)

    expect(amap.mockMap.setCenter).toHaveBeenLastCalledWith(expectedCenter)
  })

  it('clamps a nudge to supported coordinate bounds', async () => {
    const { amap, picker } = await createPicker()

    await picker.init(appendContainer(), [136, 54])
    picker.nudge('up')
    picker.nudge('right')

    expect(amap.mockMap.setCenter).toHaveBeenNthCalledWith(1, [136, 54])
    expect(amap.mockMap.setCenter).toHaveBeenNthCalledWith(2, [136, 54])
  })

  it('explicitly reverse geocodes only when confirmation is requested', async () => {
    const { picker, reverseGeocodeAddress } = await createPicker()

    await picker.init(appendContainer(), [121.5, 31.2])
    picker.setExpectedAddress({ cityCode: '310100', districtCode: '310115' })
    expect(reverseGeocodeAddress).not.toHaveBeenCalled()

    await picker.confirmCenter()

    expect(reverseGeocodeAddress).toHaveBeenCalledTimes(1)
  })

  it('accepts only a reverse-geocoded address matching both expected codes', async () => {
    const { picker } = await createPicker()

    await picker.init(appendContainer(), [121.5, 31.2])
    picker.setExpectedAddress({ cityCode: '310100', districtCode: '310115' })

    await expect(picker.confirmCenter()).resolves.toMatchObject({
      address: { cityCode: '310100', districtCode: '310115' },
    })
  })

  it('rejects an address that mismatches the expected district without changing the expectation', async () => {
    const reverseGeocodeAddress = vi.fn()
      .mockResolvedValueOnce({
        longitude: 121.5,
        latitude: 31.2,
        address: createAddress({ district: '黄浦区', districtCode: '310101' }),
      })
      .mockResolvedValueOnce({
        longitude: 121.5,
        latitude: 31.2,
        address: createAddress(),
      })
    const { picker } = await createPicker({ reverseGeocodeAddress })

    await picker.init(appendContainer(), [121.5, 31.2])
    picker.setExpectedAddress({ cityCode: '310100', districtCode: '310115' })

    await expect(picker.confirmCenter()).rejects.toThrow('选点不在所选城市或区县内')
    await expect(picker.confirmCenter()).resolves.toMatchObject({
      address: { cityCode: '310100', districtCode: '310115' },
    })
  })

  it('rejects when expected address has not been set', async () => {
    const { picker } = await createPicker()

    await picker.init(appendContainer(), [121.5, 31.2])

    await expect(picker.confirmCenter()).rejects.toThrow('请先选择所在城市和区县')
  })

  it('surfaces SDK loading and reverse-geocode failures', async () => {
    const { AmapPointPicker } = await import('@/platform/map/amap-point-picker')
    const picker = new AmapPointPicker({
      loadAmapSdk: vi.fn(async () => { throw new Error('SDK 加载失败') }),
    })

    await expect(picker.init(appendContainer(), [121.5, 31.2])).rejects.toThrow('SDK 加载失败')

    const failing = await createPicker({
      reverseGeocodeAddress: vi.fn(async () => { throw new Error('逆地理编码失败') }),
    })
    await failing.picker.init(appendContainer('second'), [121.5, 31.2])
    failing.picker.setExpectedAddress({ cityCode: '310100', districtCode: '310115' })

    await expect(failing.picker.confirmCenter()).rejects.toThrow('逆地理编码失败')
  })

  it('rejects nudge and confirmation before initialization', async () => {
    const { AmapPointPicker } = await import('@/platform/map/amap-point-picker')
    const picker = new AmapPointPicker()

    expect(() => picker.nudge('up')).toThrow('地图选点器尚未初始化')
    await expect(picker.confirmCenter()).rejects.toThrow('地图选点器尚未初始化')
  })

  it('does not revive a map when destroy happens while the SDK is loading', async () => {
    const { AmapPointPicker } = await import('@/platform/map/amap-point-picker')
    const pendingSdk = createDeferred<any>()
    const amap = createAmapMock()
    const picker = new AmapPointPicker({ loadAmapSdk: vi.fn(() => pendingSdk.promise) })

    const initializing = picker.init(appendContainer(), [121.5, 31.2])
    picker.destroy()
    pendingSdk.resolve(amap.AMap)

    await expect(initializing).rejects.toThrow('地图选点器初始化已过期')
    expect(amap.AMap.Map).not.toHaveBeenCalled()
    expect(amap.mockMap.destroy).not.toHaveBeenCalled()
  })

  it('waits for a delayed string id container before creating the map', async () => {
    vi.useFakeTimers()
    const { amap, picker } = await createPicker()
    const initializing = picker.init('late-map', [121.5, 31.2])
    setTimeout(() => appendContainer('late-map'), 60)

    await vi.advanceTimersByTimeAsync(100)
    await initializing

    expect(amap.AMap.Map).toHaveBeenCalledWith(document.getElementById('late-map'), expect.any(Object))
  })

  it('creates an internal native div for a non-div map host', async () => {
    const host = document.createElement('uni-view') as HTMLElement
    document.body.appendChild(host)
    const { amap, picker } = await createPicker()

    await picker.init(host, [121.5, 31.2])

    const nativeContainer = amap.getMapContainer()
    expect(nativeContainer).not.toBe(host)
    expect(nativeContainer?.tagName).toBe('DIV')
    expect(host.contains(nativeContainer)).toBe(true)
  })

  it('keeps a newer initialization when an older SDK load completes late', async () => {
    const { AmapPointPicker } = await import('@/platform/map/amap-point-picker')
    const firstSdk = createDeferred<any>()
    const secondSdk = createDeferred<any>()
    const firstAmap = createAmapMock()
    const secondAmap = createAmapMock()
    const loadAmapSdk = vi.fn()
      .mockImplementationOnce(() => firstSdk.promise)
      .mockImplementationOnce(() => secondSdk.promise)
    const picker = new AmapPointPicker({
      loadAmapSdk,
    })

    const firstInitialization = picker.init(appendContainer('first'), [121.5, 31.2])
    await Promise.resolve()
    expect(loadAmapSdk).toHaveBeenCalledTimes(1)
    const secondInitialization = picker.init(appendContainer('second'), [121.6, 31.3])
    secondSdk.resolve(secondAmap.AMap)
    await secondInitialization
    const firstRejection = expect(firstInitialization).rejects.toThrow('地图选点器初始化已过期')
    firstSdk.resolve(firstAmap.AMap)

    await firstRejection
    expect(firstAmap.AMap.Map).not.toHaveBeenCalled()
    picker.nudge('up')
    expect(secondAmap.mockMap.setCenter).toHaveBeenLastCalledWith([121.6, 31.3005])
  })

  it('cleans up a local map when the second listener registration throws', async () => {
    const { AmapPointPicker } = await import('@/platform/map/amap-point-picker')
    const amap = createAmapMock()
    amap.mockMap.on
      .mockImplementationOnce(() => undefined)
      .mockImplementationOnce(() => { throw new Error('moveend 监听失败') })
    const picker = new AmapPointPicker({ loadAmapSdk: vi.fn(async () => amap.AMap) })

    await expect(picker.init(appendContainer(), [121.5, 31.2])).rejects.toThrow('moveend 监听失败')

    expect(amap.mockMap.off).toHaveBeenCalledWith('click', expect.any(Function))
    expect(amap.mockMap.off).toHaveBeenCalledWith('moveend', expect.any(Function))
    expect(amap.mockMap.destroy).toHaveBeenCalledTimes(1)
  })

  it('invalidates an older concurrent confirmation when its reverse geocode resolves late', async () => {
    let resolveFirst: ((value: { longitude: number, latitude: number, address: AddressCascadeValue }) => void) | undefined
    const reverseGeocodeAddress = vi.fn()
      .mockImplementationOnce(() => new Promise((resolve) => { resolveFirst = resolve }))
      .mockResolvedValueOnce({ longitude: 121.5, latitude: 31.2, address: createAddress() })
    const { picker } = await createPicker({ reverseGeocodeAddress })

    await picker.init(appendContainer(), [121.5, 31.2])
    picker.setExpectedAddress({ cityCode: '310100', districtCode: '310115' })
    const first = picker.confirmCenter()
    const second = picker.confirmCenter()

    await expect(second).resolves.toMatchObject({ address: { districtCode: '310115' } })
    resolveFirst?.({ longitude: 121.5, latitude: 31.2, address: createAddress() })
    await expect(first).rejects.toThrow('选点结果已过期')
  })

  it('invalidates in-flight confirmation and cleans map listeners when destroyed', async () => {
    let resolveReverse: ((value: { longitude: number, latitude: number, address: AddressCascadeValue }) => void) | undefined
    const { amap, picker } = await createPicker({
      reverseGeocodeAddress: vi.fn(() => new Promise((resolve) => { resolveReverse = resolve })),
    })

    await picker.init(appendContainer(), [121.5, 31.2])
    picker.setExpectedAddress({ cityCode: '310100', districtCode: '310115' })
    const confirmation = picker.confirmCenter()
    picker.destroy()
    picker.destroy()
    resolveReverse?.({ longitude: 121.5, latitude: 31.2, address: createAddress() })

    await expect(confirmation).rejects.toThrow('选点结果已过期')
    expect(amap.mockMap.off).toHaveBeenCalledWith('click', expect.any(Function))
    expect(amap.mockMap.off).toHaveBeenCalledWith('moveend', expect.any(Function))
    expect(amap.mockMap.destroy).toHaveBeenCalledTimes(1)
  })

  it.each(['click', 'moveend', 'destroy'] as const)(
    'continues best-effort cleanup and can reinitialize when %s release throws',
    async (failingRelease) => {
      const { amap, picker } = await createPicker()
      await picker.init(appendContainer(), [121.5, 31.2])
      amap.mockMap.off.mockImplementation((event: string) => {
        if (event === failingRelease) throw new Error(`${event} 清理失败`)
      })
      if (failingRelease === 'destroy') {
        amap.mockMap.destroy.mockImplementation(() => { throw new Error('销毁失败') })
      }

      expect(() => picker.destroy()).not.toThrow()
      expect(amap.mockMap.off).toHaveBeenCalledWith('click', expect.any(Function))
      expect(amap.mockMap.off).toHaveBeenCalledWith('moveend', expect.any(Function))
      expect(amap.mockMap.destroy).toHaveBeenCalledTimes(1)
      await expect(picker.init(appendContainer(`retry-${failingRelease}`), [121.5, 31.2])).resolves.toBeUndefined()
    },
  )

  it('preserves a listener registration failure when best-effort cleanup also fails', async () => {
    const { AmapPointPicker } = await import('@/platform/map/amap-point-picker')
    const amap = createAmapMock()
    amap.mockMap.on.mockImplementation(() => { throw new Error('监听注册失败') })
    amap.mockMap.off.mockImplementation(() => { throw new Error('解绑失败') })
    amap.mockMap.destroy.mockImplementation(() => { throw new Error('销毁失败') })
    const picker = new AmapPointPicker({ loadAmapSdk: vi.fn(async () => amap.AMap) })

    await expect(picker.init(appendContainer(), [121.5, 31.2])).rejects.toThrow('监听注册失败')

    expect(amap.mockMap.off).toHaveBeenCalledWith('click', expect.any(Function))
    expect(amap.mockMap.destroy).toHaveBeenCalledTimes(1)
  })

  it('rejects invalid coordinates and missing map containers without creating a map', async () => {
    vi.useFakeTimers()
    const { AmapPointPicker } = await import('@/platform/map/amap-point-picker')
    const amap = createAmapMock()
    const picker = new AmapPointPicker({ loadAmapSdk: vi.fn(async () => amap.AMap) })

    const missing = picker.init('missing', [121.5, 31.2])
    const missingRejection = expect(missing).rejects.toThrow('地图容器不存在')
    await vi.advanceTimersByTimeAsync(3100)
    await missingRejection
    await expect(picker.init(appendContainer(), [137, 31.2])).rejects.toThrow('地图中心坐标无效')
    expect(amap.AMap.Map).not.toHaveBeenCalled()
  })

  it('returns only controlled candidate data without raw formatted address, street, or POI fields', async () => {
    const unsafeAddress = {
      ...createAddress(),
      formattedAddress: '世纪大道100号',
      street: '世纪大道',
      pois: [{ name: '东方明珠' }],
    } as AddressCascadeValue
    const { picker } = await createPicker({
      reverseGeocodeAddress: vi.fn(async () => ({
        longitude: 121.5,
        latitude: 31.2,
        address: unsafeAddress,
      })),
    })

    await picker.init(appendContainer(), [121.5, 31.2])
    picker.setExpectedAddress({ cityCode: '310100', districtCode: '310115' })
    const candidate = await picker.confirmCenter()

    expect(JSON.stringify(candidate)).not.toContain('世纪大道100号')
    expect(JSON.stringify(candidate)).not.toContain('世纪大道')
    expect(JSON.stringify(candidate)).not.toContain('东方明珠')
  })
})
