import { describe, expect, it } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { resolve } from 'node:path'

const pageSource = readFileSync(resolve(__dirname, 'index.vue'), 'utf8')

function productionSources(directory: string): string[] {
  return readdirSync(directory).flatMap((entry) => {
    const path = resolve(directory, entry)
    if (statSync(path).isDirectory()) return productionSources(path)
    return /\.(?:ts|vue)$/.test(entry) && !entry.endsWith('.spec.ts') ? [path] : []
  })
}

describe('food map page layout', () => {
  it('places status filters with the page title and keeps the control bar focused', () => {
    expect(pageSource).toContain('class="title-row"')
    expect(pageSource).toContain('class="title-status-filter ym-scroll-x"')
    expect(pageSource).toContain('class="map-control-bar"')
    expect(pageSource).toContain('class="control-search"')
    expect(pageSource).toContain('class="filter-cluster tag-cluster"')

    expect(pageSource.indexOf('class="title-status-filter"')).toBeLessThan(
      pageSource.indexOf('class="map-control-bar"'),
    )
  })

  it('keeps the member drawer focused on the selected region list', () => {
    expect(pageSource).not.toContain('drawer-filters')
    expect(pageSource).not.toContain('建议提前联系</text></view>')
  })

  it('uses a paged tag window instead of a scrollbar for many tags', () => {
    expect(pageSource).toContain('const TAG_PAGE_SIZE = 8')
    expect(pageSource).toContain('const TAG_PAGE_STEP = 7')
    expect(pageSource).toContain('visibleTagOptions')
    expect(pageSource).toContain('class="tag-window"')
    expect(pageSource).toContain('class="tag-page-btn tag-page-prev"')
    expect(pageSource).toContain('class="tag-page-btn tag-page-next"')
    expect(pageSource).toContain('pageTags(-1)')
    expect(pageSource).toContain('pageTags(1)')
    expect(pageSource).toContain('class="chip filter-chip tag-chip"')
    expect(pageSource).not.toContain('class="ym-scrollbar tag-scrollbar"')
    expect(pageSource).not.toContain('tagScrollbarThumbStyle')
    expect(pageSource).not.toContain('@scroll="handleTagScroll"')
  })

  it('uses shared scrollbar utilities for horizontal regions and the member drawer', () => {
    expect(pageSource).toContain('class="region-scroll ym-scroll-x"')
    expect(pageSource).toContain('class="region-scroll city-scroll ym-scroll-x"')
    expect(pageSource).toContain('class="drawer-list ym-scroll-y"')
    expect(pageSource).not.toContain('.status-options::-webkit-scrollbar')
  })

  it('uses shared reveal and avatar state without deriving plaintext from a mask', () => {
    expect(pageSource).toContain('createRevealState')
    expect(pageSource).toContain('createRevealKey')
    expect(pageSource).toContain('createAvatarResolver')
    expect(pageSource).toContain('mediaApi.getAccessUrl')
    expect(pageSource).toContain('revealState.cleanup()')
    expect(pageSource).toContain('avatarResolver.cleanup()')
    expect(pageSource).not.toContain("replace(/\\*/g, '')")
    expect(pageSource).not.toContain('mock 模式')
  })

  it('marks the map unavailable without replacing real aggregation data', () => {
    expect(pageSource).toContain('fm.setMapUnavailable()')
    expect(pageSource).not.toContain('mockCity')
  })

  it('contains no production data-demo switches or fallback fixtures', () => {
    const sourceRoot = resolve(__dirname, '../..')
    const forbidden = [
      'VITE_USE_' + 'MOCK',
      'mock' + 'City',
      'mock' + 'Members',
      'FALLBACK_' + 'USERS',
      '后端未' + '就绪',
      '已使用' + '演示数据',
    ]
    const hits = productionSources(sourceRoot).flatMap((path) => {
      const source = readFileSync(path, 'utf8')
      return forbidden.filter((token) => source.includes(token)).map((token) => `${path}:${token}`)
    })
    expect(hits).toEqual([])
  })
})
