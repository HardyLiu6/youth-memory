import { expect, type Page, type Response } from '@playwright/test'
import { apiResponse } from './real-admission'

type UnknownRecord = Record<string, unknown>

const AUDIT_FIELDS = [
  'id', 'actorId', 'actorIp', 'targetType', 'targetId', 'action', 'reasonSummary', 'createdAt',
] as const
const FORBIDDEN_TEXT = /(?:[\w.+-]+@[\w.-]+\.[a-z]{2,}|\b1[3-9]\d{9}\b|https?:\/\/|bearer\s|access[_-]?token|object[_-]?key|invite[_-]?plaintext|code[_-]?hash|hash\s*[:=]|password|secret|\$2[aby]\$|argon2)/i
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

function maskedIp(value: unknown): boolean {
  return value === null || value === 'unknown'
    || (typeof value === 'string' && (
      /^(?:\d{1,3}\.){3}0\/24$/.test(value)
      || /^[0-9a-f:]+\/64$/i.test(value)
    ))
}

export function inspectAuditEnvelope(
  value: unknown,
  expectedAction: string,
  expectedTargetType: string,
  expectedTargetId: string,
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
  const safe = matching.length > 0
    && matching.length === items.length
    && !FORBIDDEN_TEXT.test(JSON.stringify(value))
    && items.every((candidate) => {
      const item = record(candidate)
      if (!item) return false
      const keys = Object.keys(item).sort()
      const allowlist = [...AUDIT_FIELDS].sort()
      return keys.length === allowlist.length
        && keys.every((key, index) => key === allowlist[index])
        && maskedIp(item.actorIp)
        && !FORBIDDEN_TEXT.test(JSON.stringify(item))
    })
  return { safe, matchingCount: matching.length }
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
    const observations = []
    try {
      for (const request of requests) {
        const { url, method } = request
        const body = 'body' in request ? request.body : undefined
        const response = await fetch(url, {
          method,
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
        observations.push({ status: response.status, code, data })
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
  await dialog.locator('#governance-confirm').click()
  const response = await responsePromise
  expect(response.status()).toBe(200)
  expect(record(response.request().postDataJSON())?.action).toBe(action)
  onCommitted?.(response)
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
  console.info('[governance-e2e] audit-tab-ready')
  await page.locator('#audit-target-type').selectOption(targetType)
  await page.locator('#audit-target-id input').fill(targetId)
  await page.locator('#audit-action').selectOption(action)
  console.info('[governance-e2e] audit-filter-ready')
  const responsePromise = apiResponse(page, '/api/v1/admin/audit-logs', 'GET')
  await page.locator('#admin-panel-audit-logs .primary-button').click()
  console.info('[governance-e2e] audit-filter-clicked')
  const response = await responsePromise
  console.info('[governance-e2e] audit-response')
  expect(response.status()).toBe(200)
  await expect(page.locator('article.audit-card')).not.toHaveCount(0)
  return response.json()
}
