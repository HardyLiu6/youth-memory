/** 同学录展示配置 */
import type { CurrentStatus } from '@/types'

export const CURRENT_STATUS_CONFIG: Record<
  CurrentStatus,
  { label: string; color: string }
> = {
  WORKING: { label: '工作中', color: 'var(--ym-film)' },
  POSTGRADUATE: { label: '读研', color: 'var(--ym-campus-blue)' },
  POSTGRADUATE_PREP: { label: '考研准备', color: 'var(--ym-campus-blue)' },
  OVERSEAS: { label: '海外', color: 'var(--ym-campus-green)' },
  FREELANCE: { label: '自由职业', color: 'var(--ym-film)' },
  JOB_SEEKING: { label: '求职中', color: 'var(--ym-primary)' },
  OTHER: { label: '其他', color: 'var(--ym-text-sub)' },
}

export function getStatusLabel(status?: CurrentStatus): string {
  if (!status) return ''
  return CURRENT_STATUS_CONFIG[status]?.label || status
}

export function getStatusColor(status?: CurrentStatus): string {
  if (!status) return 'var(--ym-text-sub)'
  return CURRENT_STATUS_CONFIG[status]?.color || 'var(--ym-text-sub)'
}
