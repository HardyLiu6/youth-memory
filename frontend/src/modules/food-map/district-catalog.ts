import type { DistrictCatalogItem } from '@/types'

/** 对指定城市的真实区县目录响应做运行时校验并重建白名单字段。 */
export function parseDistrictCatalogResponse(
  value: unknown,
  expectedCityCode: string,
): DistrictCatalogItem[] | null {
  if (!Array.isArray(value) || !isAdministrativeCode(expectedCityCode)) return null

  const districtCodes = new Set<string>()
  const result: DistrictCatalogItem[] = []
  for (const valueItem of value) {
    if (!isDistrictCatalogItem(valueItem)) return null
    const item = valueItem
    if (item.cityCode !== expectedCityCode
      || !isDistrictOfCity(item.districtCode, expectedCityCode)
      || item.districtCode === item.cityCode
      || districtCodes.has(item.districtCode)) {
      return null
    }
    districtCodes.add(item.districtCode)
    result.push({
      cityCode: item.cityCode,
      cityName: item.cityName.trim(),
      districtCode: item.districtCode,
      districtName: item.districtName.trim(),
    })
  }
  return result
}

function isDistrictCatalogItem(value: unknown): value is Record<string, unknown> & DistrictCatalogItem {
  if (!value || typeof value !== 'object') return false
  const item = value as Record<string, unknown>
  return isAdministrativeCode(item.cityCode)
    && isAdministrativeCode(item.districtCode)
    && isNonBlank(item.cityName)
    && isNonBlank(item.districtName)
}

function isAdministrativeCode(value: unknown): value is string {
  return typeof value === 'string' && /^\d{6}$/u.test(value)
}

function isDistrictOfCity(districtCode: string, cityCode: string): boolean {
  return districtCode.slice(0, 4) === cityCode.slice(0, 4)
    && !districtCode.endsWith('00')
}

function isNonBlank(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0
}
