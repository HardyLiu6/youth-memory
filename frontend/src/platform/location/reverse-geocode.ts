import type { AddressCascadeValue } from '@/components/ym-address-cascade/address-data'
import { findAddressByAdcode } from '@/components/ym-address-cascade/address-data'
import { loadAmapPlugins } from '@/platform/amap-loader'

interface AmapGeocoderLike {
  getAddress(
    point: [number, number],
    callback: (status: string, result: unknown) => void,
  ): void
}

interface AmapSdkLike {
  Geocoder?: new (options: { city: string, extensions: string }) => AmapGeocoderLike
}

interface AmapRegeocodeResult {
  regeocode?: {
    addressComponent?: {
      adcode?: string | number
    }
  }
}

type TimeoutHandle = ReturnType<typeof globalThis.setTimeout>

/** 仅允许将高德加载器替换为测试替身；业务调用始终走统一加载器。 */
export interface ReverseGeocodeDependencies {
  loadAmapPlugins?: (plugins: string | string[]) => Promise<AmapSdkLike>
  setTimeout?: (callback: () => void, timeout: number) => TimeoutHandle
  clearTimeout?: (handle: TimeoutHandle) => void
  timeoutMs?: number
}

/** 可安全交给业务层的逆地理编码结果，不包含详细地址或高德原始字段。 */
export interface ReverseGeocodedAddress {
  longitude: number
  latitude: number
  address: AddressCascadeValue
}

const REGEOCODE_TIMEOUT = 8000
const CHINA_LONGITUDE_RANGE = [73, 136] as const
const CHINA_LATITUDE_RANGE = [3, 54] as const

/**
 * 将明确坐标映射为应用地址目录中的省、市、区县。
 *
 * 逆地理编码只信任区县 adcode；没有目录匹配时必须让用户手动选择，
 * 不能使用详细地址标签或第一个区县作为回退。
 */
export async function reverseGeocodeAddress(
  longitude: number,
  latitude: number,
  dependencies: ReverseGeocodeDependencies = {},
): Promise<ReverseGeocodedAddress> {
  assertSupportedCoordinates(longitude, latitude)

  const loader = dependencies.loadAmapPlugins || loadAmapPlugins
  const AMap = await loader('AMap.Geocoder')
  if (typeof AMap.Geocoder !== 'function') {
    throw new Error('高德逆地理编码插件不可用')
  }

  let geocoder: AmapGeocoderLike
  try {
    geocoder = new AMap.Geocoder({
      city: '全国',
      extensions: 'base',
    })
  } catch {
    throw new Error('逆地理编码失败')
  }
  const address = await requestControlledAddress(
    geocoder,
    longitude,
    latitude,
    dependencies,
  )

  return {
    longitude: toFixedCoord(longitude),
    latitude: toFixedCoord(latitude),
    address,
  }
}

async function requestControlledAddress(
  geocoder: AmapGeocoderLike,
  longitude: number,
  latitude: number,
  dependencies: ReverseGeocodeDependencies,
): Promise<AddressCascadeValue> {
  const scheduleTimeout: (callback: () => void, timeout: number) => TimeoutHandle = dependencies.setTimeout
    || ((callback, timeout) => globalThis.setTimeout(callback, timeout) as TimeoutHandle)
  const cancelTimeout: (handle: TimeoutHandle) => void = dependencies.clearTimeout
    || ((handle) => globalThis.clearTimeout(handle))
  const timeoutMs = dependencies.timeoutMs ?? REGEOCODE_TIMEOUT

  return new Promise((resolve, reject) => {
    let settled = false
    const settle = (callback: () => void) => {
      if (settled) return
      settled = true
      callback()
    }
    const timeout = scheduleTimeout(() => {
      settle(() => reject(new Error('逆地理编码超时')))
    }, timeoutMs)

    try {
      geocoder.getAddress([longitude, latitude], (status, rawResult) => {
        settle(() => {
          cancelTimeout(timeout)
          const result = rawResult as AmapRegeocodeResult | undefined
          if (status !== 'complete') {
            reject(new Error('逆地理编码失败'))
            return
          }

          const adcode = result?.regeocode?.addressComponent?.adcode
          const districtAdcode = adcode == null ? '' : String(adcode).trim()
          const address = findAddressByAdcode(districtAdcode || undefined)
          if (!address?.districtCode || address.districtCode !== districtAdcode) {
            reject(new Error('当前位置不在可选城市目录中'))
            return
          }

          resolve(address)
        })
      })
    } catch {
      settle(() => {
        cancelTimeout(timeout)
        reject(new Error('逆地理编码失败'))
      })
    }
  })
}

function assertSupportedCoordinates(longitude: number, latitude: number) {
  if (
    !Number.isFinite(longitude)
    || !Number.isFinite(latitude)
    || longitude < CHINA_LONGITUDE_RANGE[0]
    || longitude > CHINA_LONGITUDE_RANGE[1]
    || latitude < CHINA_LATITUDE_RANGE[0]
    || latitude > CHINA_LATITUDE_RANGE[1]
  ) {
    throw new Error('定位坐标无效')
  }
}

function toFixedCoord(value: number): number {
  return Number(value.toFixed(6))
}
