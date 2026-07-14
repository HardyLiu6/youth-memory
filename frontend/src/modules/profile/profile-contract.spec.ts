import { describe, expect, it } from 'vitest'
import {
  CONTACT_KIND_TYPES,
  CONTACT_TYPE_KINDS,
  ContactDraftValidationError,
  createSavedContactDraft,
  toContactInputs,
  type ContactDraftInput,
} from './profile-contract'
import type { ContactType, UserContact } from '@/types'

const allContactTypes = [
  'WECHAT',
  'QQ',
  'PHONE',
  'EMAIL',
  'WEIBO',
  'XIAOHONGSHU',
  'DOUYIN',
  'OTHER',
] as const satisfies readonly ContactType[]

describe('profile contact contract', () => {
  it('maps all eight backend contact types in both directions', () => {
    expect(CONTACT_TYPE_KINDS).toEqual({
      WECHAT: 'wechat',
      QQ: 'qq',
      PHONE: 'phone',
      EMAIL: 'email',
      WEIBO: 'weibo',
      XIAOHONGSHU: 'redbook',
      DOUYIN: 'douyin',
      OTHER: 'other',
    })
    expect(allContactTypes.map((type) => CONTACT_KIND_TYPES[CONTACT_TYPE_KINDS[type]])).toEqual(allContactTypes)
  })

  it('keeps server masked values read-only and leaves plaintext drafts empty', () => {
    const saved = {
      type: 'WECHAT',
      maskedValue: 'lin_****_2026',
      visibleToActiveUsers: true,
    } satisfies UserContact

    expect(createSavedContactDraft(saved)).toEqual({
      type: 'wechat',
      value: '',
      maskedValue: 'lin_****_2026',
      visible: true,
      saved: true,
    })
  })

  it('builds an exact full-replacement body for all eight types and trims plaintext', () => {
    const drafts = allContactTypes.map((type, index) => ({
      type: CONTACT_TYPE_KINDS[type],
      value: `  value-${index + 1}  `,
      maskedValue: `masked-${index + 1}`,
      visible: index % 2 === 0,
      saved: index < 2,
    })) satisfies ContactDraftInput[]

    expect(toContactInputs(drafts)).toEqual(allContactTypes.map((type, index) => ({
      type,
      value: `value-${index + 1}`,
      visibleToActiveUsers: index % 2 === 0,
    })))
  })

  it.each([
    {
      name: 'blank plaintext',
      drafts: [{ type: 'wechat', value: '   ', maskedValue: 'wx****', visible: true, saved: true }],
      message: '请重新填写所有要保留的联系方式',
    },
    {
      name: 'plaintext longer than 200 characters',
      drafts: [{ type: 'qq', value: '1'.repeat(201), maskedValue: '', visible: false, saved: false }],
      message: '每条联系方式不能超过 200 个字符',
    },
    {
      name: 'duplicate types',
      drafts: [
        { type: 'phone', value: '13800000000', maskedValue: '', visible: true, saved: false },
        { type: 'phone', value: '13900000000', maskedValue: '', visible: false, saved: false },
      ],
      message: '同一种联系方式只能添加一条',
    },
    {
      name: 'more than eight contacts',
      drafts: Array.from({ length: 9 }, (_, index) => ({
        type: 'other' as const,
        value: `other-${index}`,
        maskedValue: '',
        visible: false,
        saved: false,
      })),
      message: '联系方式最多添加 8 条',
    },
  ])('rejects $name before a request can be built', ({ drafts, message }) => {
    expect(() => toContactInputs(drafts as ContactDraftInput[])).toThrowError(
      new ContactDraftValidationError(message),
    )
  })

  it('never falls back to maskedValue when a saved contact has no plaintext', () => {
    const draft = createSavedContactDraft({
      type: 'EMAIL',
      maskedValue: 'li****@example.com',
      visibleToActiveUsers: true,
    })

    expect(() => toContactInputs([draft])).toThrow('请重新填写所有要保留的联系方式')
  })
})
