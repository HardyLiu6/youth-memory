import {
  getInvalidSessionUrl,
  getInvalidSessionView,
} from '@/modules/auth/session-failure'
import type { AccountStatus, CurrentAccount } from '@/types'

export type AccountDestination = 'dashboard' | 'pending' | 'rejected' | 'disabled'

interface ActivePageSession {
  token: string | null
  account: CurrentAccount | null
  fetchAccount: () => Promise<void>
  logout: () => void
}

interface ActivePageNavigation {
  reLaunch: (options: { url: string }) => void
  showToast: (options: { title: string; icon: 'none' }) => void
}

/** 将后端账号状态唯一解析为客户端目的地，不执行导航。 */
export function resolveAccountDestination(
  accountStatus?: AccountStatus,
): AccountDestination | null {
  switch (accountStatus) {
    case 'ACTIVE':
      return 'dashboard'
    case 'PENDING':
      return 'pending'
    case 'REJECTED':
      return 'rejected'
    case 'DISABLED':
    case 'DELETED':
      return 'disabled'
    default:
      return null
  }
}

/** 将已解析目的地转换为稳定路由。 */
export function getAccountDestinationUrl(destination: AccountDestination): string {
  return destination === 'dashboard'
    ? '/pages/dashboard/index'
    : `/pages/auth/index?view=${destination}`
}

/** 在直接请求 user/map/media 接口前确认当前账号为 ACTIVE。 */
export async function guardActivePageAccess(
  session: ActivePageSession,
  navigation: ActivePageNavigation,
): Promise<boolean> {
  if (!session.token) {
    session.logout()
    navigation.reLaunch({ url: '/pages/auth/index?view=login' })
    return false
  }

  try {
    if (!session.account) await session.fetchAccount()
  } catch (error) {
    const invalidView = getInvalidSessionView(error)
    if (invalidView) {
      if (session.token) session.logout()
      navigation.reLaunch({ url: getInvalidSessionUrl(invalidView) })
      return false
    }
    navigation.showToast({
      title: '暂时无法确认账号状态，请稍后重试',
      icon: 'none',
    })
    return false
  }

  if (!session.token) {
    navigation.reLaunch({ url: '/pages/auth/index?view=login' })
    return false
  }

  const destination = resolveAccountDestination(session.account?.accountStatus)
  if (destination === 'dashboard') return true
  if (destination) {
    if (destination === 'disabled') session.logout()
    navigation.reLaunch({ url: getAccountDestinationUrl(destination) })
    return false
  }

  navigation.showToast({
    title: '暂时无法确认账号状态，请稍后重试',
    icon: 'none',
  })
  return false
}

/** 仅当门禁允许时执行页面原有初始化 loader。 */
export async function runActivePageInitialization(
  guard: () => Promise<boolean>,
  loader: () => void | Promise<void>,
): Promise<boolean> {
  if (!await guard()) return false
  await loader()
  return true
}
