import type { ContactKind } from './profile-contract'

const HIDDEN = '****'
const SAFE_FALLBACKS = [HIDDEN, '已隐藏'] as const

/** 公开预览只可消费的联系人来源字段。 */
export interface PublicPreviewContactSource {
  readonly id: string
  readonly type: ContactKind
  readonly label: string
  readonly visible: boolean
  readonly value: string
  readonly maskedValue: string
  readonly saved: boolean
}

/** 公开预览联系人：刻意不包含可编辑的明文字段。 */
export interface PublicPreviewContact {
  readonly id: string
  readonly label: string
  readonly maskedValue: string
}

/** 公开预览基本资料中的只读键值行。 */
export interface PublicPreviewInfoRow {
  readonly key: string
  readonly value: string
}

/** 仅在专业非空白时生成公开预览行。 */
export function toPublicPreviewMajorRows(major: string): readonly PublicPreviewInfoRow[] {
  const value = major.trim()
  return value ? [{ key: '专业', value }] : []
}

function maskGeneric(value: string): string {
  if (value.length <= 4) return HIDDEN
  return `${value.substring(0, 2)}${HIDDEN}${value.substring(value.length - 2)}`
}

function maskPlaintext(contact: PublicPreviewContactSource): string {
  const value = contact.value
  const clean = value.replace(/\s/gu, '')

  if (!clean) return '未填写'
  if (clean.length <= 4) return HIDDEN

  switch (contact.type) {
    case 'wechat':
      return clean.length <= 7
        ? maskGeneric(clean)
        : `${clean.substring(0, 3)}${HIDDEN}${clean.substring(clean.length - 4)}`
    case 'email': {
      const separator = clean.indexOf('@')
      if (separator < 3 || separator !== clean.lastIndexOf('@') || separator === clean.length - 1) {
        return maskGeneric(clean)
      }
      return `${clean.substring(0, 2)}${HIDDEN}${clean.substring(separator)}`
    }
    case 'phone':
      return /^\d{7,}$/.test(clean) && clean.length > 7
        ? `${clean.substring(0, 3)}${HIDDEN}${clean.substring(clean.length - 4)}`
        : maskGeneric(clean)
    default:
      return maskGeneric(clean)
  }
}

function isServerMask(type: ContactKind, maskedValue: string): boolean {
  if (maskedValue === HIDDEN) return true
  if (/^[^*]{2}\*{4}[^*]{2}$/.test(maskedValue)) return true

  switch (type) {
    case 'phone':
      return /^\d{3}\*{4}\d{4}$/.test(maskedValue)
    case 'wechat':
      return /^[^*]{3}\*{4}[^*]{4}$/.test(maskedValue)
    case 'email':
      return /^[^*@]{2}\*{4}@[^@*\s]+$/.test(maskedValue)
    default:
      return false
  }
}

function maskSavedValue(contact: PublicPreviewContactSource): string {
  return isServerMask(contact.type, contact.maskedValue) ? contact.maskedValue : HIDDEN
}

function safeFallback(clean: string): string {
  return SAFE_FALLBACKS.find((candidate) => !clean || !candidate.includes(clean)) ?? '已隐藏'
}

function withoutRawDisclosure(maskedValue: string, value: string): string {
  const clean = value.replace(/\s/gu, '')
  return clean && maskedValue.includes(clean) ? safeFallback(clean) : maskedValue
}

function maskValue(contact: PublicPreviewContactSource): string {
  const masked = contact.saved && !contact.value
    ? maskSavedValue(contact)
    : maskPlaintext(contact)
  return withoutRawDisclosure(masked, contact.value)
}

/**
 * 从编辑态联系人生成只含脱敏信息的公开预览投影。
 *
 * 不返回或复用 `value` 字段，以免可编辑明文进入预览对象、模板或序列化结果。
 */
export function toPublicPreviewContacts(
  contacts: readonly PublicPreviewContactSource[],
): readonly PublicPreviewContact[] {
  return contacts
    .filter((contact) => contact.visible)
    .map((contact) => ({
      id: contact.id,
      label: contact.label,
      maskedValue: maskValue(contact),
    }))
}
