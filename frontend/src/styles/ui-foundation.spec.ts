import { describe, expect, it } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const rootDir = resolve(__dirname, '..', '..')

describe('frontend UI foundation', () => {
  it('configures UnoCSS with uni-app preset and youth-memory shortcuts', () => {
    const configFile = resolve(rootDir, 'uno.config.ts')

    expect(existsSync(configFile)).toBe(true)

    const source = readFileSync(configFile, 'utf8')

    expect(source).toContain('@uni-helper/unocss-preset-uni')
    expect(source).toContain('ym-page')
    expect(source).toContain('ym-card')
    expect(source).toContain('ym-title')
    expect(source).toContain('ym-safe-bottom')
  })

  it('keeps SCSS theme files focused on project tokens and global visuals', () => {
    const styleFiles = ['variables.scss', 'theme.scss', 'global.scss', 'animations.scss']

    for (const fileName of styleFiles) {
      expect(existsSync(resolve(rootDir, 'src', 'styles', fileName))).toBe(true)
    }

    const variables = readFileSync(resolve(rootDir, 'src', 'styles', 'variables.scss'), 'utf8')
    const theme = readFileSync(resolve(rootDir, 'src', 'styles', 'theme.scss'), 'utf8')

    expect(variables).toContain('$ym-primary')
    expect(variables).toContain('$ym-shadow-card')
    expect(theme).toContain('--ym-primary')
    expect(theme).toContain('--wot-color-theme')
  })

  it('paints H5 root containers so hidden tabbar space cannot expose a white bottom band', () => {
    const global = readFileSync(resolve(rootDir, 'src', 'styles', 'global.scss'), 'utf8')

    expect(global).toContain('html,')
    expect(global).toContain('body,')
    expect(global).toContain('uni-page-body')
    expect(global).toContain('min-height: 100vh')
    expect(global).toContain('linear-gradient(160deg, var(--ym-bg) 0%, var(--ym-bg-soft) 100%)')
  })

  it('provides shared polished scrollbar utilities for H5 and uni scroll-view surfaces', () => {
    const theme = readFileSync(resolve(rootDir, 'src', 'styles', 'theme.scss'), 'utf8')
    const global = readFileSync(resolve(rootDir, 'src', 'styles', 'global.scss'), 'utf8')

    expect(theme).toContain('--ym-scrollbar-track')
    expect(theme).toContain('--ym-scrollbar-thumb')
    expect(theme).toContain('--ym-scrollbar-thumb-hover')
    expect(global).toContain('.ym-scroll-y')
    expect(global).toContain('.ym-scroll-x')
    expect(global).toContain('.ym-scrollbar-none')
    expect(global).toContain('::-webkit-scrollbar')
    expect(global).toContain('.ym-scroll-y :deep(.uni-scroll-view)')
    expect(global).toContain('scrollbar-color: var(--ym-scrollbar-thumb) var(--ym-scrollbar-track)')
  })
})
