/**
 * 蹭饭地图展示配置：枚举到展示文案/样式的映射
 * 对应需求文档 §5.3.2
 */
import type { AvailabilityStatus, FoodTag } from '@/types'

export const AVAILABILITY_STATUS_CONFIG: Record<
  AvailabilityStatus,
  { label: string; shortLabel: string; stampClass: string; dotColor: string }
> = {
  OPEN_TO_MEET: {
    label: '欢迎约饭',
    shortLabel: '愿意约饭',
    stampClass: 'stamp-open',
    dotColor: 'var(--ym-film)',
  },
  LIMITED_AVAILABILITY: {
    label: '建议提前联系',
    shortLabel: '需预约',
    stampClass: 'stamp-limited',
    dotColor: 'var(--ym-campus-blue)',
  },
  PASSING_BY: {
    label: '路过可问',
    shortLabel: '路过',
    stampClass: 'stamp-passing',
    dotColor: 'var(--ym-text-sub)',
  },
}

export const FOOD_TAG_CONFIG: Record<FoodTag, { label: string }> = {
  COFFEE: { label: '咖啡' },
  MILK_TEA: { label: '奶茶' },
  HOT_POT: { label: '火锅' },
  BBQ: { label: '烧烤' },
  CANTEEN_MEMORY: { label: '食堂记忆' },
  CITY_WALK: { label: 'city walk' },
  WEEKEND_MEAL: { label: '周末饭局' },
  OTHER: { label: '其他' },
}

/** 获取城市首字（用于列表卡片图标） */
export function getCityInitial(cityName: string): string {
  return cityName.charAt(0) || '·'
}

/** 获取城市颜色（根据 hash 分配） */
const CITY_COLORS = [
  'var(--ym-film)',
  'var(--ym-campus-blue)',
  'var(--ym-campus-green)',
  'var(--ym-primary)',
]

export function getCityColor(cityName: string): string {
  let hash = 0
  for (let i = 0; i < cityName.length; i++) {
    hash = cityName.charCodeAt(i) + ((hash << 5) - hash)
  }
  return CITY_COLORS[Math.abs(hash) % CITY_COLORS.length]
}
