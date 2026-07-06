import { describe, expect, it } from 'vitest'
import { ADDRESS_CASCADE_OPTIONS, findAddressByCityCode } from './address-data'

describe('address cascade data', () => {
  it('uses a complete province/city/district data source instead of the small demo list', () => {
    expect(ADDRESS_CASCADE_OPTIONS.length).toBeGreaterThanOrEqual(31)
    expect(ADDRESS_CASCADE_OPTIONS.some((province) => province.label === '陕西')).toBe(true)
    expect(ADDRESS_CASCADE_OPTIONS.some((province) => province.label === '湖北')).toBe(true)
  })

  it('keeps legacy city slugs while resolving official adcodes and districts', () => {
    const xianBySlug = findAddressByCityCode('xian', '雁塔区')
    const xianByAdcode = findAddressByCityCode('610100', '雁塔区')
    const wuhan = findAddressByCityCode('420100', '武昌区')

    expect(xianBySlug).toMatchObject({
      province: '陕西',
      city: '西安',
      cityCode: 'xian',
      cityAdcode: '610100',
      district: '雁塔区',
      districtCode: '610113',
    })
    expect(xianByAdcode.cityCode).toBe('xian')
    expect(wuhan).toMatchObject({
      province: '湖北',
      city: '武汉',
      cityCode: 'wuhan',
      cityAdcode: '420100',
      district: '武昌区',
    })
  })

  it('normalizes municipality display names for the picker', () => {
    const shanghai = findAddressByCityCode('310000', '浦东新区')

    expect(shanghai).toMatchObject({
      province: '上海',
      city: '上海',
      cityCode: 'shanghai',
      cityAdcode: '310000',
      district: '浦东新区',
    })
  })
})
