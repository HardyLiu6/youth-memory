export const CARD_BACKGROUND_VALUES = [
  'grain',
  'filmstrip',
  'contour',
  'blueprint',
  'campus',
  'warm',
] as const

export type CardBackground = typeof CARD_BACKGROUND_VALUES[number]

export type CardAccent = 'default' | 'film' | 'blue' | 'green'
export type AvatarShape = 'circle' | 'squircle'
export type CardSwitchKey = 'avatar' | 'badge' | 'bio' | 'city' | 'year' | 'className' | 'status'

export interface LocalCardStyle {
  accent: CardAccent
  avatarShape: AvatarShape
  background: CardBackground
  show: Record<CardSwitchKey, boolean>
}

interface LocalCardStyleStoragePort {
  get: () => unknown
  set: (value: string) => void
}

/** 仅接受当前页面真正能够渲染的本机纹样。 */
export function isCardBackgroundValue(value: unknown): value is CardBackground {
  return CARD_BACKGROUND_VALUES.some(option => option === value)
}

/** 旧版 custom 和损坏的本地值统一回退到默认纸张纹样。 */
export function resolveStoredCardBackground(value: unknown): CardBackground {
  return isCardBackgroundValue(value) ? value : 'grain'
}

function isCardAccent(value: unknown): value is CardAccent {
  return value === 'default' || value === 'film' || value === 'blue' || value === 'green'
}

function isAvatarShape(value: unknown): value is AvatarShape {
  return value === 'circle' || value === 'squircle'
}

const CARD_SWITCH_KEYS: CardSwitchKey[] = [
  'avatar', 'badge', 'bio', 'city', 'year', 'className', 'status',
]

/** 将读和写显式分离：恢复只读取，调用方明确保存时才写入。 */
export function createLocalCardStyleStorage(port: LocalCardStyleStoragePort) {
  return {
    restore(defaultStyle: LocalCardStyle): LocalCardStyle {
      let stored: unknown = null
      try {
        const raw = port.get()
        stored = typeof raw === 'string' && raw ? JSON.parse(raw) : null
      } catch {
        stored = null
      }
      if (!stored || typeof stored !== 'object') return {
        ...defaultStyle,
        show: { ...defaultStyle.show },
      }

      const style = stored as Record<string, unknown>
      const show = { ...defaultStyle.show }
      if (style.show && typeof style.show === 'object') {
        for (const key of CARD_SWITCH_KEYS) {
          const value = (style.show as Record<CardSwitchKey, unknown>)[key]
          if (typeof value === 'boolean') show[key] = value
        }
      }
      return {
        accent: isCardAccent(style.accent) ? style.accent : defaultStyle.accent,
        avatarShape: isAvatarShape(style.avatarShape) ? style.avatarShape : defaultStyle.avatarShape,
        background: resolveStoredCardBackground(style.background),
        show,
      }
    },
    persist(style: LocalCardStyle): boolean {
      try {
        port.set(JSON.stringify(style))
        return true
      } catch {
        // 本机偏好失败不得改变已完成的服务端保存结果，也不得暴露存储内容。
        return false
      }
    },
  }
}
