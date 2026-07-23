import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const rootDir = resolve(__dirname, '..', '..')

function readProjectFile(path: string) {
  return readFileSync(resolve(rootDir, path), 'utf8')
}

describe('frontend dependency and Sass hygiene', () => {
  it('pins the audited Vite, Vitest and Vue type-checking toolchain', () => {
    const pkg = JSON.parse(readProjectFile('package.json')) as {
      devDependencies: Record<string, string>
    }

    expect(pkg.devDependencies.vite).toBe('6.4.3')
    expect(pkg.devDependencies.vitest).toBe('3.2.6')
    expect(pkg.devDependencies['@vitest/coverage-v8']).toBe('3.2.6')
    expect(pkg.devDependencies['@vue/tsconfig']).toBe('0.7.0')
    expect(pkg.devDependencies['vue-tsc']).toBe('2.2.12')
    expect(pkg.devDependencies.typescript).toBe('5.8.3')

    const tsconfig = readProjectFile('tsconfig.json')
    expect(tsconfig).not.toContain('"ignoreDeprecations"')
  })

  it('keeps security overrides narrowly scoped and auditable', () => {
    const workspace = readProjectFile('pnpm-workspace.yaml')

    for (const override of [
      'vite: 6.4.3',
      'postcss: 8.5.12',
      "'@dcloudio/vite-plugin-uni>@vitejs/plugin-legacy': 6.1.1",
      "'@dcloudio/vite-plugin-uni>@vitejs/plugin-vue-jsx': 4.2.0",
      'ws: 8.21.0',
      'adm-zip: 0.6.0',
      "'@babel/core': 7.29.7",
      'express: 4.22.2',
      'path-to-regexp: 0.1.13',
      'qs: 6.15.2',
      'immutable: 5.1.8',
      "'minimatch@9.0.9>brace-expansion': 2.1.2",
      "'minimatch@10.2.5>brace-expansion': 5.0.7",
    ]) {
      expect(workspace).toContain(`  ${override}`)
    }
  })

  it('uses Sass module syntax for project-authored global styles', () => {
    const files = [
      'src/App.vue',
      'src/uni.scss',
      'src/styles/theme.scss',
      'src/styles/global.scss',
    ]

    for (const file of files) {
      const source = readProjectFile(file)

      expect(source, `${file} should not use deprecated Sass @import`).not.toContain('@import')
    }
  })

  it('silences known third-party Sass deprecation noise in Vite', () => {
    const source = readProjectFile('vite.config.ts')

    expect(source).toContain('quietDeps: true')
    expect(source).toContain('silenceDeprecations')
    expect(source).toContain('legacy-js-api')
    expect(source).toContain('global-builtin')
  })

  it('clears H5 desktop tabbar viewport reserve when the bottom tabbar is hidden', () => {
    const source = readProjectFile('src/App.vue')

    expect(source).toContain('syncTabBarViewport')
    expect(source).toContain("--tab-bar-height', isDesktop ? '0px'")
    expect(source).toContain("--window-bottom',")
    expect(source).toContain('--tab-bar-height: 0px !important')
    expect(source).toContain('--window-bottom: 0px !important')
  })
})
