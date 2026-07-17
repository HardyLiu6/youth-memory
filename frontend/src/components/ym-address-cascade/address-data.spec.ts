import { describe, expect, it } from 'vitest'
import {
  ADDRESS_CASCADE_OPTIONS,
  findAddressByAdcode,
  findAddressByCityCode,
  findAddressByLabels,
} from './address-data'

describe('address cascade data', () => {
  it('uses a complete province/city/district data source instead of the small demo list', () => {
    expect(ADDRESS_CASCADE_OPTIONS.length).toBeGreaterThanOrEqual(31)
    expect(ADDRESS_CASCADE_OPTIONS.some((province) => province.label === '陕西')).toBe(true)
    expect(ADDRESS_CASCADE_OPTIONS.some((province) => province.label === '湖北')).toBe(true)
  })

  it('accepts legacy city slugs while returning backend-controlled canonical codes', () => {
    const xianBySlug = findAddressByCityCode('xian', '雁塔区')
    const xianByAdcode = findAddressByCityCode('610100', '雁塔区')
    const wuhan = findAddressByCityCode('420100', '武昌区')

    expect(xianBySlug).toMatchObject({
      province: '陕西',
      city: '西安',
      cityCode: '610100',
      cityAdcode: '610100',
      district: '雁塔区',
      districtCode: '610113',
    })
    expect(xianByAdcode.cityCode).toBe('610100')
    expect(wuhan).toMatchObject({
      province: '湖北',
      city: '武汉',
      cityCode: '420100',
      cityAdcode: '420100',
      district: '武昌区',
    })
  })

  it('normalizes municipality display names for the picker', () => {
    const shanghai = findAddressByCityCode('310000', '浦东新区')
    const canonicalShanghai = findAddressByCityCode('310100', '浦东新区')
    const legacyShanghai = findAddressByCityCode('shanghai', '浦东新区')

    expect(shanghai).toMatchObject({
      province: '上海',
      city: '上海',
      cityCode: '310100',
      cityAdcode: '310100',
      district: '浦东新区',
    })
    expect(canonicalShanghai.cityCode).toBe('310100')
    expect(legacyShanghai.cityCode).toBe('310100')
  })

  it('resolves reverse-geocoding adcodes back to controlled cascade values', () => {
    expect(findAddressByAdcode('310115')).toMatchObject({
      province: '上海',
      city: '上海',
      cityCode: '310100',
      cityAdcode: '310100',
      district: '浦东新区',
      districtCode: '310115',
    })
    expect(findAddressByAdcode('440300')).toMatchObject({
      province: '广东',
      city: '深圳',
      cityCode: '440300',
      cityAdcode: '440300',
    })
  })

  it('resolves address labels from map SDK responses without free-form city names', () => {
    expect(findAddressByLabels('上海市', '', '浦东新区')).toMatchObject({
      province: '上海',
      city: '上海',
      district: '浦东新区',
    })
    expect(findAddressByLabels('广东省', '深圳市', '南山区')).toMatchObject({
      province: '广东',
      city: '深圳',
      cityCode: '440300',
      district: '南山区',
    })
  })
})
