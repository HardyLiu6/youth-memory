import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const pageSource = readFileSync(resolve(__dirname, 'index.vue'), 'utf8')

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
})
