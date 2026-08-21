import { loadSettingsDraft, type SettingsDraft } from './use-settings'
import { APPEARANCE_CHANGE_EVENT } from './appearance-events'

export { APPEARANCE_CHANGE_EVENT }

export interface AppearanceRuntimeOptions {
  load?: () => SettingsDraft
  root?: HTMLElement
  eventTarget?: EventTarget
  matchMedia?: (query: string) => MediaQueryList
}

export interface SystemAppearance {
  systemDark: boolean
  systemReducedMotion: boolean
}

/**
 * Applies the non-sensitive appearance preferences to the application root.
 */
export function applyAppearancePreferences(
  preferences: SettingsDraft,
  system: SystemAppearance,
  root: HTMLElement = document.documentElement,
): void {
  root.dataset.themePreference = preferences.theme
  root.dataset.theme = preferences.theme === 'system'
    ? system.systemDark ? 'dark' : 'light'
    : preferences.theme
  root.dataset.reducedMotion = String(
    preferences.reducedMotion || system.systemReducedMotion,
  )
}

/**
 * Keeps root appearance attributes synchronized with settings and system preferences.
 */
export function installAppearanceRuntime(options: AppearanceRuntimeOptions = {}): () => void {
  const load = options.load ?? loadSettingsDraft
  const root = options.root ?? document.documentElement
  const eventTarget = options.eventTarget ?? window
  const matchMedia = options.matchMedia ?? window.matchMedia.bind(window)
  const colorScheme = matchMedia('(prefers-color-scheme: dark)')
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')
  const refresh = () => applyAppearancePreferences(load(), {
    systemDark: colorScheme.matches,
    systemReducedMotion: reducedMotion.matches,
  }, root)
  let disposed = false

  refresh()
  eventTarget.addEventListener(APPEARANCE_CHANGE_EVENT, refresh)
  colorScheme.addEventListener('change', refresh)
  reducedMotion.addEventListener('change', refresh)

  return () => {
    if (disposed) return
    disposed = true
    eventTarget.removeEventListener(APPEARANCE_CHANGE_EVENT, refresh)
    colorScheme.removeEventListener('change', refresh)
    reducedMotion.removeEventListener('change', refresh)
  }
}
