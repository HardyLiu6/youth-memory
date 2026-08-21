import { watch, type WatchStopHandle } from 'vue'
import { saveSettingsDraft, type SettingsDraft } from './use-settings'

/** Watches only appearance fields so unrelated settings-page state cannot persist preferences. */
export function installAppearanceDraftWatcher(
  draft: SettingsDraft,
  save: (preferences: SettingsDraft) => void = saveSettingsDraft,
): WatchStopHandle {
  return watch(
    () => [draft.theme, draft.reducedMotion] as const,
    () => save({ theme: draft.theme, reducedMotion: draft.reducedMotion }),
  )
}
