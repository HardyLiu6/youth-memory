import { nextTick, reactive, ref } from 'vue'
import { describe, expect, it, vi } from 'vitest'
import { installAppearanceDraftWatcher } from './appearance-draft-watcher'
import type { SettingsDraft } from './use-settings'

describe('appearance draft watcher', () => {
  it('does not save while initializing or when unrelated page state changes', async () => {
    const draft = reactive<SettingsDraft>({ theme: 'light', reducedMotion: false })
    const activeSection = ref('overview')
    const save = vi.fn()
    const stop = installAppearanceDraftWatcher(draft, save)

    await nextTick()
    activeSection.value = 'appearance'
    await nextTick()

    expect(save).not.toHaveBeenCalled()
    stop()
  })

  it('saves exactly once for one theme change', async () => {
    const draft = reactive<SettingsDraft>({ theme: 'light', reducedMotion: false })
    const save = vi.fn()
    const stop = installAppearanceDraftWatcher(draft, save)

    draft.theme = 'dark'
    await nextTick()

    expect(save).toHaveBeenCalledTimes(1)
    expect(save).toHaveBeenLastCalledWith({ theme: 'dark', reducedMotion: false })
    stop()
  })

  it('saves exactly once for one reduced-motion change', async () => {
    const draft = reactive<SettingsDraft>({ theme: 'light', reducedMotion: false })
    const save = vi.fn()
    const stop = installAppearanceDraftWatcher(draft, save)

    draft.reducedMotion = true
    await nextTick()

    expect(save).toHaveBeenCalledTimes(1)
    expect(save).toHaveBeenLastCalledWith({ theme: 'light', reducedMotion: true })
    stop()
  })

  it('does not save again after its watcher is stopped', async () => {
    const draft = reactive<SettingsDraft>({ theme: 'light', reducedMotion: false })
    const save = vi.fn()
    const stop = installAppearanceDraftWatcher(draft, save)

    draft.theme = 'dark'
    await nextTick()
    stop()
    draft.theme = 'system'
    draft.reducedMotion = true
    await nextTick()

    expect(save).toHaveBeenCalledTimes(1)
    expect(save).toHaveBeenLastCalledWith({ theme: 'dark', reducedMotion: false })
  })
})
