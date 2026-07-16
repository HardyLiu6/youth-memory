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
})
