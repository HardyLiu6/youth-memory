import type { AddressCascadeValue } from '@/components/ym-address-cascade/address-data'
import {
  findAddressByAdcode,
  findAddressByLabels,
} from '@/components/ym-address-cascade/address-data'
import { loadAmapPlugins } from '@/platform/amap-loader'

/* eslint-disable @typescript-eslint/no-explicit-any */

export interface LocatedAddress {
  source: 'amap'
  longitude: number
  latitude: number
  formattedAddress: string
  adcode?: string
  address: AddressCascadeValue | null
}

interface AmapRegeocodeLike {
  formattedAddress?: string
  addressComponent?: {
    adcode?: string | number
    province?: string | string[]
    city?: string | string[]
    district?: string | string[]
  }
}

const LOCATION_TIMEOUT = 10000
const REGEOCODE_TIMEOUT = 8000

export async function locateCurrentAddress(): Promise<LocatedAddress> {
  const AMap = await loadAmapPlugins(['AMap.Geolocation', 'AMap.Geocoder'])
  const point = await getCurrentPosition(AMap)
  const regeocode = await reverseGeocode(AMap, point.longitude, point.latitude)
  const located = buildLocatedAddressFromAmap(point.longitude, point.latitude, regeocode)
  if (!located.address) {
    throw new Error('当前位置不在可选城市目录中')
  }
  return located
}

export function buildLocatedAddressFromAmap(
  longitude: number,
  latitude: number,
  regeocode: AmapRegeocodeLike,
): LocatedAddress {
  const component = regeocode.addressComponent || {}
  const adcode = toText(component.adcode)
  const province = toText(component.province)
  const city = toText(component.city)
  const district = toText(component.district)
  const address = findAddressByAdcode(adcode) || findAddressByLabels(province, city, district)

  return {
    source: 'amap',
    longitude: toFixedCoord(longitude),
    latitude: toFixedCoord(latitude),
    formattedAddress: regeocode.formattedAddress || [province, city, district].filter(Boolean).join(''),
    adcode: adcode || undefined,
    address,
  }
}

export function formatLocationError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error || '')
  if (message.includes('缺少高德地图 Web Key') || message.includes('高德地图未启用')) {
    return '定位服务暂不可用，请手动选择地址'
  }
  if (message.includes('可选城市目录')) return '当前位置暂不在可选城市中，请手动选择地址'
  if (message.includes('timeout') || message.includes('超时')) return '定位超时，请稍后重试或手动选择'
  if (message.includes('denied') || message.includes('permission') || message.includes('PERMISSION')) return '浏览器未授权定位，请开启权限后重试'
  return '定位失败，请手动选择地址'
}

async function getCurrentPosition(AMap: any): Promise<{ longitude: number, latitude: number }> {
  if (typeof AMap.Geolocation !== 'function') {
    throw new Error('高德定位插件不可用')
  }

  const geolocation = new AMap.Geolocation({
    enableHighAccuracy: true,
    timeout: LOCATION_TIMEOUT,
    GeoLocationFirst: true,
    showButton: false,
    showMarker: false,
    panToLocation: false,
    zoomToAccuracy: false,
  })

  return new Promise((resolve, reject) => {
    geolocation.getCurrentPosition((status: string, result: any) => {
      if (status === 'complete' && result?.position) {
        try {
          resolve(readLngLat(result.position))
        } catch (err) {
          reject(err)
        }
        return
      }
      reject(new Error(result?.message || result?.info || '定位失败'))
    })
  })
}

async function reverseGeocode(
  AMap: any,
  longitude: number,
  latitude: number,
): Promise<AmapRegeocodeLike> {
  if (typeof AMap.Geocoder !== 'function') {
    throw new Error('高德逆地理编码插件不可用')
  }

  const geocoder = new AMap.Geocoder({
    city: '全国',
    extensions: 'base',
  })

  return new Promise((resolve, reject) => {
    let settled = false
    const timeout = setTimeout(() => {
      if (settled) return
      settled = true
      reject(new Error('逆地理编码超时'))
    }, REGEOCODE_TIMEOUT)

    geocoder.getAddress([longitude, latitude], (status: string, result: any) => {
      if (settled) return
      settled = true
      clearTimeout(timeout)
      if (status === 'complete' && result?.regeocode) {
        resolve(result.regeocode)
        return
      }
      reject(new Error(result?.message || result?.info || '逆地理编码失败'))
    })
  })
}

function readLngLat(position: any): { longitude: number, latitude: number } {
  const longitude = typeof position.getLng === 'function'
    ? Number(position.getLng())
    : Number(position.lng ?? position[0])
  const latitude = typeof position.getLat === 'function'
    ? Number(position.getLat())
    : Number(position.lat ?? position[1])

  if (!Number.isFinite(longitude) || !Number.isFinite(latitude)) {
    throw new Error('定位坐标无效')
  }

  return {
    longitude,
    latitude,
  }
}

function toFixedCoord(value: number): number {
  return Number(value.toFixed(6))
}

function toText(value: unknown): string {
  if (Array.isArray(value)) return String(value[0] || '')
  if (value == null) return ''
  return String(value)
}
