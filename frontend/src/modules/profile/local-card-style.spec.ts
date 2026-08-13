import { describe, expect, it } from 'vitest'
import {
  isCardBackgroundValue,
  resolveStoredCardBackground,
} from './local-card-style'

describe('local card style restoration', () => {
  it('falls back to grain when an old custom background is restored', () => {
    expect(isCardBackgroundValue('custom')).toBe(false)
    expect(resolveStoredCardBackground('custom')).toBe('grain')
  })

  it('falls back to grain when no supported background is stored', () => {
    expect(resolveStoredCardBackground(undefined)).toBe('grain')
    expect(resolveStoredCardBackground(null)).toBe('grain')
  })

  it('restores a valid device-local background', () => {
    expect(isCardBackgroundValue('warm')).toBe(true)
    expect(resolveStoredCardBackground('warm')).toBe('warm')
  })
})
