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

  it('restores a replaced trigger from its stable id or selector after a refreshed render', async () => {
    document.body.innerHTML = `
      <button id="old-trigger" data-focus-trigger="user-review">拒绝</button>
      <section id="admin-panel-users" tabindex="-1"></section>
    `
    const oldTrigger = document.getElementById('old-trigger') as HTMLButtonElement
    const a11y = createAdminPageAccessibility({ nextTick, getDocument: () => document })
    a11y.captureTrigger(oldTrigger, {
      triggerId: 'replacement-trigger',
      triggerSelector: '[data-focus-trigger="user-review"]',
      fallbackIds: ['admin-card-user', 'admin-panel-users'],
    })
    oldTrigger.remove()
    const replacement = document.createElement('button')
    replacement.id = 'replacement-trigger'
    replacement.dataset.focusTrigger = 'user-review'
    document.body.append(replacement)

    await a11y.restoreFocus()

    expect(document.activeElement).toBe(replacement)
  })

  it('falls back from a removed action to its refreshed card, then the current tabpanel', async () => {
    document.body.innerHTML = `
      <button id="trigger">拒绝</button>
      <article id="admin-card-user" tabindex="-1"></article>
      <section id="admin-panel-users" tabindex="-1"></section>
      <h1 id="admin-page-heading" tabindex="-1">档案治理台账</h1>
    `
    const a11y = createAdminPageAccessibility({ nextTick, getDocument: () => document })
    const trigger = document.getElementById('trigger') as HTMLButtonElement
    a11y.captureTrigger(trigger, {
      triggerId: 'trigger',
      fallbackIds: ['admin-card-user', 'admin-panel-users', 'admin-page-heading'],
    })
    trigger.remove()

    await a11y.restoreFocus()
    expect(document.activeElement).toBe(document.getElementById('admin-card-user'))

    const secondTrigger = document.createElement('button')
    document.body.append(secondTrigger)
    a11y.captureTrigger(secondTrigger, {
      fallbackIds: ['admin-card-user', 'admin-panel-users', 'admin-page-heading'],
    })
    secondTrigger.remove()
    document.getElementById('admin-card-user')?.remove()

    await a11y.restoreFocus()
    expect(document.activeElement).toBe(document.getElementById('admin-panel-users'))
  })

  it('waits for a staged refreshed render before choosing the surviving fallback', async () => {
    document.body.innerHTML = `
      <button id="trigger">拒绝</button>
      <article id="admin-card-user" tabindex="-1"></article>
      <section id="admin-panel-users" tabindex="-1"></section>
    `
    const trigger = document.getElementById('trigger') as HTMLButtonElement
    const card = document.getElementById('admin-card-user') as HTMLElement
    let renderTicks = 0
    const a11y = createAdminPageAccessibility({
      nextTick: async () => {
        renderTicks += 1
        if (renderTicks === 2) {
          trigger.remove()
          card.remove()
        }
      },
      getDocument: () => document,
    })
    a11y.captureTrigger(trigger, {
      fallbackIds: ['admin-card-user', 'admin-panel-users'],
    })

    await a11y.restoreFocus()

    expect(renderTicks).toBe(3)
    expect(document.activeElement).toBe(document.getElementById('admin-panel-users'))
  })

  it('re-resolves fallback ids after the browser paint boundary removes stale records', async () => {
    document.body.innerHTML = `
      <button id="trigger">拒绝</button>
      <article id="admin-card-user" tabindex="-1"></article>
      <section id="admin-panel-users" tabindex="-1"></section>
    `
    const trigger = document.getElementById('trigger') as HTMLButtonElement
    const card = document.getElementById('admin-card-user') as HTMLElement
    let paintBoundaries = 0
    const dependencies = {
      nextTick,
      getDocument: () => document,
      waitForPaint: async () => {
        paintBoundaries += 1
        trigger.remove()
        card.remove()
      },
    } as Parameters<typeof createAdminPageAccessibility>[0]
    const a11y = createAdminPageAccessibility(dependencies)
    a11y.captureTrigger(trigger, {
      fallbackIds: ['admin-card-user', 'admin-panel-users'],
    })

    await a11y.restoreFocus()

    expect(paintBoundaries).toBe(2)
    expect(document.activeElement).toBe(document.getElementById('admin-panel-users'))
  })

  it('revalidates a focused record when a later paint replaces it', async () => {
    document.body.innerHTML = `
      <button id="trigger">拒绝</button>
      <article id="admin-card-user" tabindex="-1"></article>
      <section id="admin-panel-users" tabindex="-1"></section>
    `
    const trigger = document.getElementById('trigger') as HTMLButtonElement
    const card = document.getElementById('admin-card-user') as HTMLElement
    let paintBoundaries = 0
    const dependencies = {
      nextTick,
      getDocument: () => document,
      waitForPaint: async () => {
        paintBoundaries += 1
        if (paintBoundaries === 2) {
          trigger.remove()
          card.remove()
        }
      },
    } as Parameters<typeof createAdminPageAccessibility>[0]
    const a11y = createAdminPageAccessibility(dependencies)
    a11y.captureTrigger(trigger, {
      fallbackIds: ['admin-card-user', 'admin-panel-users'],
    })

    await a11y.restoreFocus()

    expect(paintBoundaries).toBe(2)
    expect(document.activeElement).toBe(document.getElementById('admin-panel-users'))
  })

  it('does not let an older restore steal focus or clear a newly opened dialog context', async () => {
    document.body.innerHTML = `
      <button id="trigger-a">打开弹窗 A</button>
      <button id="trigger-b">打开弹窗 B</button>
      <section id="dialog-b" data-dialog-panel>
        <input id="dialog-b-input" />
      </section>
    `
    let releaseFirstPaint!: () => void
    const firstPaint = new Promise<void>((resolve) => {
      releaseFirstPaint = resolve
    })
    let paintBoundaries = 0
    const a11y = createAdminPageAccessibility({
      nextTick,
      getDocument: () => document,
      waitForPaint: async () => {
        paintBoundaries += 1
        if (paintBoundaries === 1) await firstPaint
      },
    })
    const triggerA = document.getElementById('trigger-a') as HTMLButtonElement
    const triggerB = document.getElementById('trigger-b') as HTMLButtonElement
    const dialogBInput = document.getElementById('dialog-b-input') as HTMLInputElement

    a11y.captureTrigger(triggerA)
    const restoreA = a11y.restoreFocus()
    await nextTick()

    a11y.captureTrigger(triggerB)
    await a11y.focusDialog('dialog-b', '#dialog-b-input')
    expect(document.activeElement).toBe(dialogBInput)

    releaseFirstPaint()
    await restoreA

    expect(document.activeElement).toBe(dialogBInput)

    document.getElementById('dialog-b')?.remove()
    await a11y.restoreFocus()
    expect(document.activeElement).toBe(triggerB)
  })
})
