import type { AddressCascadeValue } from '@/components/ym-address-cascade/address-data'
import { loadAmapPlugins } from '@/platform/amap-loader'
import {
  reverseGeocodeAddress,
  type ReverseGeocodedAddress,
} from './reverse-geocode'

/* eslint-disable @typescript-eslint/no-explicit-any */

export interface LocatedAddress {
  source: 'amap'
  longitude: number
  latitude: number
  formattedAddress: string
  adcode?: string
  address: AddressCascadeValue | null
}

const LOCATION_TIMEOUT = 10000

export async function locateCurrentAddress(): Promise<LocatedAddress> {
  const AMap = await loadAmapPlugins('AMap.Geolocation')
  const point = await getCurrentPosition(AMap)
  const reversed = await reverseGeocodeAddress(point.longitude, point.latitude)
  return buildLocatedAddress(reversed)
}

function buildLocatedAddress(
  reversed: ReverseGeocodedAddress,
): LocatedAddress {
  const { address } = reversed

  return {
    source: 'amap',
    longitude: reversed.longitude,
    latitude: reversed.latitude,
    formattedAddress: [address.province, address.city, address.district].filter(Boolean).join(''),
    adcode: address.districtCode,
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
