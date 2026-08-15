import { describe, expect, it, vi } from 'vitest'
import {
  createLocalCardStyleStorage,
  isCardBackgroundValue,
  resolveStoredCardBackground,
  type LocalCardStyle,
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

const defaultStyle: LocalCardStyle = {
  accent: 'default',
  avatarShape: 'circle',
  background: 'grain',
  show: {
    avatar: true,
    badge: true,
    bio: true,
    city: true,
    year: true,
    className: true,
    status: true,
  },
}

describe('local card style storage boundary', () => {
  it('reads an old custom background as grain without writing it back', () => {
    const get = vi.fn(() => JSON.stringify({ ...defaultStyle, background: 'custom' }))
    const set = vi.fn()
    const storage = createLocalCardStyleStorage({ get, set })

    expect(storage.restore(defaultStyle)).toMatchObject({ background: 'grain' })
    expect(get).toHaveBeenCalledOnce()
    expect(set).not.toHaveBeenCalled()
  })

  it('restores a valid local style without an unnecessary write', () => {
    const get = vi.fn(() => JSON.stringify({ ...defaultStyle, background: 'warm' }))
    const set = vi.fn()
    const storage = createLocalCardStyleStorage({ get, set })

    expect(storage.restore(defaultStyle)).toMatchObject({ background: 'warm' })
    expect(set).not.toHaveBeenCalled()
  })

  it('writes exactly once only when the caller explicitly persists a user style', () => {
    const set = vi.fn()
    const storage = createLocalCardStyleStorage({ get: vi.fn(() => ''), set })
    const changed: LocalCardStyle = { ...defaultStyle, background: 'campus' }

    expect(storage.persist(changed)).toBe(true)

    expect(set).toHaveBeenCalledOnce()
    expect(JSON.parse(set.mock.calls[0]![0])).toEqual(changed)
  })

  it('contains a platform write failure without exposing it to the completed server save', () => {
    const set = vi.fn(() => { throw new Error('private style payload') })
    const storage = createLocalCardStyleStorage({ get: vi.fn(() => ''), set })
    let persisted: boolean | undefined

    expect(() => { persisted = storage.persist(defaultStyle) }).not.toThrow()
    expect(persisted).toBe(false)
    expect(set).toHaveBeenCalledOnce()
  })
})
