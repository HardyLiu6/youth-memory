import { describe, expect, it } from 'vitest'
import {
  ORDINARY_MEMBER_ADMIN_REQUESTS,
  containsNoSensitiveValues,
  inspectAuditEnvelope,
  inspectForbiddenMatrix,
  isEquivalentInviteRejection,
  matchesExactApiRequest,
} from '../tests/e2e/support/real-governance'

const ACTOR_ID = '00000000-0000-4000-8000-000000000002'
const TARGET_ID = '00000000-0000-4000-8000-000000000003'

function auditEnvelope(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    code: 0,
    message: 'success',
    timestamp: '2026-07-17T00:00:00',
    data: {
      items: [{
        id: '00000000-0000-4000-8000-000000000001',
        actorId: ACTOR_ID,
        actorIp: '127.0.0.0/24',
        targetType: 'USER',
        targetId: TARGET_ID,
        action: 'DISABLE',
        reasonSummary: '账号已禁用',
        createdAt: '2026-07-17T00:00:00Z',
      }],
      page: 1,
      pageSize: 20,
      total: 1,
    },
    ...overrides,
  }
}

describe('real governance E2E helper contracts', () => {
  it('accepts only the complete public audit schema, fixed summary and real masked networks', () => {
    expect(inspectAuditEnvelope(auditEnvelope(), 'DISABLE', 'USER', TARGET_ID, ACTOR_ID)).toEqual({
      safe: true,
      matchingCount: 1,
    })

    const ipv6 = auditEnvelope()
    const data = ipv6.data as { items: Array<Record<string, unknown>> }
    data.items[0]!.actorIp = '2001:db8:abcd:12::/64'
    expect(inspectAuditEnvelope(ipv6, 'DISABLE', 'USER', TARGET_ID, ACTOR_ID).safe).toBe(true)
  })

  it('rejects extra envelope, pagination or item fields', () => {
    expect(inspectAuditEnvelope(auditEnvelope({ debug: 'extra' }), 'DISABLE', 'USER', TARGET_ID, ACTOR_ID).safe)
      .toBe(false)

    const extraPage = auditEnvelope()
    ;(extraPage.data as Record<string, unknown>).cursor = 'extra'
    expect(inspectAuditEnvelope(extraPage, 'DISABLE', 'USER', TARGET_ID, ACTOR_ID).safe).toBe(false)

    const extraItem = auditEnvelope()
    const item = (extraItem.data as { items: Array<Record<string, unknown>> }).items[0]!
    item.metadata = null
    expect(inspectAuditEnvelope(extraItem, 'DISABLE', 'USER', TARGET_ID, ACTOR_ID).safe).toBe(false)
  })

  it('rejects arbitrary summaries, invalid UUID/time and host-identifying IP values', () => {
    for (const mutate of [
      (item: Record<string, unknown>) => { item.reasonSummary = '任意摘要' },
      (item: Record<string, unknown>) => { item.actorId = 'not-a-uuid' },
      (item: Record<string, unknown>) => { item.createdAt = 'not-a-time' },
      (item: Record<string, unknown>) => { item.actorIp = '999.1.2.0/24' },
      (item: Record<string, unknown>) => { item.actorIp = '127.0.0.1/24' },
      (item: Record<string, unknown>) => { item.actorIp = '2001:db8:abcd:12::1/64' },
    ]) {
      const value = auditEnvelope()
      mutate((value.data as { items: Array<Record<string, unknown>> }).items[0]!)
      expect(inspectAuditEnvelope(value, 'DISABLE', 'USER', TARGET_ID, ACTOR_ID).safe).toBe(false)
    }
  })

  it('rejects a different or additional audit target even when action matches', () => {
    const different = auditEnvelope()
    ;(different.data as { items: Array<Record<string, unknown>> }).items[0]!.targetId
      = '00000000-0000-4000-8000-000000000099'
    expect(inspectAuditEnvelope(different, 'DISABLE', 'USER', TARGET_ID, ACTOR_ID))
      .toEqual({ safe: false, matchingCount: 0 })

    const additional = auditEnvelope()
    const items = (additional.data as { items: Array<Record<string, unknown>> }).items
    items.push({ ...items[0]!, id: '00000000-0000-4000-8000-000000000004', targetId: ACTOR_ID })
    expect(inspectAuditEnvelope(additional, 'DISABLE', 'USER', TARGET_ID, ACTOR_ID))
      .toEqual({ safe: false, matchingCount: 1 })
  })

  it('rejects an audit item emitted by another otherwise-valid actor UUID', () => {
    const otherActor = auditEnvelope()
    ;(otherActor.data as { items: Array<Record<string, unknown>> }).items[0]!.actorId
      = '00000000-0000-4000-8000-000000000099'
    expect(inspectAuditEnvelope(otherActor, 'DISABLE', 'USER', TARGET_ID, ACTOR_ID).safe).toBe(false)
  })

  it('rejects generic and runtime-secret content anywhere in an audit envelope', () => {
    const runtimeSecret = 'runtime-invite-value'
    const genericLeak = auditEnvelope({ debug: 'access_token=must-not-leak' })
    expect(inspectAuditEnvelope(genericLeak, 'DISABLE', 'USER', TARGET_ID, ACTOR_ID).safe).toBe(false)

    const dynamicLeak = auditEnvelope()
    ;(dynamicLeak as Record<string, unknown>).message = `success ${runtimeSecret}`
    expect(inspectAuditEnvelope(dynamicLeak, 'DISABLE', 'USER', TARGET_ID, ACTOR_ID, [runtimeSecret]).safe)
      .toBe(false)
    expect(containsNoSensitiveValues(dynamicLeak, [runtimeSecret])).toBe(false)
    expect(containsNoSensitiveValues({ verificationCode: 'six-digit-value' })).toBe(false)
    expect(containsNoSensitiveValues(auditEnvelope(), [runtimeSecret])).toBe(true)
  })

  it('requires every ordinary-member admin request to be 403/40300 with no data', () => {
    expect(inspectForbiddenMatrix([
      { status: 403, code: 40300, data: null },
      { status: 403, code: 40300, data: null },
    ])).toBe(true)
    expect(inspectForbiddenMatrix([
      { status: 403, code: 40300, data: { items: [] } },
    ])).toBe(false)
  })

  it('normalizes disabled and nonexistent invite failures into one stable public result', () => {
    const stable = {
      status: 409,
      code: 40900,
      dataIsNull: true,
      apiMessage: '资源状态冲突',
      uiMessage: '注册信息无法使用，请检查后重试',
    }
    expect(isEquivalentInviteRejection(stable, { ...stable })).toBe(true)
    expect(isEquivalentInviteRejection(stable, { ...stable, code: 40400 })).toBe(false)
    expect(isEquivalentInviteRejection(stable, { ...stable, apiMessage: '请求成功' })).toBe(false)
    expect(isEquivalentInviteRejection(stable, { ...stable, uiMessage: '邀请码已停用' })).toBe(false)
  })

  it('matches admin waiters only when path, method and every expected query value agree', () => {
    const expected = { targetType: 'USER', targetId: TARGET_ID, action: 'DISABLE', page: '1', pageSize: '20' }
    expect(matchesExactApiRequest(
      `http://127.0.0.1/api/v1/admin/audit-logs?targetType=USER&targetId=${TARGET_ID}&action=DISABLE&page=1&pageSize=20`,
      'GET', '/api/v1/admin/audit-logs', expected,
    )).toBe(true)
    expect(matchesExactApiRequest(
      `http://127.0.0.1/api/v1/admin/audit-logs?targetType=USER&targetId=${TARGET_ID}&action=APPROVE&page=1&pageSize=20`,
      'GET', '/api/v1/admin/audit-logs', expected,
    )).toBe(false)
    expect(matchesExactApiRequest(
      `http://127.0.0.1/api/v1/admin/audit-logs?targetType=USER&targetId=${TARGET_ID}&action=DISABLE&page=2&pageSize=20`,
      'GET', '/api/v1/admin/audit-logs', expected,
    )).toBe(false)
  })

  it('covers every P0 admin read and representative write with real API paths', () => {
    expect(ORDINARY_MEMBER_ADMIN_REQUESTS).toEqual([
      { url: '/api/v1/admin/users?page=1&pageSize=1', method: 'GET' },
      { url: '/api/v1/admin/invite-codes?page=1&pageSize=1', method: 'GET' },
      { url: '/api/v1/admin/food-map-profiles?page=1&pageSize=1', method: 'GET' },
      { url: '/api/v1/admin/media-assets?page=1&pageSize=1', method: 'GET' },
      { url: '/api/v1/admin/audit-logs?page=1&pageSize=1', method: 'GET' },
      {
        url: '/api/v1/admin/users/00000000-0000-0000-0000-000000000000',
        method: 'PATCH',
        body: { action: 'DISABLE' },
      },
      {
        url: '/api/v1/admin/invite-codes',
        method: 'POST',
        body: { maxUses: 1, note: '权限闭包验证' },
      },
      {
        url: '/api/v1/admin/invite-codes/00000000-0000-0000-0000-000000000000',
        method: 'PATCH',
        body: { action: 'DISABLE' },
      },
      {
        url: '/api/v1/admin/food-map-profiles/00000000-0000-0000-0000-000000000000',
        method: 'PATCH',
        body: { action: 'HIDE' },
      },
      {
        url: '/api/v1/admin/media-assets/00000000-0000-0000-0000-000000000000',
        method: 'PATCH',
        body: { action: 'DELETE' },
      },
    ])
  })
})
