import { expect, test, type BrowserContext } from '@playwright/test'
import {
  closeContexts,
  createActiveMember,
  observed,
} from './support/real-admission'

test('真实后端完成邀请码注册、待审核隔离与管理员通过闭环', async ({ browser }) => {
  const contexts: BrowserContext[] = []
  let primaryError: unknown = null
  const cleanupErrors: unknown[] = []

  try {
    const session = await createActiveMember(browser)
    contexts.push(session.adminContext, session.memberContext)

    const pendingIsolationObservations = session.memberApi.filter(item => (
      item.status === 403
      && item.method === 'GET'
      && ['/api/v1/users', '/api/v1/food-map/cities'].includes(item.path)
    ))
    expect(pendingIsolationObservations).toHaveLength(2)
    expect(pendingIsolationObservations).toEqual(expect.arrayContaining([
      { method: 'GET', path: '/api/v1/users', status: 403 },
      { method: 'GET', path: '/api/v1/food-map/cities', status: 403 },
    ]))

    // helper 在审批前已经真实触发并断言 PENDING 40301，这里核对完整网络闭环。
    expect(observed(session.adminApi, '/api/v1/auth/login', 200, 'POST')).toBe(true)
    expect(observed(session.adminApi, '/api/v1/auth/me', 200, 'GET')).toBe(true)
    expect(observed(session.adminApi, '/api/v1/admin/invite-codes', 200, 'POST')).toBe(true)
    expect(observed(session.adminApi, '/api/v1/admin/users', 200, 'GET')).toBe(true)
    expect(observed(session.adminApi, /^\/api\/v1\/admin\/users\/[^/]+$/, 200, 'PATCH')).toBe(true)
    expect(observed(session.memberApi, '/api/v1/auth/send-verify-code', 200, 'POST')).toBe(true)
    expect(observed(session.memberApi, '/api/v1/auth/register', 200, 'POST')).toBe(true)
    expect(observed(session.memberApi, '/api/v1/users', 403, 'GET')).toBe(true)
    expect(observed(session.memberApi, '/api/v1/food-map/cities', 403, 'GET')).toBe(true)
    expect(session.memberApi.filter(item => (
      item.path === '/api/v1/auth/me' && item.status === 200 && item.method === 'GET'
    ))).toHaveLength(2)
  } catch (error) {
    primaryError = error
  } finally {
    try {
      await closeContexts(contexts)
    } catch (error) {
      cleanupErrors.push(error)
    }
  }

  if (primaryError && cleanupErrors.length) {
    throw new AggregateError([primaryError, ...cleanupErrors], '准入 E2E 主流程与上下文关闭均失败')
  }
  if (primaryError) throw primaryError
  if (cleanupErrors.length) throw new AggregateError(cleanupErrors, '准入 E2E 上下文关闭失败')
})
