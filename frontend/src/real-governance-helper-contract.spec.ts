import { describe, expect, it } from 'vitest'
import {
  ORDINARY_MEMBER_ADMIN_REQUESTS,
  inspectAuditEnvelope,
  inspectForbiddenMatrix,
} from '../tests/e2e/support/real-governance'

describe('real governance E2E helper contracts', () => {
  it('accepts only the public audit allowlist and masked IP values', () => {
    expect(inspectAuditEnvelope({
      code: 0,
      message: 'success',
      timestamp: '2026-07-17T00:00:00Z',
      data: {
        items: [{
          id: '00000000-0000-0000-0000-000000000001',
          actorId: '00000000-0000-0000-0000-000000000002',
          actorIp: '127.0.0.0/24',
          targetType: 'USER',
          targetId: '00000000-0000-0000-0000-000000000003',
          action: 'DISABLE',
          reasonSummary: '[redacted]',
          createdAt: '2026-07-17T00:00:00Z',
        }],
        page: 1,
        pageSize: 20,
        total: 1,
      },
    }, 'DISABLE', 'USER', '00000000-0000-0000-0000-000000000003')).toEqual({
      safe: true,
      matchingCount: 1,
    })
  })

  it('rejects extra audit fields, raw IP and sensitive-looking response content', () => {
    expect(inspectAuditEnvelope({
      data: {
        items: [{
          id: '1', actorId: '2', actorIp: '127.0.0.1', targetType: 'USER', targetId: '3',
          action: 'DISABLE', reasonSummary: 'member@example.test', createdAt: 'now', token: 'secret',
        }],
      },
    }, 'DISABLE', 'USER', '3').safe).toBe(false)

    expect(inspectAuditEnvelope({
      debug: 'access_token=must-not-leak',
      data: {
        items: [{
          id: '1', actorId: '2', actorIp: null, targetType: 'USER', targetId: '3',
          action: 'DISABLE', reasonSummary: '账号已禁用', createdAt: 'now',
        }],
      },
    }, 'DISABLE', 'USER', '3').safe).toBe(false)
  })

  it('rejects an audit item for a different target even when its action matches', () => {
    expect(inspectAuditEnvelope({
      data: {
        items: [{
          id: '1', actorId: '2', actorIp: null, targetType: 'USER', targetId: 'other-target',
          action: 'DISABLE', reasonSummary: '[redacted]', createdAt: 'now',
        }],
      },
    }, 'DISABLE', 'USER', 'expected-target')).toEqual({ safe: false, matchingCount: 0 })
  })

  it('rejects extra audit items when the backend ignores an exact target filter', () => {
    const auditItem = (targetId: string) => ({
      id: targetId, actorId: '2', actorIp: '127.0.0.0/24', targetType: 'USER', targetId,
      action: 'DISABLE', reasonSummary: '账号已禁用', createdAt: 'now',
    })
    expect(inspectAuditEnvelope({
      data: { items: [auditItem('expected-target'), auditItem('other-target')] },
    }, 'DISABLE', 'USER', 'expected-target')).toEqual({ safe: false, matchingCount: 1 })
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
