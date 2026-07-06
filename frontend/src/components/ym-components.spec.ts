import { describe, expect, it } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const rootDir = resolve(__dirname, '..', '..')

const componentCases = [
  {
    name: 'ym-page',
    props: ['safeBottom', 'contentClass'],
  },
  {
    name: 'ym-section-title',
    props: ['title', 'subtitle', 'actionText'],
  },
  {
    name: 'ym-memory-card',
    props: ['title', 'description', 'imageUrl', 'meta'],
  },
  {
    name: 'ym-photo-grid',
    props: ['photos'],
  },
  {
    name: 'ym-upload-panel',
    props: ['title', 'description', 'disabled'],
  },
  {
    name: 'ym-empty',
    props: ['title', 'description'],
  },
  {
    name: 'ym-notice',
    props: ['visible', 'title', 'message', 'tone'],
  },
  {
    name: 'ym-scroll-panel',
    props: ['padded'],
  },
  {
    name: 'ym-address-cascade',
    props: ['modelValue'],
  },
]

describe('ym business components', () => {
  it.each(componentCases)('$name follows the Vue 3 + SCSS component contract', ({ name, props }) => {
    const file = resolve(rootDir, 'src', 'components', name, `${name}.vue`)

    expect(existsSync(file), `${name} component file should exist`).toBe(true)

    const source = readFileSync(file, 'utf8')

    expect(source).toContain('<script setup lang="ts">')
    expect(source).toContain('<style lang="scss" scoped>')
    expect(source).toContain('defineProps')

    for (const prop of props) {
      expect(source).toContain(prop)
    }
  })

  it('keeps the top navigation search scoped to product functions', () => {
    const source = readFileSync(resolve(rootDir, 'src', 'components', 'ym-topnav', 'ym-topnav.vue'), 'utf8')

    expect(source).toContain('placeholder="搜索功能、页面..."')
    expect(source).toContain("go('/pages/settings/index?section=overview')")
    expect(source).toContain("path: '/pages/settings/index?section=overview'")
    expect(source).toContain("keywords: ['系统设置', '隐私设置', '设置中心', '账号安全', '通知设置']")
    expect(source).not.toContain('placeholder="搜索同学、城市..."')
  })

  it('keeps avatar dropdown labels concise and routes privacy through system settings', () => {
    const source = readFileSync(resolve(rootDir, 'src', 'components', 'ym-topnav', 'ym-topnav.vue'), 'utf8')

    expect(source).toContain('<text>蹭饭资料</text>')
    expect(source).toContain('<text>系统设置</text>')
    expect(source).toContain("go('/pages/settings/index?section=overview')")
    expect(source).not.toContain('<text>我的蹭饭资料</text>')
    expect(source).not.toContain('<text>隐私设置</text>')
  })

  it('slides notice messages in from the right edge', () => {
    const source = readFileSync(resolve(rootDir, 'src', 'components', 'ym-notice', 'ym-notice.vue'), 'utf8')

    expect(source).toContain('animation: noticeSlideIn')
    expect(source).toContain('translateX(calc(100% + 40px))')
    expect(source).not.toContain('animation: noticeIn')
  })
})
