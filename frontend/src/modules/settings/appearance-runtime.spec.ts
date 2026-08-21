import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  APPEARANCE_CHANGE_EVENT,
  applyAppearancePreferences,
  installAppearanceRuntime,
} from './appearance-runtime'

interface MediaQueryDouble {
  matches: boolean
  addEventListener: ReturnType<typeof vi.fn>
  removeEventListener: ReturnType<typeof vi.fn>
  emitChange: () => void
}

function createMediaQuery(matches: boolean): MediaQueryDouble {
  const listeners = new Set<() => void>()
  return {
    matches,
    addEventListener: vi.fn((_name: string, listener: () => void) => listeners.add(listener)),
    removeEventListener: vi.fn((_name: string, listener: () => void) => listeners.delete(listener)),
    emitChange: () => listeners.forEach((listener) => listener()),
  }
}

describe('appearance runtime', () => {
  afterEach(() => {
    document.documentElement.removeAttribute('data-theme')
    document.documentElement.removeAttribute('data-theme-preference')
    document.documentElement.removeAttribute('data-reduced-motion')
    vi.restoreAllMocks()
  })

  it('writes an explicit theme and reduced-motion preference to the injected root', () => {
    const root = document.createElement('main')

    applyAppearancePreferences({ theme: 'dark', reducedMotion: true }, {
      systemDark: false,
      systemReducedMotion: false,
    }, root)

    expect(root.dataset.theme).toBe('dark')
    expect(root.dataset.themePreference).toBe('dark')
    expect(root.dataset.reducedMotion).toBe('true')
  })

  it('resolves a system theme and combines explicit and system reduced-motion preferences', () => {
    const root = document.createElement('main')

    applyAppearancePreferences({ theme: 'system', reducedMotion: false }, {
      systemDark: true,
      systemReducedMotion: true,
    }, root)

    expect(root.dataset.theme).toBe('dark')
    expect(root.dataset.themePreference).toBe('system')
    expect(root.dataset.reducedMotion).toBe('true')
  })

  it('reloads preferences on the application event and both system appearance changes', () => {
    const root = document.createElement('main')
    const eventTarget = new EventTarget()
    const colorScheme = createMediaQuery(false)
    const reducedMotion = createMediaQuery(false)
    const load = vi.fn()
      .mockReturnValueOnce({ theme: 'light', reducedMotion: false })
      .mockReturnValueOnce({ theme: 'dark', reducedMotion: false })
      .mockReturnValueOnce({ theme: 'system', reducedMotion: false })
      .mockReturnValueOnce({ theme: 'system', reducedMotion: true })
    const matchMedia = vi.fn((query: string) => query.includes('color-scheme') ? colorScheme : reducedMotion)

    const dispose = installAppearanceRuntime({
      load,
      root,
      eventTarget,
      matchMedia: matchMedia as never,
    })

    expect(root.dataset.theme).toBe('light')
    eventTarget.dispatchEvent(new Event(APPEARANCE_CHANGE_EVENT))
    expect(root.dataset.theme).toBe('dark')

    colorScheme.matches = true
    colorScheme.emitChange()
    expect(root.dataset.theme).toBe('dark')
    expect(root.dataset.themePreference).toBe('system')

    reducedMotion.matches = true
    reducedMotion.emitChange()
    expect(root.dataset.reducedMotion).toBe('true')
    expect(load).toHaveBeenCalledTimes(4)
    expect(matchMedia).toHaveBeenCalledWith('(prefers-color-scheme: dark)')
    expect(matchMedia).toHaveBeenCalledWith('(prefers-reduced-motion: reduce)')

    dispose()
  })

  it('removes application and media-query listeners once disposed without refreshing again', () => {
    const root = document.createElement('main')
    const eventTarget = new EventTarget()
    const colorScheme = createMediaQuery(false)
    const reducedMotion = createMediaQuery(false)
    const load = vi.fn(() => ({ theme: 'light' as const, reducedMotion: false }))
    const matchMedia = vi.fn((query: string) => query.includes('color-scheme') ? colorScheme : reducedMotion)

    const dispose = installAppearanceRuntime({
      load,
      root,
      eventTarget,
      matchMedia: matchMedia as never,
    })

    dispose()
    dispose()
    eventTarget.dispatchEvent(new Event(APPEARANCE_CHANGE_EVENT))
    colorScheme.emitChange()
    reducedMotion.emitChange()

    expect(load).toHaveBeenCalledTimes(1)
    expect(colorScheme.removeEventListener).toHaveBeenCalledTimes(1)
    expect(reducedMotion.removeEventListener).toHaveBeenCalledTimes(1)
  })

})
