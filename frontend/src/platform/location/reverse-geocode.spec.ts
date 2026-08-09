import { describe, expect, it, vi } from 'vitest'
import { reverseGeocodeAddress } from './reverse-geocode'

type AmapCallback = (status: string, result: unknown) => void

function createAmap(getAddress: (point: number[], callback: AmapCallback) => void) {
  return {
    Geocoder: vi.fn(() => ({ getAddress })),
  }
}

function successfulRegeocode(adcode: string) {
  return {
    regeocode: {
      formattedAddress: '不应泄露的详细地址',
      addressComponent: {
        adcode,
        street: '世纪大道',
        number: '100号',
      },
    },
  }
}

describe('受控逆地理编码', () => {
  it.each([
    ['上海直辖市区县', 121.507255, 31.245944, '310115', { province: '上海', city: '上海', district: '浦东新区' }],
    ['杭州普通城市区县', 120.1551, 30.2741, '330106', { province: '浙江', city: '杭州', district: '西湖区' }],
  ])('只按目录内 district adcode 映射%s', async (_name, longitude, latitude, adcode, expected) => {
    const getAddress = vi.fn((_point: number[], callback: AmapCallback) => {
      callback('complete', successfulRegeocode(adcode))
    })
    const loadAmapPlugins = vi.fn().mockResolvedValue(createAmap(getAddress))

    const result = await reverseGeocodeAddress(longitude, latitude, { loadAmapPlugins })

    expect(loadAmapPlugins).toHaveBeenCalledWith('AMap.Geocoder')
    expect(getAddress).toHaveBeenCalledWith([longitude, latitude], expect.any(Function))
    expect(result).toMatchObject({ longitude, latitude, address: expected })
    expect(result).not.toHaveProperty('formattedAddress')
    expect(result).not.toHaveProperty('street')
    expect(result).not.toHaveProperty('adcode')
  })

  it.each([
    ['缺失 adcode', { regeocode: { addressComponent: { district: '西湖区' } } }],
    ['城市级 adcode', successfulRegeocode('330100')],
    ['目录外 adcode', successfulRegeocode('999999')],
    ['无结果', {}],
  ])('拒绝%s，绝不伪造第一个区县', async (_name, result) => {
    const getAddress = vi.fn((_point: number[], callback: AmapCallback) => {
      callback('complete', result)
    })

    await expect(reverseGeocodeAddress(120.1551, 30.2741, {
      loadAmapPlugins: vi.fn().mockResolvedValue(createAmap(getAddress)),
    })).rejects.toThrow('当前位置不在可选城市目录中')
  })

  it.each([
    ['NaN', Number.NaN, 30],
    ['Infinity', Infinity, 30],
    ['经度越界', 136.01, 30],
    ['纬度越界', 120, 54.01],
  ])('在调用 SDK 前拒绝无效坐标：%s', async (_name, longitude, latitude) => {
    const loadAmapPlugins = vi.fn()

    await expect(reverseGeocodeAddress(longitude, latitude, { loadAmapPlugins }))
      .rejects.toThrow('定位坐标无效')
    expect(loadAmapPlugins).not.toHaveBeenCalled()
  })

  it.each([
    ['status 为 fail', 'fail', { message: '服务失败' }, '逆地理编码失败'],
    ['status 为 error', 'error', { message: '服务失败' }, '逆地理编码失败'],
    ['SDK 抛错', 'throw', undefined, '逆地理编码失败'],
  ])('将%s归一为可格式化错误', async (_name, scenario, payload, expectedError) => {
    const getAddress = vi.fn((_point: number[], callback: AmapCallback) => {
      if (scenario === 'throw') throw new Error('sdk boom')
      callback(scenario, payload)
    })

    await expect(reverseGeocodeAddress(120.1551, 30.2741, {
      loadAmapPlugins: vi.fn().mockResolvedValue(createAmap(getAddress)),
    })).rejects.toThrow(expectedError)
  })

  it('将 Geocoder 构造器抛错归一为可格式化错误', async () => {
    const Geocoder = vi.fn(() => {
      throw new Error('sdk constructor boom')
    })

    await expect(reverseGeocodeAddress(120.1551, 30.2741, {
      loadAmapPlugins: vi.fn().mockResolvedValue({ Geocoder }),
    })).rejects.toThrow('逆地理编码失败')
  })

  it('超时后只 settle 一次并忽略迟到回调', async () => {
    let callback: AmapCallback | undefined
    let timeoutCallback: (() => void) | undefined
    const setTimeout = vi.fn((handler: () => void) => {
      timeoutCallback = handler
      return 1 as unknown as ReturnType<typeof globalThis.setTimeout>
    })
    const clearTimeout = vi.fn()
    const getAddress = vi.fn((_point: number[], next: AmapCallback) => {
      callback = next
    })
    const promise = reverseGeocodeAddress(120.1551, 30.2741, {
      loadAmapPlugins: vi.fn().mockResolvedValue(createAmap(getAddress)),
      setTimeout,
      clearTimeout,
    })

    await Promise.resolve()
    timeoutCallback?.()
    await expect(promise).rejects.toThrow('逆地理编码超时')

    callback?.('complete', successfulRegeocode('330106'))
    expect(clearTimeout).not.toHaveBeenCalled()
  })

  it('成功回调先完成时清理定时器并忽略随后触发的超时', async () => {
    let callback: AmapCallback | undefined
    let timeoutCallback: (() => void) | undefined
    const timeoutHandle = 2 as unknown as ReturnType<typeof globalThis.setTimeout>
    const setTimeout = vi.fn((handler: () => void) => {
      timeoutCallback = handler
      return timeoutHandle
    })
    const clearTimeout = vi.fn()
    const getAddress = vi.fn((_point: number[], next: AmapCallback) => {
      callback = next
    })
    const promise = reverseGeocodeAddress(120.1551, 30.2741, {
      loadAmapPlugins: vi.fn().mockResolvedValue(createAmap(getAddress)),
      setTimeout,
      clearTimeout,
    })

    await Promise.resolve()
    callback?.('complete', successfulRegeocode('330106'))
    await expect(promise).resolves.toMatchObject({
      address: { city: '杭州', district: '西湖区' },
    })
    expect(clearTimeout).toHaveBeenCalledTimes(1)
    expect(clearTimeout).toHaveBeenCalledWith(timeoutHandle)

    timeoutCallback?.()
    expect(clearTimeout).toHaveBeenCalledTimes(1)
  })
})
