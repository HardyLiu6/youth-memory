import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const pageSource = readFileSync(resolve(__dirname, 'public.vue'), 'utf8')
const pagesJson = readFileSync(resolve(__dirname, '../../pages.json'), 'utf8')

describe('public profile page implementation', () => {
  it('registers a public profile route for classmate cards', () => {
    expect(pagesJson).toContain('"path": "pages/profile/public"')
    expect(pagesJson).toContain('"navigationBarTitleText": "个人主页"')
  })

  it('follows the personal homepage design structure', () => {
    expect(pageSource).toContain('class="profile-stage"')
    expect(pageSource).toContain('class="public-hero card"')
    expect(pageSource).toContain('class="public-tabs"')
    expect(pageSource).toContain('data-pane="info"')
    expect(pageSource).toContain('data-pane="foodmap"')
    expect(pageSource).toContain('data-pane="contact"')
    expect(pageSource).toContain('ARCHIVE No.')
  })

  it('loads the clicked classmate detail and supports audited contact reveal', () => {
    expect(pageSource).toContain('userApi.getDetail')
    expect(pageSource).toContain('userApi.revealContact')
    expect(pageSource).toContain('revealContact')
    expect(pageSource).toContain('60')
    expect(pageSource).toContain('查看明文')
  })

  it('falls back to the class directory when opened directly and returning', () => {
    expect(pageSource).toContain("import { navigateBackOrFallback } from '@/utils/navigation'")
    expect(pageSource).toContain("navigateBackOrFallback('/pages/classmates/index')")
  })
})
