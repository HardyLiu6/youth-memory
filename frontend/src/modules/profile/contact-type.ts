import type { ContactType } from '@/types'

/** 后端联系方式类型对应的用户可见名称。 */
export const CONTACT_TYPE_LABELS: Record<ContactType, string> = {
  WECHAT: '微信',
  QQ: 'QQ',
  PHONE: '手机',
  EMAIL: '邮箱',
  WEIBO: '微博',
  XIAOHONGSHU: '小红书',
  DOUYIN: '抖音',
  OTHER: '其他',
}

export function getContactTypeLabel(type: ContactType): string {
  return CONTACT_TYPE_LABELS[type]
}
