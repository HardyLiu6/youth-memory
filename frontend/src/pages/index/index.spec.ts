import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const pageSource = readFileSync(resolve(__dirname, 'index.vue'), 'utf8')
const visualSpecSource = readFileSync(resolve(__dirname, '../../../tests/visual/home.visual.spec.ts'), 'utf8')
const gallerySource = pageSource.match(/const polaroids = \[([\s\S]*?)\n\]/u)?.[1] ?? ''

describe('public home page data boundary', () => {
  it('labels the static city distribution so it cannot be mistaken for live member data', () => {
    expect(pageSource).toContain('城市分布示意 · 非实时成员数据')
  })

  it('renders eight controlled local paths and assets inside the public gallery', () => {
    expect(pageSource).not.toMatch(/(?:\bsrc\s*=|\bimg\s*:)[^\n]*https?:\/\//)
    expect(pageSource).not.toContain('images.unsplash.com')
    const imagePaths = [...gallerySource.matchAll(/img:\s*'([^']+)'/gu)].map(match => match[1])

    expect(imagePaths).toHaveLength(8)
    expect(new Set(imagePaths).size).toBe(8)
    expect(imagePaths.every(path => path.startsWith('/static/images/'))).toBe(true)
    expect(imagePaths.filter(path => path === '/static/images/hero-bg.jpg')).toHaveLength(1)
    expect(imagePaths.filter(path => path.startsWith('/static/images/home-gallery/'))).toHaveLength(7)
  })

  it('gives every gallery image a factual caption and accessible description', () => {
    const captions = [...gallerySource.matchAll(/cap:\s*'([^']+)'/gu)].map(match => match[1])
    const altTexts = [...gallerySource.matchAll(/alt:\s*'([^']+)'/gu)].map(match => match[1])

    expect(captions).toEqual([
      '同窗时光',
      '毕业抛帽',
      '图书馆',
      '小组共创',
      '青春居所',
      '校园日常',
      '校园一角',
      '毕业合影',
    ])
    expect(altTexts).toHaveLength(8)
    expect(gallerySource).not.toMatch(/笑脸|夜谈|看向镜头/u)
    expect(pageSource).toContain(':aria-label="p.alt"')
  })
})

describe('public home page keyboard accessibility', () => {
  it('reuses the stable home image guard before exercising keyboard controls', () => {
    const keyboardScenario = visualSpecSource.match(/test\('公开首页自定义控件支持键盘导航与操作',[\s\S]*?\n\}\)/u)?.[0] ?? ''

    expect(keyboardScenario).toContain('const home = await openStableHome(page)')
    expect(keyboardScenario).not.toContain('collectImageRequests(page)')
    expect(keyboardScenario).not.toContain('page.goto(homePath)')
    expect(keyboardScenario).toContain('home.assertNoExternalImageRequests()')
  })

  it('gives every tappable home control an accurate role, keyboard focus and activation', () => {
    const interactiveTags = pageSource.match(/<view\b[^>]*(?:@tap|v-on:tap)[^>]*>/gu) ?? []

    expect(interactiveTags.length).toBeGreaterThan(0)
    interactiveTags.forEach((tag) => {
      expect(tag).toMatch(/\brole="(?:link|button)"/u)
      expect(tag).toContain('tabindex="0"')
      expect(tag).toContain('@keydown.enter.prevent=')
      expect(tag).toContain('@keydown.space.prevent=')
    })
  })

  it('exposes the active section and selected map pin to assistive technology', () => {
    expect(pageSource).toContain(':aria-current="activeAnchor === link.anchor ? \'location\' : undefined"')
    expect(pageSource).toContain(':aria-pressed="selectedPin === i"')
    expect(pageSource).toContain(':aria-label="`选择城市示意点：${pin.label}`"')
  })

  it('provides a visible focus treatment for all custom controls', () => {
    expect(pageSource).toContain(':focus-visible')
    expect(pageSource).toContain('outline: 3px solid var(--focus-ring)')
  })
})
