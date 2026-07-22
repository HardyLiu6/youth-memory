import { expect, type Page, type Response } from '@playwright/test'
import { apiResponse } from './real-admission'
type UnknownRecord = Record<string, unknown>

const ENVELOPE_FIELDS = ['code', 'message', 'data', 'timestamp'] as const
const PAGE_FIELDS = ['items', 'page', 'pageSize', 'total'] as const
const AUDIT_FIELDS = [
  'id', 'actorId', 'actorIp', 'targetType', 'targetId', 'action', 'reasonSummary', 'createdAt',
] as const
const FORBIDDEN_TEXT = /(?:[\w.+-]+@[\w.-]+\.[a-z]{2,}|\b1[3-9]\d{9}\b|https?:\/\/|bearer\s|access[_-]?token|object[_-]?key|plaintext|verification[_-]?code|code[_-]?hash|hash\s*[:=]|password|secret|\$2[aby]\$|argon2)/i
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const TIMESTAMP_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})?$/
const SUMMARY_BY_ACTION: Record<string, string> = {
  APPROVE: '审核已通过',
  HIDE: '内容已隐藏',
  INVITE_DISABLE: '邀请码已停用',
  DISABLE: '账号已禁用',
}
const NIL_UUID = '00000000-0000-0000-0000-000000000000'

export const ORDINARY_MEMBER_ADMIN_REQUESTS = [
  { url: '/api/v1/admin/users?page=1&pageSize=1', method: 'GET' },
  { url: '/api/v1/admin/invite-codes?page=1&pageSize=1', method: 'GET' },
  { url: '/api/v1/admin/food-map-profiles?page=1&pageSize=1', method: 'GET' },
  { url: '/api/v1/admin/media-assets?page=1&pageSize=1', method: 'GET' },
  { url: '/api/v1/admin/audit-logs?page=1&pageSize=1', method: 'GET' },
  { url: `/api/v1/admin/users/${NIL_UUID}`, method: 'PATCH', body: { action: 'DISABLE' } },
  {
    url: '/api/v1/admin/invite-codes',
    method: 'POST',
    body: { maxUses: 1, note: '权限闭包验证' },
  },
  { url: `/api/v1/admin/invite-codes/${NIL_UUID}`, method: 'PATCH', body: { action: 'DISABLE' } },
  { url: `/api/v1/admin/food-map-profiles/${NIL_UUID}`, method: 'PATCH', body: { action: 'HIDE' } },
  { url: `/api/v1/admin/media-assets/${NIL_UUID}`, method: 'PATCH', body: { action: 'DELETE' } },
] as const

function record(value: unknown): UnknownRecord | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as UnknownRecord
    : null
}

function hasExactKeys(value: UnknownRecord, allowlist: readonly string[]): boolean {
  const actual = Object.keys(value).sort()
  const expected = [...allowlist].sort()
  return actual.length === expected.length
    && actual.every((key, index) => key === expected[index])
}

function validTimestamp(value: unknown): boolean {
  return typeof value === 'string'
    && TIMESTAMP_PATTERN.test(value)
    && Number.isFinite(Date.parse(value))
}

function validIpv4Network(value: string): boolean {
  const match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})\/24$/.exec(value)
  if (!match) return false
  const octets = match.slice(1).map(Number)
  return octets.every(octet => Number.isInteger(octet) && octet >= 0 && octet <= 255)
    && octets[3] === 0
}

function validIpv6Network(value: string): boolean {
  if (!value.endsWith('/64')) return false
  const address = value.slice(0, -3)
  if (!/^[0-9a-f:]+$/i.test(address) || address.includes(':::')) return false
  const separatorCount = address.split('::').length - 1
  if (separatorCount > 1) return false
  const [leftText, rightText = ''] = address.split('::')
  const left = leftText ? leftText.split(':') : []
  const right = rightText ? rightText.split(':') : []
  if (![...left, ...right].every(group => /^[0-9a-f]{1,4}$/i.test(group))) return false
  if (separatorCount === 0 && left.length !== 8) return false
  if (separatorCount === 1 && left.length + right.length >= 8) return false
  const zeroCount = separatorCount === 1 ? 8 - left.length - right.length : 0
  const groups = [...left, ...Array.from({ length: zeroCount }, () => '0'), ...right]
  return groups.length === 8 && groups.slice(4).every(group => Number.parseInt(group, 16) === 0)
}

function maskedIp(value: unknown): boolean {
  return value === null || value === 'unknown'
    || (typeof value === 'string' && (validIpv4Network(value) || validIpv6Network(value)))
}

export function containsNoSensitiveValues(value: unknown, runtimeSecrets: readonly string[] = []): boolean {
  let serialized = ''
  try {
    serialized = JSON.stringify(value) ?? ''
  } catch {
    return false
  }
  return !FORBIDDEN_TEXT.test(serialized)
    && runtimeSecrets.filter(secret => secret.length > 0).every(secret => !serialized.includes(secret))
}

export function inspectAuditEnvelope(
  value: unknown,
  expectedAction: string,
  expectedTargetType: string,
  expectedTargetId: string,
  expectedActorId: string,
  runtimeSecrets: readonly string[] = [],
): { safe: boolean; matchingCount: number } {
  const envelope = record(value)
  const data = record(envelope?.data)
  const rawItems = data?.items
  const items = Array.isArray(rawItems) ? rawItems : []
  const matching = items.filter((item) => {
    const candidate = record(item)
    return candidate?.action === expectedAction
      && candidate.targetType === expectedTargetType
      && candidate.targetId === expectedTargetId
  })
  const expectedSummary = SUMMARY_BY_ACTION[expectedAction]
  const safe = Boolean(envelope && data && expectedSummary)
    && hasExactKeys(envelope!, ENVELOPE_FIELDS)
    && envelope!.code === 0
    && typeof envelope!.message === 'string'
    && validTimestamp(envelope!.timestamp)
    && hasExactKeys(data!, PAGE_FIELDS)
    && Number.isInteger(data!.page) && Number(data!.page) >= 1
    && Number.isInteger(data!.pageSize) && Number(data!.pageSize) >= 1 && Number(data!.pageSize) <= 50
    && Number.isInteger(data!.total) && Number(data!.total) >= items.length
    && matching.length > 0
    && matching.length === items.length
    && containsNoSensitiveValues(value, runtimeSecrets)
    && items.every((candidate) => {
      const item = record(candidate)
      if (!item) return false
      return hasExactKeys(item, AUDIT_FIELDS)
        && UUID_PATTERN.test(String(item.id))
        && UUID_PATTERN.test(String(item.actorId))
        && item.actorId === expectedActorId
        && UUID_PATTERN.test(String(item.targetId))
        && maskedIp(item.actorIp)
        && item.reasonSummary === expectedSummary
        && validTimestamp(item.createdAt)
        && containsNoSensitiveValues(item, runtimeSecrets)
    })
  return { safe, matchingCount: matching.length }
}

export interface InviteRejectionObservation {
  status: number
  code: number | null
  dataIsNull: boolean
  apiMessage: string
  uiMessage: string
}

export function isEquivalentInviteRejection(
  first: InviteRejectionObservation,
  second: InviteRejectionObservation,
): boolean {
  const expected: InviteRejectionObservation = {
    status: 409,
    code: 40900,
    dataIsNull: true,
    apiMessage: '资源状态冲突',
    uiMessage: '注册信息无法使用，请检查后重试',
  }
  return [first, second].every(candidate => (
    candidate.status === expected.status
    && candidate.code === expected.code
    && candidate.dataIsNull === expected.dataIsNull
    && candidate.apiMessage === expected.apiMessage
    && candidate.uiMessage === expected.uiMessage
  ))
}

export function matchesExactApiRequest(
  rawUrl: string,
  method: string,
  expectedPath: string,
  expectedQuery: Readonly<Record<string, string>> = {},
  expectedMethod = 'GET',
): boolean {
  if (method !== expectedMethod) return false
  const url = new URL(rawUrl)
  const actualKeys: string[] = []
  url.searchParams.forEach((_value, key) => actualKeys.push(key))
  const expectedKeys = Object.keys(expectedQuery)
  return url.pathname === expectedPath
    && actualKeys.length === expectedKeys.length
    && expectedKeys.every(key => url.searchParams.get(key) === expectedQuery[key])
}

export function inspectForbiddenMatrix(
  responses: Array<{ status: number; code: number | null; data: unknown }>,
): boolean {
  return responses.length > 0 && responses.every(item => (
    item.status === 403 && item.code === 40300 && item.data === null
  ))
}

export async function forbiddenAdminMatrix(page: Page): Promise<boolean> {
  return page.evaluate(async (requests) => {
    const storage = (window as typeof window & {
      uni?: { getStorageSync: (key: string) => unknown }
    }).uni
    const stored = storage?.getStorageSync('ym_access_token')
    if (typeof stored !== 'string' || !stored.startsWith('enc:')) return false
    let token = ''
    try {
      token = decodeURIComponent(escape(atob(stored.slice(4))))
    } catch {
      return false
    }
    const observations: Array<{ status: number; code: number | null; data: unknown }> = []
    try {
      for (let offset = 0; offset < requests.length; offset += 3) {
        const batch = await Promise.all(requests.slice(offset, offset + 3).map(async (request) => {
          const { url, method } = request
          const body = 'body' in request ? request.body : undefined
          const response = await fetch(url, {
            method,
            signal: AbortSignal.timeout(10_000),
            headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
            ...(body ? { body: JSON.stringify(body) } : {}),
          })
          let code: number | null = null
          let data: unknown = 'unreadable'
          try {
            const envelope = await response.json() as { code?: unknown; data?: unknown }
            code = typeof envelope.code === 'number' ? envelope.code : null
            data = Object.prototype.hasOwnProperty.call(envelope, 'data') ? envelope.data : 'missing'
          } catch {
            // 只返回状态、业务码和 data 是否为空，响应正文与令牌留在浏览器闭包内。
          }
          return { status: response.status, code, data }
        }))
        observations.push(...batch)
      }
    } finally {
      token = ''
    }
    return observations.length === requests.length && observations.every(item => (
      item.status === 403 && item.code === 40300 && item.data === null
    ))
  }, ORDINARY_MEMBER_ADMIN_REQUESTS)
}

export async function governanceMutation(
  page: Page,
  card: ReturnType<Page['locator']>,
  buttonName: string,
  endpoint: RegExp,
  action: string,
  onCommitted?: (response: Response) => void,
): Promise<Response> {
  const responsePromise = apiResponse(page, endpoint, 'PATCH')
  await card.getByRole('button', { name: buttonName, exact: true }).click()
  const dialog = page.locator('#governance-dialog')
  await expect(dialog).toBeVisible()
  if (['REJECT', 'DISABLE', 'HIDE', 'DELETE'].includes(action)) {
    await dialog.locator('#governance-reason textarea').fill('真实联调治理验证')
  }
  await dialog.locator('#governance-confirm').click()
  const response = await responsePromise
  expect(response.status()).toBe(200)
  onCommitted?.(response)
  expect(record(response.request().postDataJSON())?.action).toBe(action)
  await expect(dialog).toBeHidden()
  return response
}

export async function auditByAction(
  page: Page,
  action: string,
  targetType: string,
  targetId: string,
): Promise<unknown> {
  await page.locator('#admin-tab-audit-logs').click()
  const filterButton = page.locator('#admin-panel-audit-logs').getByRole('button', {
    name: '应用筛选', exact: true,
  })
  await expect(filterButton).toBeEnabled()
  await page.locator('#audit-target-type').selectOption(targetType)
  await page.locator('#audit-target-id input').fill(targetId)
  await page.locator('#audit-action').selectOption(action)
  const responsePromise = page.waitForResponse(response => matchesExactApiRequest(
    response.url(),
    response.request().method(),
    '/api/v1/admin/audit-logs',
    { targetType, targetId, action, page: '1', pageSize: '20' },
  ))
  await filterButton.click()
  const response = await responsePromise
  expect(response.status()).toBe(200)
  await expect(page.locator('article.audit-card')).not.toHaveCount(0)
  return response.json()
}
