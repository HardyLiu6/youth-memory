import { getInvalidSessionView } from '@/modules/auth/session-failure'
import {
  getAccountDestinationUrl,
  resolveAccountDestination,
} from '@/modules/auth/page-access'
import type { CurrentAccount } from '@/types'

export type AuthView = 'login' | 'register' | 'pending' | 'rejected' | 'disabled'

/** 将非敏感 URL notice code 映射为稳定页面文案。 */
export function getAuthNoticeMessage(notice?: string): string {
  if (notice === 'application-submitted') {
    return '申请已提交，请登录查看审核状态'
  }
  if (notice === 'reapply-refresh-pending') {
    return '申请已提交，状态暂未刷新，请稍后刷新'
  }
  return ''
}

interface AuthSession {
  token: string | null
  account: CurrentAccount | null
  fetchAccount: () => Promise<void>
  logout: () => void
}

interface AuthNavigation {
  reLaunch: (options: { url: string }) => void
}

/** 只展示后端实际返回的审核原因，空值不生成管理员备注。 */
export function getRejectionReason(account: CurrentAccount | null): string {
  return account?.rejectionReason?.trim() || ''
}

/**
 * 恢复认证页会话，并将后端账号状态收敛到页面入口。
 * PENDING/REJECTED 留在当前认证页，避免在 onLoad 中重复导航。
 */
export async function restoreAuthPageSession(
  session: AuthSession,
  requestedView: AuthView,
  navigation: AuthNavigation,
): Promise<AuthView> {
  if (!session.token) return requestedView

  try {
    if (!session.account) {
      await session.fetchAccount()
    }
  } catch (error) {
    const invalidView = getInvalidSessionView(error)
    if (invalidView) {
      if (session.token) session.logout()
      return invalidView
    }
    throw error
  }

  const destination = resolveAccountDestination(session.account?.accountStatus)
  if (destination === 'dashboard') {
    navigation.reLaunch({ url: getAccountDestinationUrl(destination) })
    return requestedView
  }
  if (destination === 'pending' || destination === 'rejected') return destination
  if (destination === 'disabled') {
    session.logout()
    return 'disabled'
  }
  return requestedView
}
