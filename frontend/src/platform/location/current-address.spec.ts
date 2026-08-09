import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  formatLocationError,
  locateCurrentAddress,
} from './current-address'

describe('current address location helper', () => {
  afterEach(() => {
    delete (window as any).AMap
    vi.restoreAllMocks()
  })

  it('locates through AMap Geolocation and Geocoder plugins', async () => {
    const getCurrentPosition = vi.fn((callback: (status: string, result: unknown) => void) => {
      callback('complete', {
        position: {
          getLng: () => 113.934,
          getLat: () => 22.531,
        },
      })
    })
    const getAddress = vi.fn((_point: number[], callback: (status: string, result: unknown) => void) => {
      callback('complete', {
        regeocode: {
          formattedAddress: '广东省深圳市南山区粤海街道',
          addressComponent: {
            adcode: '440305',
            province: '广东省',
            city: '深圳市',
            district: '南山区',
          },
        },
      })
    })
    ;(window as any).AMap = {
      plugin: vi.fn((_plugins: string[], callback: () => void) => callback()),
      Geolocation: vi.fn(() => ({ getCurrentPosition })),
      Geocoder: vi.fn(() => ({ getAddress })),
    }

    const located = await locateCurrentAddress()

    expect((window as any).AMap.plugin).toHaveBeenNthCalledWith(1, ['AMap.Geolocation'], expect.any(Function))
    expect((window as any).AMap.plugin).toHaveBeenNthCalledWith(2, ['AMap.Geocoder'], expect.any(Function))
    expect(getCurrentPosition).toHaveBeenCalled()
    expect(getAddress).toHaveBeenCalledWith([113.934, 22.531], expect.any(Function))
    expect(located.address).toMatchObject({
      province: '广东',
      city: '深圳',
      cityCode: '440300',
      district: '南山区',
    })
    expect(located.formattedAddress).toBe('广东深圳南山区')
    expect(located.adcode).toBe('440305')
  })

  it('keeps location failures as short product-facing copy', () => {
    expect(formatLocationError(new Error('缺少高德地图 Web Key 配置'))).toBe('定位服务暂不可用，请手动选择地址')
    expect(formatLocationError(new Error('高德地图未启用'))).toBe('定位服务暂不可用，请手动选择地址')
    expect(formatLocationError(new Error('当前位置不在可选城市目录中'))).toBe('当前位置暂不在可选城市中，请手动选择地址')
    expect(formatLocationError(new Error('PERMISSION_DENIED'))).toBe('浏览器未授权定位，请开启权限后重试')
  })
})
