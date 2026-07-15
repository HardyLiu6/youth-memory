import { nextTick } from 'vue'
import { describe, expect, it, vi } from 'vitest'
import {
  adminButtonA11y,
  createAdminPageAccessibility,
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

  it.each(['Enter', ' '])('activates an enabled role button with %s', (key) => {
    document.body.innerHTML = '<div role="button" tabindex="0">操作</div>'
    const button = document.querySelector<HTMLElement>('[role="button"]')!
    const click = vi.fn()
    button.addEventListener('click', click)
    const preventDefault = vi.fn()
    const a11y = createAdminPageAccessibility({ nextTick, getDocument: () => document })

    a11y.onButtonKeydown({ key, target: button, preventDefault } as unknown as KeyboardEvent)

    expect(preventDefault).toHaveBeenCalledOnce()
    expect(click).toHaveBeenCalledOnce()
  })

  it('does not activate an aria-disabled role button', () => {
    document.body.innerHTML = '<div role="button" tabindex="-1" aria-disabled="true">操作</div>'
    const button = document.querySelector<HTMLElement>('[role="button"]')!
    const click = vi.fn()
    button.addEventListener('click', click)
    const a11y = createAdminPageAccessibility({ nextTick, getDocument: () => document })

    a11y.onButtonKeydown({
      key: 'Enter', target: button, preventDefault: vi.fn(),
    } as unknown as KeyboardEvent)

    expect(click).not.toHaveBeenCalled()
  })

  it('focuses the preferred control, traps Tab in the dialog, and restores the trigger on Escape', async () => {
    document.body.innerHTML = `
      <button id="trigger">打开</button>
      <section id="governance-dialog">
        <button id="first">取消</button>
        <textarea id="governance-reason"></textarea>
        <button id="last">确认</button>
      </section>
    `
    const trigger = document.getElementById('trigger') as HTMLButtonElement
    const first = document.getElementById('first') as HTMLButtonElement
    const last = document.getElementById('last') as HTMLButtonElement
    const reason = document.getElementById('governance-reason') as HTMLTextAreaElement
    const close = vi.fn(() => document.getElementById('governance-dialog')?.remove())
    const a11y = createAdminPageAccessibility({ nextTick, getDocument: () => document })
    trigger.focus()
    a11y.captureTrigger(trigger)

    await a11y.focusDialog('governance-dialog', 'governance-reason')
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
