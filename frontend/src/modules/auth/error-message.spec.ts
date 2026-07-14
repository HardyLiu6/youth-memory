import { describe, expect, it } from 'vitest'
import { ApiError } from '@/api'
import { getAuthErrorMessage } from './error-message'

describe('getAuthErrorMessage', () => {
  const sensitiveMessage = [
    'student@example.com',
    'invite=YM-SECRET',
    'token=jwt-secret',
    'https://internal.example/api/v1/auth',
  ].join(' ')

  it.each([
    [40101, '邮箱或密码错误'],
    [40301, '账号当前不可用，请联系管理员'],
    [40300, '当前账号状态无法执行此操作'],
    [40900, '注册信息无法使用，请检查后重试'],
    [42900, '操作过于频繁，请稍后重试'],
    [40000, '请检查填写内容后重试'],
    [50000, '服务暂时不可用，请稍后重试'],
    ['NETWORK_ERROR', '服务暂时不可用，请稍后重试'],
  ] as const)('maps %s to stable product copy', (code, expected) => {
    const result = getAuthErrorMessage(new ApiError(code, sensitiveMessage, 500))

    expect(result).toBe(expected)
    expect(result).not.toContain('student@example.com')
    expect(result).not.toContain('YM-SECRET')
    expect(result).not.toContain('jwt-secret')
    expect(result).not.toContain('https://')
  })

  it('uses neutral copy for unknown errors without exposing their message', () => {
    const result = getAuthErrorMessage(new Error(sensitiveMessage))

    expect(result).toBe('操作失败，请稍后重试')
    expect(result).not.toContain('student@example.com')
    expect(result).not.toContain('internal.example')
  })
})
