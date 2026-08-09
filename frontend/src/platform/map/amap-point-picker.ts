import type { AddressCascadeValue } from '@/components/ym-address-cascade/address-data'
import { loadAmapSdk } from '@/platform/amap-loader'
import {
  reverseGeocodeAddress,
  type ReverseGeocodedAddress,
} from '@/platform/location/reverse-geocode'
import type {
  MapPointCandidate,
  MapPointNudgeDirection,
  MapPointPicker,
} from './point-picker-types'

type Point = [number, number]

interface AmapLngLatLike {
  getLng?: () => number
  getLat?: () => number
  lng?: number
  lat?: number
}

interface AmapMapLike {
  destroy(): void
  getCenter(): AmapLngLatLike
  off?(event: 'click' | 'moveend', handler: (event?: unknown) => void): void
  on(event: 'click' | 'moveend', handler: (event?: unknown) => void): void
  setCenter(center: Point): void
}

interface AmapSdkLike {
  Map: new (container: HTMLElement, options: {
    center: Point
    zoom: number
    mapStyle: string
  }) => AmapMapLike
}

interface ExpectedAddressCodes {
  cityCode: string
  districtCode: string
}

/** 测试时可注入 SDK 与受控逆地理编码；生产调用始终复用共享实现。 */
export interface AmapPointPickerDependencies {
  loadAmapSdk?: () => Promise<AmapSdkLike>
  reverseGeocodeAddress?: (longitude: number, latitude: number) => Promise<ReverseGeocodedAddress>
}

const CHINA_LONGITUDE_RANGE = [73, 136] as const
const CHINA_LATITUDE_RANGE = [3, 54] as const
const DEFAULT_ZOOM = 15
const NUDGE_DELTA = 0.0005

/**
 * 高德地图手动选点适配器。
 *
 * 该适配器只暴露由应用地址目录约束过的候选信息；高德的详细地址、街道与
 * POI 从不跨过此边界。
 */
export class AmapPointPicker implements MapPointPicker {
  private readonly loadSdk: () => Promise<AmapSdkLike>
  private readonly reverseGeocode: (longitude: number, latitude: number) => Promise<ReverseGeocodedAddress>
  private map: AmapMapLike | null = null
  private clickHandler: ((event?: unknown) => void) | null = null
  private moveendHandler: ((event?: unknown) => void) | null = null
  private expectedAddress: ExpectedAddressCodes | null = null
  private generation = 0
  private initializationGeneration = 0

  constructor(dependencies: AmapPointPickerDependencies = {}) {
    this.loadSdk = dependencies.loadAmapSdk || loadAmapSdk
    this.reverseGeocode = dependencies.reverseGeocodeAddress || reverseGeocodeAddress
  }

  async init(container: HTMLElement | string, center: Point): Promise<void> {
    const element = resolveContainer(container)
    assertSupportedPoint(center[0], center[1], '地图中心坐标无效')
    this.destroy()
    const initializationGeneration = ++this.initializationGeneration
    let map: AmapMapLike | null = null
    let clickHandler: ((event?: unknown) => void) | null = null
    let moveendHandler: ((event?: unknown) => void) | null = null
    let hasClickHandler = false
    let hasMoveendHandler = false

    try {
      const AMap = await this.loadSdk()
      this.assertCurrentInitialization(initializationGeneration)
      const createdMap = new AMap.Map(element, {
        center: normalizePoint(center[0], center[1]),
        zoom: DEFAULT_ZOOM,
        mapStyle: 'amap://styles/whitesmoke',
      })
      map = createdMap
      this.assertCurrentInitialization(initializationGeneration)
      clickHandler = (event?: unknown) => {
        const point = extractClickPoint(event)
        if (!point || !isSupportedPoint(point[0], point[1])) return
        createdMap.setCenter(point)
      }
      moveendHandler = () => {
        // 高德惯性移动后以真实地图中心为准；确认时仍会再次读取 getCenter。
        readMapCenter(createdMap)
      }

      hasClickHandler = true
      createdMap.on('click', clickHandler)
      this.assertCurrentInitialization(initializationGeneration)
      hasMoveendHandler = true
      createdMap.on('moveend', moveendHandler)
      this.assertCurrentInitialization(initializationGeneration)
      this.map = map
      this.clickHandler = clickHandler
      this.moveendHandler = moveendHandler
    } catch (error) {
      cleanupMap(map, clickHandler, hasClickHandler, moveendHandler, hasMoveendHandler)
      if (initializationGeneration !== this.initializationGeneration) {
        throw new Error('地图选点器初始化已过期')
      }
      throw error
    }
  }

  setExpectedAddress(value: Pick<AddressCascadeValue, 'cityCode' | 'districtCode'>): void {
    this.expectedAddress = {
      cityCode: value.cityCode?.trim() || '',
      districtCode: value.districtCode?.trim() || '',
    }
    this.generation += 1
  }

  nudge(direction: MapPointNudgeDirection): void {
    const map = this.requireMap()
    const [longitude, latitude] = readMapCenter(map)
    const next = nudgePoint(longitude, latitude, direction)
    map.setCenter(next)
  }

  async confirmCenter(): Promise<MapPointCandidate> {
    const map = this.requireMap()
    const expected = this.expectedAddress
    if (!expected?.cityCode || !expected.districtCode) {
      throw new Error('请先选择所在城市和区县')
    }

    const generation = ++this.generation
    const [longitude, latitude] = readMapCenter(map)
    let result: ReverseGeocodedAddress
    try {
      result = await this.reverseGeocode(longitude, latitude)
    } catch (error) {
      this.assertCurrentGeneration(generation)
      throw error
    }
    this.assertCurrentGeneration(generation)

    if (
      result.address.cityCode !== expected.cityCode
      || result.address.districtCode !== expected.districtCode
    ) {
      throw new Error('选点不在所选城市或区县内')
    }

    return {
      longitude: normalizeCoordinate(result.longitude),
      latitude: normalizeCoordinate(result.latitude),
      address: toControlledAddress(result.address),
    }
  }

  destroy(): void {
    this.generation += 1
    this.initializationGeneration += 1
    if (this.map && this.clickHandler) this.map.off?.('click', this.clickHandler)
    if (this.map && this.moveendHandler) this.map.off?.('moveend', this.moveendHandler)
    this.map?.destroy()
    this.map = null
    this.clickHandler = null
    this.moveendHandler = null
  }

  private requireMap(): AmapMapLike {
    if (!this.map) throw new Error('地图选点器尚未初始化')
    return this.map
  }

  private assertCurrentGeneration(generation: number): void {
    if (generation !== this.generation) throw new Error('选点结果已过期')
  }

  private assertCurrentInitialization(initializationGeneration: number): void {
    if (initializationGeneration !== this.initializationGeneration) {
      throw new Error('地图选点器初始化已过期')
    }
  }
}

function cleanupMap(
  map: AmapMapLike | null,
  clickHandler: ((event?: unknown) => void) | null,
  hasClickHandler: boolean,
  moveendHandler: ((event?: unknown) => void) | null,
  hasMoveendHandler: boolean,
): void {
  if (!map) return
  if (hasClickHandler && clickHandler) map.off?.('click', clickHandler)
  if (hasMoveendHandler && moveendHandler) map.off?.('moveend', moveendHandler)
  map.destroy()
}

function toControlledAddress(address: AddressCascadeValue): AddressCascadeValue {
  return {
    province: address.province,
    provinceCode: address.provinceCode,
    city: address.city,
    cityCode: address.cityCode,
    cityAdcode: address.cityAdcode,
    district: address.district,
    districtCode: address.districtCode,
  }
}

function resolveContainer(container: HTMLElement | string): HTMLElement {
  if (typeof container !== 'string') {
    if (isElement(container)) return container
    throw new Error('地图容器不存在')
  }

  const id = container.trim()
  const element = id && typeof document !== 'undefined' ? document.getElementById(id) : null
  if (!isElement(element)) throw new Error('地图容器不存在')
  return element
}

function isElement(value: unknown): value is HTMLElement {
  return Boolean(value && typeof value === 'object' && (value as { nodeType?: unknown }).nodeType === 1)
}

function extractClickPoint(event: unknown): Point | null {
  const lnglat = (event as { lnglat?: AmapLngLatLike } | undefined)?.lnglat
  return toPoint(lnglat)
}

function readMapCenter(map: AmapMapLike): Point {
  const point = toPoint(map.getCenter())
  if (!point || !isSupportedPoint(point[0], point[1])) {
    throw new Error('地图中心坐标无效')
  }
  return point
}

function toPoint(value: AmapLngLatLike | undefined): Point | null {
  if (!value) return null
  const longitude = typeof value.getLng === 'function' ? value.getLng() : value.lng
  const latitude = typeof value.getLat === 'function' ? value.getLat() : value.lat
  if (!Number.isFinite(longitude) || !Number.isFinite(latitude)) return null
  return [longitude as number, latitude as number]
}

function nudgePoint(longitude: number, latitude: number, direction: MapPointNudgeDirection): Point {
  const longitudeDelta = direction === 'left' ? -NUDGE_DELTA : direction === 'right' ? NUDGE_DELTA : 0
  const latitudeDelta = direction === 'down' ? -NUDGE_DELTA : direction === 'up' ? NUDGE_DELTA : 0
  return normalizePoint(
    clamp(longitude + longitudeDelta, ...CHINA_LONGITUDE_RANGE),
    clamp(latitude + latitudeDelta, ...CHINA_LATITUDE_RANGE),
  )
}

function isSupportedPoint(longitude: number, latitude: number): boolean {
  return Number.isFinite(longitude)
    && Number.isFinite(latitude)
    && longitude >= CHINA_LONGITUDE_RANGE[0]
    && longitude <= CHINA_LONGITUDE_RANGE[1]
    && latitude >= CHINA_LATITUDE_RANGE[0]
    && latitude <= CHINA_LATITUDE_RANGE[1]
}

function assertSupportedPoint(longitude: number, latitude: number, message: string): void {
  if (!isSupportedPoint(longitude, latitude)) throw new Error(message)
}

function normalizePoint(longitude: number, latitude: number): Point {
  return [normalizeCoordinate(longitude), normalizeCoordinate(latitude)]
}

function normalizeCoordinate(value: number): number {
  return Number(value.toFixed(6))
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, value))
}
