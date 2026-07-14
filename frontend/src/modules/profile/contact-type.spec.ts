import { describe, expect, it } from 'vitest'
import {
  CONTACT_TYPE_LABELS,
  getContactTypeLabel,
} from './contact-type'
import type { ContactType } from '@/types'

const ALL_CONTACT_TYPES = [
  'WECHAT',
  'QQ',
  'PHONE',
  'EMAIL',
  'WEIBO',
  'XIAOHONGSHU',
  'DOUYIN',
  'OTHER',
] as const satisfies readonly ContactType[]

describe('contact type mapping', () => {
  it('provides an exhaustive product label for every backend contact type', () => {
    expect(CONTACT_TYPE_LABELS).toEqual({
      WECHAT: '微信',
      QQ: 'QQ',
      PHONE: '手机',
      EMAIL: '邮箱',
      WEIBO: '微博',
      XIAOHONGSHU: '小红书',
      DOUYIN: '抖音',
      OTHER: '其他',
    })
    expect(ALL_CONTACT_TYPES.map(getContactTypeLabel)).toEqual([
      '微信', 'QQ', '手机', '邮箱', '微博', '小红书', '抖音', '其他',
    ])
  })
})
