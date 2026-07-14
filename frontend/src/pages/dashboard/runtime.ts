import {
  getInvalidSessionUrl,
  getInvalidSessionView,
} from '@/modules/auth/session-failure'
import type { CurrentAccount } from '@/types'

export type DashboardAccessState =
  | 'checking'
  | 'active'
  | 'unavailable'
  | 'error'
  | 'unauthenticated'

interface DashboardSession {
  token: string | null
  isLoggedIn: boolean
  account: CurrentAccount | null
  fetchAccount: () => Promise<void>
  logout: () => void
}

interface DashboardNavigation {
  reLaunch: (options: { url: string }) => void
}

/** 资料接口接通前使用中性称呼，不根据账号 ID 伪造姓名。 */
export function getDashboardDisplayName(): string {
  return '同学'
}

/** 在任何受保护组件挂载前恢复账号并裁决仪表盘访问状态。 */
export async function initializeDashboardAccess(
  session: DashboardSession,
  navigation: DashboardNavigation,
): Promise<DashboardAccessState> {
  if (!session.isLoggedIn) {
    session.logout()
    navigation.reLaunch({ url: '/pages/auth/index?view=login' })
    return 'unauthenticated'
  }

  try {
    if (!session.account) {
      await session.fetchAccount()
    }
  } catch (error) {
    const invalidView = getInvalidSessionView(error)
    if (invalidView) {
      if (session.token) session.logout()
      if (invalidView === 'disabled') return 'unavailable'
      navigation.reLaunch({ url: getInvalidSessionUrl(invalidView) })
      return 'unauthenticated'
    }
    if (!session.token) {
      navigation.reLaunch({ url: '/pages/auth/index?view=login' })
      return 'unauthenticated'
    }
    return 'error'
  }

  switch (session.account?.accountStatus) {
    case 'ACTIVE':
      return 'active'
    case 'PENDING':
      navigation.reLaunch({ url: '/pages/auth/index?view=pending' })
      return 'checking'
    case 'REJECTED':
      navigation.reLaunch({ url: '/pages/auth/index?view=rejected' })
      return 'checking'
    case 'DISABLED':
    case 'DELETED':
      session.logout()
      return 'unavailable'
    default:
      return 'error'
  }
}
