import {
  getInvalidSessionUrl,
  getInvalidSessionView,
} from '@/modules/auth/session-failure'
import type { AccountStatus, MyProfile } from '@/types'

interface TopnavProfileOptions {
  isLoggedIn: boolean
  isActive: boolean
  logout: () => void
  loadProfile: () => Promise<MyProfile>
  setProfile: (profile: MyProfile) => void
  reLaunch: (options: { url: string }) => void
}

export type TopnavProfileLoadResult = 'loaded' | 'skipped' | 'invalidated' | 'retryable'

/** 返回不暴露后端枚举值的账号状态文案。 */
export function getTopnavStatusLabel(status?: AccountStatus): string {
  switch (status) {
    case 'ACTIVE':
      return '已验证'
    case 'PENDING':
      return '待审核'
    case 'REJECTED':
      return '审核未通过'
    case 'DISABLED':
    case 'DELETED':
      return '账号不可用'
    default:
      return ''
  }
}

/** 加载顶部导航资料，并在受保护接口确认会话失效时立即退出。 */
export async function loadTopnavProfile(
  options: TopnavProfileOptions,
): Promise<TopnavProfileLoadResult> {
  if (!options.isLoggedIn || !options.isActive) return 'skipped'

  try {
    const profile = await options.loadProfile()
    options.setProfile(profile)
    return 'loaded'
  } catch (error) {
    const invalidView = getInvalidSessionView(error)
    if (invalidView) {
      options.logout()
      options.reLaunch({ url: getInvalidSessionUrl(invalidView) })
      return 'invalidated'
    }
    return 'retryable'
  }
}
