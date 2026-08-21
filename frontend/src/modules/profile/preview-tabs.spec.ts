import { describe, expect, it, vi } from 'vitest'
import {
  getPreviewPaneAfterKey,
  handlePreviewTabKeydown,
  PREVIEW_PANES,
} from './preview-tabs'

describe('public preview tabs', () => {
  it('wraps Left and Right keys across the three preview panes', () => {
    expect(PREVIEW_PANES).toEqual(['info', 'foodmap', 'contact'])
    expect(getPreviewPaneAfterKey('info', 'ArrowLeft')).toBe('contact')
    expect(getPreviewPaneAfterKey('contact', 'ArrowRight')).toBe('info')
  })

  it('moves directly to the first or last pane for Home and End', () => {
    expect(getPreviewPaneAfterKey('contact', 'Home')).toBe('info')
    expect(getPreviewPaneAfterKey('info', 'End')).toBe('contact')
  })

  it('activates the keyed pane and moves real focus with the tab', () => {
    const preventDefault = vi.fn()
    const selectPane = vi.fn()
    const focusTab = vi.fn()

    handlePreviewTabKeydown({ key: 'ArrowRight', preventDefault }, 'info', {
      selectPane,
      focusTab,
    })

    expect(preventDefault).toHaveBeenCalledOnce()
    expect(selectPane).toHaveBeenCalledWith('foodmap')
    expect(focusTab).toHaveBeenCalledWith('foodmap')
  })

  it.each(['Enter', ' '])('activates a focused tab with %s', (key) => {
    const preventDefault = vi.fn()
    const selectPane = vi.fn()
    const focusTab = vi.fn()

    handlePreviewTabKeydown({ key, preventDefault }, 'contact', {
      selectPane,
      focusTab,
    })

    expect(preventDefault).toHaveBeenCalledOnce()
    expect(selectPane).toHaveBeenCalledWith('contact')
    expect(focusTab).toHaveBeenCalledWith('contact')
  })

  it('leaves unrelated keys alone', () => {
    const preventDefault = vi.fn()
    const selectPane = vi.fn()
    const focusTab = vi.fn()

    handlePreviewTabKeydown({ key: 'Tab', preventDefault }, 'info', {
      selectPane,
      focusTab,
    })

    expect(preventDefault).not.toHaveBeenCalled()
    expect(selectPane).not.toHaveBeenCalled()
    expect(focusTab).not.toHaveBeenCalled()
  })
})
