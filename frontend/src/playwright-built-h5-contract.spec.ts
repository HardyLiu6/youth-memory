// @vitest-environment node

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

describe('visual regression server contract', () => {
  it('serves the built H5 artifact instead of the development compiler', () => {
    const source = readFileSync(join(import.meta.dirname, '..', 'playwright.config.ts'), 'utf8')

    expect(source).toContain('pnpm build:h5')
    expect(source).toMatch(/vite preview|serve-built-h5/u)
    expect(source).not.toContain('pnpm dev:h5')
  })
})
