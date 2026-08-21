import { describe, expect, it } from 'vitest'
import {
  toPublicPreviewContacts,
  toPublicPreviewMajorRows,
  type PublicPreviewContact,
  type PublicPreviewContactSource,
} from './public-preview'

describe('toPublicPreviewMajorRows', () => {
  it('projects a non-blank major as the public basic-information row', () => {
    expect(toPublicPreviewMajorRows('  计算机科学与技术  ')).toEqual([
      { key: '专业', value: '计算机科学与技术' },
    ])
  })

  it.each(['', ' ', '\t\n'])('omits a blank major from the public preview', (major) => {
    expect(toPublicPreviewMajorRows(major)).toEqual([])
  })
})

describe('toPublicPreviewContacts', () => {
  it('keeps visible contacts in order and projects only labels with masked values', () => {
    expect(toPublicPreviewContacts([
      { id: 'wx', type: 'wechat', label: '微信', visible: true, value: 'mywechat88', maskedValue: '', saved: false },
      { id: 'phone', type: 'phone', label: '电话', visible: false, value: '13800138000', maskedValue: '', saved: false },
      { id: 'email', type: 'email', label: '邮箱', visible: true, value: '', maskedValue: 'li****@example.com', saved: true },
    ])).toEqual([
      { id: 'wx', label: '微信', maskedValue: 'myw****at88' },
      { id: 'email', label: '邮箱', maskedValue: 'li****@example.com' },
    ])
  })

  it('never returns an editable plaintext field or serializes its complete value', () => {
    const result = toPublicPreviewContacts([
      { id: 'phone', type: 'phone', label: '电话', visible: true, value: '13800138000', maskedValue: '', saved: false },
      { id: 'email', type: 'email', label: '邮箱', visible: true, value: 'alice@example.com', maskedValue: '', saved: false },
      { id: 'other', type: 'other', label: '其他', visible: true, value: 'short', maskedValue: '', saved: false },
    ])
    const serialized = JSON.stringify(result)

    expect(result).toEqual([
      { id: 'phone', label: '电话', maskedValue: '138****8000' },
      { id: 'email', label: '邮箱', maskedValue: 'al****@example.com' },
      { id: 'other', label: '其他', maskedValue: 'sh****rt' },
    ])
    expect(serialized).not.toContain('"value"')
    expect(serialized).not.toContain('13800138000')
    expect(serialized).not.toContain('alice@example.com')
    expect(serialized).not.toContain('short')
  })

  it('falls back when a generated mask would disclose the complete cleaned draft', () => {
    const source: readonly PublicPreviewContactSource[] = [
      { id: 'one-mask', type: 'other', label: '其他', visible: true, value: 'a****', maskedValue: '', saved: false },
      { id: 'long-mask', type: 'wechat', label: '微信', visible: true, value: 'abcd****efgh', maskedValue: '', saved: false },
      { id: 'email-mask', type: 'email', label: '邮箱', visible: true, value: 'ab****@example.com', maskedValue: '', saved: false },
      { id: 'saved-mask', type: 'other', label: '其他', visible: true, value: '', maskedValue: 'raw*secret', saved: true },
    ]

    const result = toPublicPreviewContacts(source)
    const serialized = JSON.stringify(result)

    expect(result.map((contact) => contact.maskedValue)).toEqual(['****', 'abc****efgh', '****', '****'])
    for (const contact of source) {
      if (contact.value) expect(serialized).not.toContain(contact.value.trim())
    }
    expect(serialized).not.toContain('raw*secret')
  })

  it('keeps a saved value only when it matches a server-generated mask shape', () => {
    const result = toPublicPreviewContacts([
      { id: 'wx', type: 'wechat', label: '微信', visible: true, value: '', maskedValue: 'wec****cret', saved: true },
      { id: 'email', type: 'email', label: '邮箱', visible: true, value: '', maskedValue: 'li****@example.com', saved: true },
      { id: 'other', type: 'other', label: '其他', visible: true, value: '', maskedValue: 'ab****cd', saved: true },
    ])

    expect(result.map((contact) => contact.maskedValue)).toEqual([
      'wec****cret',
      'li****@example.com',
      'ab****cd',
    ])
  })

  it('accepts the exact Java UTF-16 backend mask shapes and rejects malformed saved masks', () => {
    const result = toPublicPreviewContacts([
      { id: 'phone-invalid', type: 'phone', label: '电话', visible: true, value: '', maskedValue: 'abc****defg', saved: true },
      { id: 'wechat-generic', type: 'wechat', label: '微信', visible: true, value: '', maskedValue: 'ab****de', saved: true },
      { id: 'phone-generic', type: 'phone', label: '电话', visible: true, value: '', maskedValue: '+8****78', saved: true },
      { id: 'email-generic', type: 'email', label: '邮箱', visible: true, value: '', maskedValue: 'in****il', saved: true },
      { id: 'emoji-generic', type: 'other', label: '其他', visible: true, value: '', maskedValue: '😀****😀', saved: true },
      { id: 'extra-star', type: 'other', label: '其他', visible: true, value: '', maskedValue: 'ab****c*', saved: true },
      { id: 'empty-domain', type: 'email', label: '邮箱', visible: true, value: '', maskedValue: 'ab****@', saved: true },
    ])

    expect(result.map((contact) => contact.maskedValue)).toEqual([
      '****',
      'ab****de',
      '+8****78',
      'in****il',
      '😀****😀',
      '****',
      '****',
    ])
  })

  it.each([
    { raw: '****', expected: '已隐藏' },
    { raw: ' \t****\n ', expected: '已隐藏' },
    { raw: '已隐藏', expected: '****' },
    { raw: '*', expected: '已隐藏' },
  ])('never reflects a fallback that contains cleaned raw $raw', ({ raw, expected }) => {
    const result = toPublicPreviewContacts([{
      id: 'fallback',
      type: 'other',
      label: '其他',
      visible: true,
      value: raw,
      maskedValue: '',
      saved: false,
    }])
    const clean = raw.replace(/\s/gu, '')

    expect(result[0].maskedValue).toBe(expected)
    expect(result[0].maskedValue).not.toContain(clean)
    expect(JSON.stringify(result)).not.toContain(clean)
  })

  it('masks boundary drafts without errors or complete plaintext disclosure', () => {
    const source: readonly PublicPreviewContactSource[] = [
      { id: 'one', type: 'other', label: '单字符', visible: true, value: 'a', maskedValue: '', saved: false },
      { id: 'unicode', type: 'other', label: 'Unicode', visible: true, value: '你好世界朋友甲乙', maskedValue: '', saved: false },
      { id: 'multi-at', type: 'other', label: '多个 at', visible: true, value: 'a@b@c', maskedValue: '', saved: false },
      { id: 'space', type: 'other', label: '空白', visible: true, value: ' \t\n ', maskedValue: '', saved: false },
      { id: 'invalid-saved', type: 'other', label: '异常保存值', visible: true, value: '', maskedValue: 'raw-secret', saved: true },
    ]

    const result = toPublicPreviewContacts(source)
    const serialized = JSON.stringify(result)

    expect(result.map((contact) => contact.maskedValue)).toEqual([
      '****',
      '你好****甲乙',
      'a@****@c',
      '未填写',
      '****',
    ])
    for (const [index, contact] of source.entries()) {
      if (contact.value) expect(result[index].maskedValue).not.toContain(contact.value)
    }
    expect(serialized).not.toContain('raw-secret')
  })

  it('does not mutate the input array or contact drafts', () => {
    const source: readonly PublicPreviewContactSource[] = [{
      id: 'wx',
      type: 'wechat',
      label: '微信',
      visible: true,
      value: 'mywechat88',
      maskedValue: '',
      saved: false,
    }]
    const before = structuredClone(source)

    toPublicPreviewContacts(source)

    expect(source).toEqual(before)
  })
})

const readonlySource = [{
  id: 'readonly-source',
  type: 'other',
  label: '其他',
  visible: true,
  value: 'readonly-value',
  maskedValue: '',
  saved: false,
}] as const satisfies readonly PublicPreviewContactSource[]

const readonlyResult: readonly PublicPreviewContact[] = toPublicPreviewContacts(readonlySource)

void readonlyResult
