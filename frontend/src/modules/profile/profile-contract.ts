import type { ContactType, UserContact, UserContactInput } from '@/types'

/** 个人中心使用的联系方式编辑类型。 */
export type ContactKind =
  | 'wechat'
  | 'qq'
  | 'phone'
  | 'email'
  | 'weibo'
  | 'redbook'
  | 'douyin'
  | 'other'

/** 页面内存中的联系方式草稿。maskedValue 只读，value 仅保存本次明文输入。 */
export interface ContactDraftInput {
  type: ContactKind
  value: string
  maskedValue: string
  visible: boolean
  saved: boolean
}

export const CONTACT_TYPE_KINDS: Record<ContactType, ContactKind> = {
  WECHAT: 'wechat',
  QQ: 'qq',
  PHONE: 'phone',
  EMAIL: 'email',
  WEIBO: 'weibo',
  XIAOHONGSHU: 'redbook',
  DOUYIN: 'douyin',
  OTHER: 'other',
}

export const CONTACT_KIND_TYPES: Record<ContactKind, ContactType> = {
  wechat: 'WECHAT',
  qq: 'QQ',
  phone: 'PHONE',
  email: 'EMAIL',
  weibo: 'WEIBO',
  redbook: 'XIAOHONGSHU',
  douyin: 'DOUYIN',
  other: 'OTHER',
}

/** 联系方式草稿不符合完整替换契约时抛出的安全错误。 */
export class ContactDraftValidationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ContactDraftValidationError'
  }
}

/** 把服务端脱敏联系方式转换为页面草稿，绝不把掩码复制到明文字段。 */
export function createSavedContactDraft(contact: UserContact): ContactDraftInput {
  return {
    type: CONTACT_TYPE_KINDS[contact.type],
    value: '',
    maskedValue: contact.maskedValue,
    visible: contact.visibleToActiveUsers,
    saved: true,
  }
}

/**
 * 校验并生成联系方式完整替换请求。
 *
 * 只读取本次输入的 value；saved contact 的 maskedValue 永远不会进入请求。
 */
export function toContactInputs(drafts: ContactDraftInput[]): UserContactInput[] {
  if (drafts.length > 8) {
    throw new ContactDraftValidationError('联系方式最多添加 8 条')
  }

  const seen = new Set<ContactType>()
  return drafts.map((draft) => {
    const type = CONTACT_KIND_TYPES[draft.type]
    if (seen.has(type)) {
      throw new ContactDraftValidationError('同一种联系方式只能添加一条')
    }
    seen.add(type)

    const value = draft.value.trim()
    if (!value) {
      throw new ContactDraftValidationError('请重新填写所有要保留的联系方式')
    }
    if (value.length > 200) {
      throw new ContactDraftValidationError('每条联系方式不能超过 200 个字符')
    }

    return {
      type,
      value,
      visibleToActiveUsers: draft.visible,
    }
  })
}
