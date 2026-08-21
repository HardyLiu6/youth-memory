import type { CardStyle, MyProfile } from '@/types'

/** 名片展示开关与服务端 CardStyle 字段一一对应，不属于设备本地偏好。 */
export type CardSwitchKey = 'avatar' | 'badge' | 'bio' | 'city' | 'year' | 'className' | 'status'

/** 与后端 CardStyleResponse.defaults() 完全一致的无记录默认值。 */
export const DEFAULT_CARD_STYLE: CardStyle = {
  background: 'GRAIN',
  backgroundAssetId: null,
  accent: 'DEFAULT',
  avatarShape: 'CIRCLE',
  showAvatar: true,
  showRealNameBadge: true,
  showBio: true,
  showCity: true,
  showGraduationYear: true,
  showClassName: true,
  showCurrentStatus: true,
}

type ProfileVisibility = Pick<MyProfile, 'directoryVisible' | 'showAvatar' | 'showRealName'>

/**
 * 将名片开关投影到资料隐私边界内。名片只能进一步隐藏，不能恢复资料层已关闭的身份字段。
 */
export function projectCardStyleForProfile(
  style: CardStyle,
  profile: ProfileVisibility,
): CardStyle {
  return {
    ...style,
    showAvatar: profile.directoryVisible && profile.showAvatar && style.showAvatar,
    showRealNameBadge: profile.directoryVisible && profile.showRealName && style.showRealNameBadge,
  }
}
