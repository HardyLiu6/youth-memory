const AMAP_TOKEN_PATTERN = /^[A-Za-z0-9_-]{8,128}$/

/** 高德公开 Key 与安全码只接受不含 URL 分隔符的有限 token。 */
export function isAmapToken(value: unknown): value is string {
  return typeof value === 'string' && AMAP_TOKEN_PATTERN.test(value)
}
