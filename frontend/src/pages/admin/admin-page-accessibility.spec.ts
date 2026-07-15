import { nextTick } from 'vue'
import { describe, expect, it, vi } from 'vitest'
import {
  activateAdminControl,
  adminButtonA11y,
  createAdminPageAccessibility,
  shouldCloseAdminDialogFromOverlay,
} from './admin-page-accessibility'

describe('admin page accessibility', () => {
  it('provides the explicit role, keyboard order and disabled state used by production buttons', () => {
    expect(adminButtonA11y(false)).toEqual({
      role: 'button', tabindex: '0', 'aria-disabled': 'false',
    })
    expect(adminButtonA11y(true)).toEqual({
      role: 'button', tabindex: '-1', 'aria-disabled': 'true',
    })
  })

  it('runs a directly-bound keyboard action exactly once and guards disabled controls', () => {
    const action = vi.fn()
    activateAdminControl({ repeat: false } as KeyboardEvent, action, false)
    activateAdminControl({ repeat: false } as KeyboardEvent, action, true)
    activateAdminControl({ repeat: true } as KeyboardEvent, action, false)

    expect(action).toHaveBeenCalledOnce()
  })

  it('distinguishes overlay clicks from custom-element paths inside the stable panel', () => {
    document.body.innerHTML = `
      <div id="overlay">
        <section data-dialog-panel><uni-button id="inside"><span>确认</span></uni-button></section>
      </div>
    `
    const overlay = document.getElementById('overlay')!
    const panel = document.querySelector('[data-dialog-panel]')!
    const inside = document.querySelector('#inside span')!

    expect(shouldCloseAdminDialogFromOverlay({
      target: inside,
      composedPath: () => [inside, panel, overlay, document.body, document],
    } as unknown as MouseEvent)).toBe(false)
    expect(shouldCloseAdminDialogFromOverlay({
      target: overlay,
      composedPath: () => [overlay, document.body, document],
    } as unknown as MouseEvent)).toBe(true)
  })

  it('focuses the preferred control, traps Tab in the dialog, and restores the trigger on Escape', async () => {
    document.body.innerHTML = `
      <button id="trigger">打开</button>
      <section id="governance-dialog" data-dialog-panel>
        <uni-button id="first" role="button" tabindex="0">取消</uni-button>
        <uni-textarea id="governance-reason"><textarea></textarea></uni-textarea>
        <uni-button id="last" role="button" tabindex="0">确认</uni-button>
      </section>
    `
    const trigger = document.getElementById('trigger') as HTMLButtonElement
    const first = document.getElementById('first') as HTMLButtonElement
    const last = document.getElementById('last') as HTMLButtonElement
    const reason = document.querySelector('#governance-reason textarea') as HTMLTextAreaElement
    const close = vi.fn(() => document.getElementById('governance-dialog')?.remove())
    const a11y = createAdminPageAccessibility({ nextTick, getDocument: () => document })
    trigger.focus()
    a11y.captureTrigger(trigger)

    await a11y.focusDialog('governance-dialog', '#governance-reason textarea')
    expect(document.activeElement).toBe(reason)

    last.focus()
    const tabForward = { key: 'Tab', shiftKey: false, preventDefault: vi.fn() } as unknown as KeyboardEvent
    a11y.onDialogKeydown(tabForward, 'governance-dialog', close)
    expect(tabForward.preventDefault).toHaveBeenCalledOnce()
    expect(document.activeElement).toBe(first)

    first.focus()
    const tabBackward = { key: 'Tab', shiftKey: true, preventDefault: vi.fn() } as unknown as KeyboardEvent
    a11y.onDialogKeydown(tabBackward, 'governance-dialog', close)
    expect(tabBackward.preventDefault).toHaveBeenCalledOnce()
    expect(document.activeElement).toBe(last)

    const escape = { key: 'Escape', shiftKey: false, preventDefault: vi.fn() } as unknown as KeyboardEvent
    await a11y.onDialogKeydown(escape, 'governance-dialog', close)
    expect(close).toHaveBeenCalledOnce()
    expect(document.activeElement).toBe(trigger)
  })
})
