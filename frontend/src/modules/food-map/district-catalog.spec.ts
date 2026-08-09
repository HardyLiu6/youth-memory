import { describe, expect, it } from 'vitest'
import { parseDistrictCatalogResponse } from './district-catalog'

describe('parseDistrictCatalogResponse', () => {
  const validDistrict = {
    cityCode: '310100',
    cityName: ' 上海市 ',
    districtCode: '310115',
    districtName: ' 浦东新区 ',
  }

  it('rebuilds a trimmed whitelist result without hostile extra fields', () => {
    const result = parseDistrictCatalogResponse([
      { ...validDistrict, injected: '<script>unsafe</script>' },
    ], '310100')

    expect(result).toEqual([{
      cityCode: '310100',
      cityName: '上海市',
      districtCode: '310115',
      districtName: '浦东新区',
    }])
    expect(result?.[0]).not.toHaveProperty('injected')
  })

  it('allows an empty catalog', () => {
    expect(parseDistrictCatalogResponse([], '310100')).toEqual([])
  })

  it.each([
    ['non-array response', { ...validDistrict }],
    ['another city', [{ ...validDistrict, cityCode: '110100' }]],
    ['city-level district', [{ ...validDistrict, districtCode: '310100' }]],
    ['province-level district', [{ ...validDistrict, districtCode: '310000' }]],
    ['district from another city despite matching item city', [{ ...validDistrict, districtCode: '110105' }]],
    ['duplicate district', [validDistrict, { ...validDistrict, districtName: '黄浦区' }]],
    ['missing required field', [{ cityCode: '310100', cityName: '上海市', districtCode: '310115' }]],
  ])('rejects a %s response', (_scenario, response) => {
    expect(parseDistrictCatalogResponse(response, '310100')).toBeNull()
  })
})
