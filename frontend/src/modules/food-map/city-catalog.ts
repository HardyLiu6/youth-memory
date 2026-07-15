import type { CityCatalogItem } from '@/types'

/** 对真实城市目录响应做运行时校验，避免畸形数据进入表单。 */
export function parseCityCatalogResponse(value: unknown): CityCatalogItem[] | null {
  if (!Array.isArray(value)) return null
  const result: CityCatalogItem[] = []
  const cityCodes = new Set<string>()
  for (const item of value) {
    if (!isCityCatalogItem(item) || cityCodes.has(item.cityCode)) return null
    cityCodes.add(item.cityCode)
    result.push(item)
  }
  return result
}

function isCityCatalogItem(value: unknown): value is CityCatalogItem {
  if (!value || typeof value !== 'object') return false
  const item = value as Record<string, unknown>
  return typeof item.cityCode === 'string'
    && /^\d{6}$/u.test(item.cityCode)
    && isNonBlank(item.cityName)
    && isNonBlank(item.provinceName)
    && isCoordinate(item.longitude, 73, 136)
    && isCoordinate(item.latitude, 3, 54)
    && isOptionalAdcode(item.provinceAdcode)
    && isOptionalAdcode(item.cityAdcode)
}

function isNonBlank(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0
}

function isCoordinate(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max
}

function isOptionalAdcode(value: unknown): boolean {
  return value === undefined || (typeof value === 'string' && /^\d{6}$/u.test(value))
}
