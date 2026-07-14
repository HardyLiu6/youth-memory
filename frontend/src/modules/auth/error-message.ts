import { ApiError } from '@/api'
import type { ApiErrorCode } from '@/types'

const AUTH_ERROR_MESSAGES: Partial<Record<ApiErrorCode, string>> = {
  40000: '请检查填写内容后重试',
  40100: '登录状态已失效，请重新登录',
  40101: '邮箱或密码错误',
  40300: '当前账号状态无法执行此操作',
  40301: '账号当前不可用，请联系管理员',
  40900: '注册信息无法使用，请检查后重试',
  42900: '操作过于频繁，请稍后重试',
  50000: '服务暂时不可用，请稍后重试',
  NETWORK_ERROR: '服务暂时不可用，请稍后重试',
}

/** 将认证接口错误转换为不会回显底层详情的稳定产品文案。 */
export function getAuthErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    return AUTH_ERROR_MESSAGES[error.code] || '操作失败，请稍后重试'
  }
  return '操作失败，请稍后重试'
}
