import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const pageSource = readFileSync(resolve(__dirname, 'index.vue'), 'utf8')

describe('dashboard settings navigation', () => {
  it('routes privacy entry points to the system settings visibility section', () => {
    expect(pageSource).toContain("import { navigateToProfile, navigateToSettings } from '@/utils/navigation'")
    expect(pageSource).toContain("goSettings('visibility')")
    expect(pageSource).toContain('navigateToSettings(section)')
    expect(pageSource).not.toContain("goProfile('privacy')")
  })
})
