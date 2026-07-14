import { ApiError } from '@/api'

export type InvalidSessionView = 'login' | 'disabled'

/** 将不可恢复的认证错误统一映射为认证页入口。 */
export function getInvalidSessionView(error: unknown): InvalidSessionView | null {
  if (!(error instanceof ApiError)) return null
  if (error.code === 40301) return 'disabled'
  if (error.code === 40100) return 'login'
  return null
}

/** 生成失效会话对应的稳定认证页路径。 */
export function getInvalidSessionUrl(view: InvalidSessionView): string {
  return `/pages/auth/index?view=${view}`
}
