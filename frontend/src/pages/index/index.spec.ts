import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const pageSource = readFileSync(resolve(__dirname, 'index.vue'), 'utf8')

describe('public home page data boundary', () => {
  it('labels the static city distribution so it cannot be mistaken for live member data', () => {
    expect(pageSource).toContain('城市分布示意 · 非实时成员数据')
  })

  it('uses only the controlled local image for the public gallery', () => {
    expect(pageSource).not.toMatch(/(?:\bsrc\s*=|\bimg\s*:)[^\n]*https?:\/\//)
    expect(pageSource).not.toContain('images.unsplash.com')
    expect(pageSource).toContain("img: '/static/images/hero-bg.jpg'")
    expect(pageSource).toContain(':style="{ backgroundImage: `url(${p.img})`, backgroundPosition: p.position }"')
  })

  it('does not describe crops of the graduation group photo as unrelated places or events', () => {
    expect(pageSource).not.toMatch(/cap:\s*['"](?:军训日子|图书馆|社团活动|宿舍夜谈|食堂记忆|操场晚风|毕业典礼)['"]/u)
    expect(pageSource).not.toMatch(/date:\s*['"](?:Sep 2022|2023 · 秋|2024 · 春|无数个夜晚|四年味道|2025 · 夏)['"]/u)
  })
})

describe('public home page keyboard accessibility', () => {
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
