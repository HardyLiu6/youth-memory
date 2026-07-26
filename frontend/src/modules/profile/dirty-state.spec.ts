import { describe, expect, it } from 'vitest'
import { countDirtyFields, hasDirtyFieldsForPrefixes, toDirtySnapshot } from './dirty-state'

describe('profile dirty state', () => {
  it('counts final field differences instead of interaction times', () => {
    const baseline = toDirtySnapshot({
      nickname: '林同学',
      currentStatus: 'WORKING',
      tags: ['COFFEE'],
    })

    const changed = toDirtySnapshot({
      nickname: '林小满',
      currentStatus: 'WORKING',
      tags: ['COFFEE'],
    })
    const reverted = toDirtySnapshot({
      nickname: '林同学',
      currentStatus: 'WORKING',
      tags: ['COFFEE'],
    })

    expect(countDirtyFields(changed, baseline)).toBe(1)
    expect(countDirtyFields(reverted, baseline)).toBe(0)
  })

  it('normalizes object key order but preserves meaningful array order', () => {
    const baseline = toDirtySnapshot({
      contact: { type: 'wechat', value: 'lin_2026', visible: true },
      tags: ['COFFEE', 'HOT_POT'],
    })
    const same = toDirtySnapshot({
      tags: ['COFFEE', 'HOT_POT'],
      contact: { visible: true, value: 'lin_2026', type: 'wechat' },
    })
    const reorderedTags = toDirtySnapshot({
      contact: { visible: true, value: 'lin_2026', type: 'wechat' },
      tags: ['HOT_POT', 'COFFEE'],
    })

    expect(countDirtyFields(same, baseline)).toBe(0)
    expect(countDirtyFields(reorderedTags, baseline)).toBe(1)
  })

  it('attributes dirty fields only to the matching profile module', () => {
    const baseline = toDirtySnapshot({
      'form.nickname': '林同学',
      'card.background': 'grain',
      'food.visible': false,
    })
    const foodChanged = toDirtySnapshot({
      'form.nickname': '林同学',
      'card.background': 'grain',
      'food.visible': true,
    })

    expect(hasDirtyFieldsForPrefixes(foodChanged, baseline, ['food.'])).toBe(true)
    expect(hasDirtyFieldsForPrefixes(foodChanged, baseline, ['form.'])).toBe(false)
    expect(hasDirtyFieldsForPrefixes(foodChanged, baseline, ['card.'])).toBe(false)
  })
})
