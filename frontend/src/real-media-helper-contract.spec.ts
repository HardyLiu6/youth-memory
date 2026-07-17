// @vitest-environment node

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const source = readFileSync(
  join(import.meta.dirname, '..', 'tests', 'e2e', 'real-media.spec.ts'),
  'utf8',
)

function body(name: string, nextName: string): string {
  const start = source.indexOf(`async function ${name}`)
  const end = source.indexOf(`async function ${nextName}`, start + 1)
  expect(start).toBeGreaterThanOrEqual(0)
  expect(end).toBeGreaterThan(start)
  return source.slice(start, end)
}

describe('real media E2E helper contract', () => {
  it.each([
    ['setFilesWithKeyboard', 'setFilesByClick'],
    ['setFilesByClick', 'accessEvidence'],
  ])('%s registers upload response only after obtaining the file chooser', (name, nextName) => {
    const helper = body(name, nextName)
    expect(helper.indexOf('await chooserPromise')).toBeLessThan(helper.indexOf("apiResponse(page, '/api/v1/users/me/avatar', 'POST')"))
    expect(helper).toContain('Promise.all([chooser.setFiles(sample), responsePromise])')
  })

  it('waits for both profile and food-map saves and for the UI mutation lock to clear', () => {
    const helper = body('saveAvatarVisibility', 'cleanupOwnerPrivacy')
    expect(helper).toContain("apiResponse(page, '/api/v1/users/me', 'PUT')")
    expect(helper).toContain("apiResponse(page, '/api/v1/food-map/me', 'PUT')")
    expect(helper).toContain('Promise.all([profileUpdate, foodMapUpdate])')
    expect(helper).toContain("toHaveAttribute('aria-busy', 'false')")
    expect(helper).toContain('not.toBeDisabled()')
  })

  it('propagates cleanup failures only when there is no primary failure', () => {
    expect(source).toContain('let primaryError: unknown = null')
    expect(source).toContain('primaryError = error')
    expect(source).toContain('if (primaryError === null && cleanupError) throw cleanupError')
    expect(source).toContain('await closeContexts(contexts)')
  })
})
