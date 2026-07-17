// @vitest-environment node

import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

describe('food map city filter DOM contract', () => {
  it('keeps stable selectors on the matching status and tag sections only', () => {
    const source = readFileSync(join(import.meta.dirname, 'city.vue'), 'utf8')
    const cardOpeningFor = (label: string) => {
      const labelIndex = source.indexOf(`<text class="sg">${label}</text>`)
      const openingIndex = source.lastIndexOf('<view class="card sf"', labelIndex)
      return source.slice(openingIndex, source.indexOf('>', openingIndex) + 1)
    }
    const statusStart = source.indexOf('data-filter-section="status"')
    const tagStart = source.indexOf('data-filter-section="tag"')
    const statusSection = source.slice(statusStart, tagStart)
    const tagSection = source.slice(tagStart, source.indexOf('<!-- 成员网格 -->'))

    expect(cardOpeningFor('关键词')).toBe('<view class="card sf">')
    expect(cardOpeningFor('状态')).toBe('<view class="card sf" data-filter-section="status">')
    expect(cardOpeningFor('标签')).toBe('<view class="card sf" data-filter-section="tag">')
    expect(statusSection).toContain(':data-filter-value="s.value || \'ALL\'"')
    expect(statusSection).not.toContain(':data-filter-value="t.value')
    expect(tagSection).toContain(':data-filter-value="t.value || \'ALL\'"')
    expect(tagSection).not.toContain(':data-filter-value="s.value')
  })
})
