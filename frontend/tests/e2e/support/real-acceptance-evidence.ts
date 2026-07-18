type UnknownRecord = Record<string, unknown>

export type DirectoryEvidenceMode = 'page' | 'detail'

export interface CityCenterEvidence {
  safe: boolean
  catalogCount: number
  aggregationCount: number
  centerMatchesExactly: boolean
}

export interface DirectoryPrivacyEvidence {
  safe: boolean
  targetCount: number
}

const ENVELOPE_KEYS = ['code', 'data', 'message', 'timestamp'] as const
const DIRECTORY_KEYS = [
  'avatarAssetId',
  'bio',
  'className',
  'contacts',
  'currentCityCode',
  'currentStatus',
  'graduationYear',
  'major',
  'nickname',
  'realName',
  'userId',
] as const
const CONTACT_KEYS = ['maskedValue', 'type', 'visibleToActiveUsers'] as const
const PAGE_KEYS = ['items', 'page', 'pageSize', 'total'] as const
const CATALOG_KEYS = [
  'cityAdcode', 'cityCode', 'cityName', 'latitude', 'longitude', 'provinceAdcode', 'provinceName',
] as const
const AGGREGATION_KEYS = [
  ...CATALOG_KEYS, 'coffeeCount', 'openToMeetCount', 'visibleMemberCount',
] as const
const GENERIC_SECRET = /bearer\s|access[_-]?token|password|verification[_-]?code|invite[_-]?(?:code|plaintext)|encrypted[_-]?value|encryption[_-]?key|object[_-]?key|bucket[_-]?name|secret[_-]?key|x-amz|https?:\/\//i

function record(value: unknown): UnknownRecord | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as UnknownRecord
    : null
}

function hasExactKeys(value: UnknownRecord, keys: readonly string[]): boolean {
  const actual = Object.keys(value).sort()
  const expected = [...keys].sort()
  return actual.length === expected.length && actual.every((key, index) => key === expected[index])
}

function hasSafeEnvelopeShape(value: unknown): value is UnknownRecord {
  const envelope = record(value)
  return Boolean(
    envelope
    && hasExactKeys(envelope, ENVELOPE_KEYS)
    && typeof envelope.code === 'number'
    && typeof envelope.message === 'string'
    && typeof envelope.timestamp === 'string'
    && envelope.timestamp.length > 0,
  )
}

function containsNoSecrets(value: unknown, runtimeSecrets: readonly string[]): boolean {
  const serialized = JSON.stringify(value)
  return !GENERIC_SECRET.test(serialized)
    && runtimeSecrets.every(secret => !secret || !serialized.includes(secret))
}

function isNonNegativeInteger(value: unknown): boolean {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0
}

function isUuid(value: unknown): boolean {
  return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
}

function isNullableString(value: unknown): boolean {
  return value === null || typeof value === 'string'
}

function isContact(value: unknown): boolean {
  const contact = record(value)
  return Boolean(
    contact
    && hasExactKeys(contact, CONTACT_KEYS)
    && typeof contact.type === 'string'
    && typeof contact.maskedValue === 'string'
    && contact.visibleToActiveUsers === true,
  )
}

function isDirectoryItem(value: unknown): value is UnknownRecord {
  const item = record(value)
  return Boolean(
    item
    && hasExactKeys(item, DIRECTORY_KEYS)
    && isUuid(item.userId)
    && typeof item.nickname === 'string'
    && isNullableString(item.realName)
    && isNullableString(item.className)
    && isNullableString(item.major)
    && (item.graduationYear === null || isNonNegativeInteger(item.graduationYear))
    && isNullableString(item.currentCityCode)
    && isNullableString(item.currentStatus)
    && isNullableString(item.bio)
    && (item.avatarAssetId === null || isUuid(item.avatarAssetId))
    && Array.isArray(item.contacts)
    && item.contacts.every(isContact),
  )
}

function isCityItem(value: unknown, keys: readonly string[]): value is UnknownRecord {
  const item = record(value)
  return Boolean(
    item
    && hasExactKeys(item, keys)
    && typeof item.cityCode === 'string'
    && typeof item.cityName === 'string'
    && typeof item.provinceName === 'string'
    && typeof item.provinceAdcode === 'string'
    && typeof item.cityAdcode === 'string'
    && typeof item.longitude === 'number'
    && Number.isFinite(item.longitude)
    && typeof item.latitude === 'number'
    && Number.isFinite(item.latitude),
  )
}

/** 检查 PENDING 请求只得到通用、无数据、无秘密的账号状态错误信封。 */
export function inspectPendingForbiddenEnvelope(
  value: unknown,
  runtimeIdentities: readonly string[] = [],
): boolean {
  if (!hasSafeEnvelopeShape(value)) return false
  return value.code === 40301
    && value.message === '账号不可用'
    && value.data === null
    && containsNoSecrets(value, runtimeIdentities)
}

/** 将真实受控城市目录与聚合结果按 cityCode 一一对应，并逐值比较其中心点。 */
export function inspectCityCenterEvidence(
  catalogEnvelope: unknown,
  aggregationEnvelope: unknown,
  cityCode: string,
): CityCenterEvidence {
  if (!hasSafeEnvelopeShape(catalogEnvelope) || !hasSafeEnvelopeShape(aggregationEnvelope)
    || catalogEnvelope.code !== 0 || aggregationEnvelope.code !== 0
    || !Array.isArray(catalogEnvelope.data) || !Array.isArray(aggregationEnvelope.data)) {
    return { safe: false, catalogCount: 0, aggregationCount: 0, centerMatchesExactly: false }
  }
  const catalogSafe = catalogEnvelope.data.every(item => isCityItem(item, CATALOG_KEYS))
  const aggregationSafe = aggregationEnvelope.data.every(item => (
    isCityItem(item, AGGREGATION_KEYS)
    && isNonNegativeInteger(record(item)?.visibleMemberCount)
    && isNonNegativeInteger(record(item)?.openToMeetCount)
    && isNonNegativeInteger(record(item)?.coffeeCount)
  ))
  const catalog = catalogEnvelope.data.filter(item => record(item)?.cityCode === cityCode)
  const aggregation = aggregationEnvelope.data.filter(item => record(item)?.cityCode === cityCode)
  const controlled = record(catalog[0])
  const aggregate = record(aggregation[0])
  return {
    safe: catalogSafe && aggregationSafe && containsNoSecrets(catalogEnvelope, [])
      && containsNoSecrets(aggregationEnvelope, []),
    catalogCount: catalog.length,
    aggregationCount: aggregation.length,
    centerMatchesExactly: catalog.length === 1
      && aggregation.length === 1
      && controlled?.longitude === aggregate?.longitude
      && controlled?.latitude === aggregate?.latitude,
  }
}

/** 检查未公开同学录资料的直接详情请求只返回通用 404。 */
export function inspectDirectoryDetailRejection(
  value: unknown,
  runtimeSecrets: readonly string[],
): boolean {
  return hasSafeEnvelopeShape(value)
    && value.code === 40400
    && value.data === null
    && containsNoSecrets(value, runtimeSecrets)
}

/** 检查同学录列表或详情的精确 DTO 白名单及目标用户的隐藏字段。 */
export function inspectDirectoryPrivacyEnvelope(
  value: unknown,
  mode: DirectoryEvidenceMode,
  targetId: string,
  runtimeSecrets: readonly string[],
): DirectoryPrivacyEvidence {
  if (!hasSafeEnvelopeShape(value) || value.code !== 0 || !containsNoSecrets(value, runtimeSecrets)) {
    return { safe: false, targetCount: 0 }
  }

  let items: unknown[]
  if (mode === 'detail') {
    items = [value.data]
  } else {
    const page = record(value.data)
    if (!page || !hasExactKeys(page, PAGE_KEYS) || !Array.isArray(page.items)
      || !(typeof page.page === 'number' && isNonNegativeInteger(page.page) && page.page >= 1)
      || !(typeof page.pageSize === 'number' && isNonNegativeInteger(page.pageSize) && page.pageSize >= 1)
      || !(typeof page.total === 'number' && isNonNegativeInteger(page.total) && page.total >= page.items.length)) {
      return { safe: false, targetCount: 0 }
    }
    items = page.items
  }

  if (!items.every(isDirectoryItem)) return { safe: false, targetCount: 0 }
  const targets = items.filter(item => record(item)?.userId === targetId)
  const targetFieldsHidden = targets.every((item) => {
    const target = record(item)
    return target?.realName === null
      && target.avatarAssetId === null
      && Array.isArray(target.contacts)
      && target.contacts.length === 0
  })
  return {
    safe: targetFieldsHidden,
    targetCount: targets.length,
  }
}
