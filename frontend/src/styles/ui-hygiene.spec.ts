import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const rootDir = resolve(__dirname, '..', '..')

function readProjectFile(path: string) {
  return readFileSync(resolve(rootDir, path), 'utf8')
}

describe('frontend dependency and Sass hygiene', () => {
  it('keeps Vite pinned to the uni-app plugin peer version', () => {
    const pkg = JSON.parse(readProjectFile('package.json')) as {
      devDependencies: Record<string, string>
    }

    expect(pkg.devDependencies.vite).toBe('5.2.8')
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
})
