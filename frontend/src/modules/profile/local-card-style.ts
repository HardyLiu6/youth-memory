export const CARD_BACKGROUND_VALUES = [
  'grain',
  'filmstrip',
  'contour',
  'blueprint',
  'campus',
  'warm',
] as const

export type CardBackground = typeof CARD_BACKGROUND_VALUES[number]

/** 仅接受当前页面真正能够渲染的本机纹样。 */
export function isCardBackgroundValue(value: unknown): value is CardBackground {
  return CARD_BACKGROUND_VALUES.some(option => option === value)
}

/** 旧版 custom 和损坏的本地值统一回退到默认纸张纹样。 */
export function resolveStoredCardBackground(value: unknown): CardBackground {
  return isCardBackgroundValue(value) ? value : 'grain'
}
