import {
  getCurrentScope,
  onScopeDispose,
  ref,
  watch,
  type Ref,
} from 'vue'
import {
  getInvalidSessionUrl,
  getInvalidSessionView,
} from '@/modules/auth/session-failure'
import type { SessionInvalidationCode } from '@/modules/auth/session-events'
import type { AccountStatus, CurrentAccount } from '@/types'

export type AccountDestination = 'dashboard' | 'pending' | 'rejected' | 'disabled'
export type PageAccessState = 'checking' | 'active' | 'error' | 'denied'

interface ActivePageSession {
  token: string | null
  account: CurrentAccount | null
  sessionFailureCode?: SessionInvalidationCode | null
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

async function resolveActivePageAccess(
  session: ActivePageSession,
  navigation: ActivePageNavigation,
  notifyError: boolean,
): Promise<PageAccessState> {
  if (!session.token) {
    session.logout()
    navigation.reLaunch({ url: '/pages/auth/index?view=login' })
    return 'denied'
  }

  try {
    await session.fetchAccount()
  } catch (error) {
    const invalidView = getInvalidSessionView(error)
    if (invalidView) {
      if (session.token) session.logout()
      navigation.reLaunch({ url: getInvalidSessionUrl(invalidView) })
      return 'denied'
    }
    if (notifyError) {
      navigation.showToast({
        title: '暂时无法确认账号状态，请稍后重试',
        icon: 'none',
      })
    }
    return 'error'
  }

  if (!session.token) {
    const invalidView = session.sessionFailureCode === 40301 ? 'disabled' : 'login'
    navigation.reLaunch({ url: getInvalidSessionUrl(invalidView) })
    return 'denied'
  }

  const destination = resolveAccountDestination(session.account?.accountStatus)
  if (destination === 'dashboard') return 'active'
  if (destination) {
    if (destination === 'disabled') session.logout()
    navigation.reLaunch({ url: getAccountDestinationUrl(destination) })
    return 'denied'
  }

  if (notifyError) {
    navigation.showToast({
      title: '暂时无法确认账号状态，请稍后重试',
      icon: 'none',
    })
  }
  return 'error'
}

/** 在直接请求 user/map/media 接口前确认当前账号为 ACTIVE。 */
export async function guardActivePageAccess(
  session: ActivePageSession,
  navigation: ActivePageNavigation,
): Promise<boolean> {
  return await resolveActivePageAccess(session, navigation, true) === 'active'
}

/**
 * 为受保护页面维护持续访问状态；业务根节点只在 active 时挂载。
 * 每次初始化和重试都会向后端刷新账号状态，不信任缓存的 ACTIVE 快照。
 */
export function useActivePageAccess(
  session: ActivePageSession,
  navigation: ActivePageNavigation,
): {
  accessState: Ref<PageAccessState>
  initialize: (loader: () => void | Promise<void>) => Promise<boolean>
  retry: () => Promise<boolean>
} {
  const accessState = ref<PageAccessState>('checking')
  let pageLoader: (() => void | Promise<void>) | null = null
  let lastRedirectUrl: string | null = null

  const scopedNavigation: ActivePageNavigation = {
    showToast: navigation.showToast,
    reLaunch: (options) => {
      accessState.value = 'denied'
      if (lastRedirectUrl === options.url) return
      lastRedirectUrl = options.url
      navigation.reLaunch(options)
    },
  }

  const stopWatchingFailure = watch(
    () => session.sessionFailureCode,
    (code) => {
      if (!code) return
      const view = code === 40301 ? 'disabled' : 'login'
      scopedNavigation.reLaunch({ url: getInvalidSessionUrl(view) })
    },
    { flush: 'sync' },
  )
  if (getCurrentScope()) onScopeDispose(stopWatchingFailure)

  async function verifyAccess(): Promise<boolean> {
    accessState.value = 'checking'
    lastRedirectUrl = null
    const nextState = await resolveActivePageAccess(session, scopedNavigation, false)
    accessState.value = nextState
    return nextState === 'active'
  }

  async function initialize(loader: () => void | Promise<void>): Promise<boolean> {
    pageLoader = loader
    return runActivePageInitialization(verifyAccess, loader)
  }

  async function retry(): Promise<boolean> {
    if (!pageLoader) return false
    return runActivePageInitialization(verifyAccess, pageLoader)
  }

  return {
    accessState,
    initialize,
    retry,
  }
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
