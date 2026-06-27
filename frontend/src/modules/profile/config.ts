/** 个人资料展示配置 */
import type { CurrentStatus } from '@/types'

export const CURRENT_STATUS_OPTIONS: { value: CurrentStatus; label: string }[] = [
  { value: 'WORKING', label: '工作中' },
  { value: 'POSTGRADUATE', label: '读研' },
  { value: 'POSTGRADUATE_PREP', label: '考研准备' },
  { value: 'OVERSEAS', label: '海外' },
  { value: 'FREELANCE', label: '自由职业' },
  { value: 'JOB_SEEKING', label: '求职中' },
  { value: 'OTHER', label: '其他' },
]

export function getStatusLabelByValue(value?: CurrentStatus): string {
  if (!value) return ''
  const item = CURRENT_STATUS_OPTIONS.find((o) => o.value === value)
  return item?.label || value
}
