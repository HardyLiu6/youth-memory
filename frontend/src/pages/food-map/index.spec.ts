import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const pageSource = readFileSync(resolve(__dirname, 'index.vue'), 'utf8')

describe('food map page layout', () => {
  it('combines search and global filters into one control bar', () => {
    expect(pageSource).toContain('class="map-control-bar"')
    expect(pageSource).toContain('class="control-search"')
    expect(pageSource).toContain('class="filter-cluster status-cluster"')
    expect(pageSource).toContain('class="filter-cluster tag-cluster"')
  })

  it('keeps the member drawer focused on the selected region list', () => {
    expect(pageSource).not.toContain('drawer-filters')
    expect(pageSource).not.toContain('建议提前联系</text></view>')
  })
})
