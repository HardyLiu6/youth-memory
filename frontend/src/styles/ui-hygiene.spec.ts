import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const rootDir = resolve(__dirname, '..', '..')

function readProjectFile(path: string) {
  return readFileSync(resolve(rootDir, path), 'utf8')
}

describe('frontend dependency and Sass hygiene', () => {
  it('keeps Vite on a security-patched 5.2.x compatible with the uni-app plugin', () => {
    const pkg = JSON.parse(readProjectFile('package.json')) as {
      devDependencies: Record<string, string>
    }

    // CVE-2024-45811 修复版本 5.2.14，与 @dcloudio/vite-plugin-uni 的 peerDep 5.2.8 同属 5.2.x 补丁序列
    expect(pkg.devDependencies.vite).toBe('5.2.14')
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
