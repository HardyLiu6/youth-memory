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
  setStatus?(status: AmapInteractionStatus): void
}

interface AmapInteractionStatus {
  dragEnable: boolean
  keyboardEnable: boolean
  doubleClickZoom: boolean
  zoomEnable: boolean
  scrollWheel: boolean
  touchZoom: boolean
  jogEnable: boolean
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
const CONTAINER_WAIT_TIMEOUT = 3000
const CONTAINER_WAIT_INTERVAL = 50
const NATIVE_CONTAINER_CLASS = 'amap-point-picker-native-container'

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
  private centerChangeHandler: (() => void) | null = null
  private expectedAddress: ExpectedAddressCodes | null = null
  private interactionEnabled = true
  private generation = 0
  private initializationGeneration = 0
  private selectionGeneration = 0

  constructor(dependencies: AmapPointPickerDependencies = {}) {
    this.loadSdk = dependencies.loadAmapSdk || loadAmapSdk
    this.reverseGeocode = dependencies.reverseGeocodeAddress || reverseGeocodeAddress
  }

  async init(container: HTMLElement | string, center: Point): Promise<void> {
    assertSupportedPoint(center[0], center[1], '地图中心坐标无效')
    const centerChangeHandler = this.centerChangeHandler
    this.destroy()
    this.centerChangeHandler = centerChangeHandler
    const initializationGeneration = ++this.initializationGeneration
    let map: AmapMapLike | null = null
    let clickHandler: ((event?: unknown) => void) | null = null
    let moveendHandler: ((event?: unknown) => void) | null = null
    let hasClickHandler = false
    let hasMoveendHandler = false

    try {
      const element = await resolveContainer(container)
      this.assertCurrentInitialization(initializationGeneration)
      const mapContainer = ensureNativeDivContainer(element)
      const AMap = await this.loadSdk()
      this.assertCurrentInitialization(initializationGeneration)
      const createdMap = new AMap.Map(mapContainer, {
        center: normalizePoint(center[0], center[1]),
        zoom: DEFAULT_ZOOM,
        mapStyle: 'amap://styles/whitesmoke',
      })
      map = createdMap
      this.assertCurrentInitialization(initializationGeneration)
      applyInteractionStatus(createdMap, this.interactionEnabled)
      clickHandler = (event?: unknown) => {
        const point = extractClickPoint(event)
        if (!point || !isSupportedPoint(point[0], point[1])) return
        createdMap.setCenter(point)
        this.selectionGeneration += 1
        this.notifyCenterChange(initializationGeneration, createdMap)
      }
      moveendHandler = () => {
        // 高德惯性移动后以真实地图中心为准；确认时仍会再次读取 getCenter。
        try {
          readMapCenter(createdMap)
          this.selectionGeneration += 1
          this.notifyCenterChange(initializationGeneration, createdMap)
        } catch {
          // SDK 异常事件不应影响地图自身的后续交互。
        }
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

  setInteractionEnabled(enabled: boolean): void {
    this.interactionEnabled = enabled
    applyInteractionStatus(this.map, enabled)
  }

  onCenterChange(handler: () => void): void {
    this.centerChangeHandler = handler
  }

  nudge(direction: MapPointNudgeDirection): void {
    const map = this.requireMap()
    const [longitude, latitude] = readMapCenter(map)
    const next = nudgePoint(longitude, latitude, direction)
    map.setCenter(next)
    this.selectionGeneration += 1
    this.notifyCenterChange(this.initializationGeneration, map)
  }

  async confirmCenter(): Promise<MapPointCandidate> {
    const map = this.requireMap()
    const expected = this.expectedAddress
    if (!expected?.cityCode || !expected.districtCode) {
      throw new Error('请先选择所在城市和区县')
    }

    const generation = ++this.generation
    const selectionGeneration = this.selectionGeneration
    const [longitude, latitude] = readMapCenter(map)
    let result: ReverseGeocodedAddress
    try {
      result = await this.reverseGeocode(longitude, latitude)
    } catch (error) {
      this.assertCurrentConfirmation(generation, selectionGeneration)
      throw error
    }
    this.assertCurrentConfirmation(generation, selectionGeneration)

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
    const map = this.map
    const clickHandler = this.clickHandler
    const moveendHandler = this.moveendHandler
    this.map = null
    this.clickHandler = null
    this.moveendHandler = null
    this.centerChangeHandler = null
    cleanupMap(map, clickHandler, Boolean(clickHandler), moveendHandler, Boolean(moveendHandler))
  }

  private requireMap(): AmapMapLike {
    if (!this.map) throw new Error('地图选点器尚未初始化')
    return this.map
  }

  private assertCurrentGeneration(generation: number): void {
    if (generation !== this.generation) throw new Error('选点结果已过期')
  }

  private assertCurrentConfirmation(generation: number, selectionGeneration: number): void {
    this.assertCurrentGeneration(generation)
    if (selectionGeneration !== this.selectionGeneration) {
      throw new Error('选点结果已过期')
    }
  }

  private assertCurrentInitialization(initializationGeneration: number): void {
    if (initializationGeneration !== this.initializationGeneration) {
      throw new Error('地图选点器初始化已过期')
    }
  }

  private notifyCenterChange(initializationGeneration: number, map: AmapMapLike): void {
    if (initializationGeneration !== this.initializationGeneration || map !== this.map) return
    this.centerChangeHandler?.()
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
  if (hasClickHandler && clickHandler) runRelease(() => map.off?.('click', clickHandler))
  if (hasMoveendHandler && moveendHandler) runRelease(() => map.off?.('moveend', moveendHandler))
  runRelease(() => map.destroy())
}

function runRelease(release: () => void): void {
  try {
    release()
  } catch {
    // 销毁是幂等的 best-effort 操作，单个 SDK 释放失败不能中止其他资源释放。
  }
}

function applyInteractionStatus(map: AmapMapLike | null, enabled: boolean): void {
  if (!map?.setStatus) return
  try {
    map.setStatus({
      dragEnable: enabled,
      keyboardEnable: enabled,
      doubleClickZoom: enabled,
      zoomEnable: enabled,
      scrollWheel: enabled,
      touchZoom: enabled,
      jogEnable: enabled,
    })
  } catch {
    // 不同高德 SDK 版本的交互控制能力不一致，缺失或拒绝更新时安全降级。
  }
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

async function resolveContainer(container: HTMLElement | string): Promise<HTMLElement> {
  if (typeof container !== 'string') {
    if (isElement(container)) return container
    throw new Error('地图容器不存在')
  }

  const id = container.trim()
  if (!id || typeof document === 'undefined') throw new Error('地图容器不存在')
  const deadline = Date.now() + CONTAINER_WAIT_TIMEOUT
  do {
    const element = document.getElementById(id)
    if (isElement(element)) return element
    await delay(CONTAINER_WAIT_INTERVAL)
  } while (Date.now() < deadline)

  const element = document.getElementById(id)
  if (!isElement(element)) throw new Error('地图容器不存在')
  return element
}

function isElement(value: unknown): value is HTMLElement {
  return Boolean(value && typeof value === 'object' && (value as { nodeType?: unknown }).nodeType === 1)
}

function isDivElement(value: unknown): value is HTMLDivElement {
  return isElement(value) && value.tagName.toLowerCase() === 'div'
}

function ensureNativeDivContainer(element: HTMLElement): HTMLDivElement {
  if (isDivElement(element)) return element

  const existing = Array.from(element.children).find((child): child is HTMLDivElement => (
    isDivElement(child) && child.classList.contains(NATIVE_CONTAINER_CLASS)
  ))
  if (existing) return existing

  const nativeContainer = document.createElement('div')
  nativeContainer.className = NATIVE_CONTAINER_CLASS
  Object.assign(nativeContainer.style, {
    position: 'absolute',
    inset: '0',
    width: '100%',
    height: '100%',
  })
  if (window.getComputedStyle(element).position === 'static') {
    element.style.position = 'relative'
  }
  element.appendChild(nativeContainer)
  return nativeContainer
}

function delay(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds))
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
