import { describe, expect, it } from 'vitest'
import { shouldIgnoreMapToggle } from './interaction'

describe('shouldIgnoreMapToggle', () => {
  it('blocks disabled switch input and allows enabled input', () => {
    expect(shouldIgnoreMapToggle(true)).toBe(true)
    expect(shouldIgnoreMapToggle(false)).toBe(false)
  })
})
