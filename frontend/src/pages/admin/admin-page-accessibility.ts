import { nextTick as vueNextTick } from 'vue'

interface AdminPageAccessibilityDependencies {
  nextTick?: () => Promise<void>
  getDocument?: () => Document | undefined
}

const FOCUSABLE_SELECTOR = [
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[href]',
  '[tabindex]:not([tabindex="-1"])',
].join(',')

/** uni-app H5 自定义按钮所需的显式辅助技术属性。 */
export function adminButtonA11y(disabled: boolean): Record<string, string> {
  return {
    role: 'button',
    tabindex: disabled ? '-1' : '0',
    'aria-disabled': String(disabled),
  }
}

/** 管理页键盘激活、弹窗焦点约束与触发点恢复。 */
export function createAdminPageAccessibility(
  dependencies: AdminPageAccessibilityDependencies = {},
) {
  const waitForRender = dependencies.nextTick || vueNextTick
  const getDocument = dependencies.getDocument || (() => (
    typeof document === 'undefined' ? undefined : document
  ))
  let trigger: HTMLElement | null = null

  function captureTrigger(target?: EventTarget | null) {
    const doc = getDocument()
    const candidate = target instanceof HTMLElement
      ? target
      : doc?.activeElement instanceof HTMLElement ? doc.activeElement : null
    if (candidate) trigger = candidate
  }

  function clearTrigger() {
    trigger = null
  }

  function focusableElements(dialogId: string): HTMLElement[] {
    const dialog = getDocument()?.getElementById(dialogId)
    if (!dialog) return []
    return Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter((element) => (
      element.getAttribute('aria-disabled') !== 'true'
      && element.getAttribute('aria-hidden') !== 'true'
    ))
  }

  async function focusDialog(dialogId: string, preferredId?: string) {
    await waitForRender()
    const doc = getDocument()
    const preferred = preferredId ? doc?.getElementById(preferredId) : null
    const target = preferred instanceof HTMLElement
      && preferred.getAttribute('aria-disabled') !== 'true'
      ? preferred
      : focusableElements(dialogId)[0]
    target?.focus()
  }

  async function restoreFocus() {
    await waitForRender()
    const target = trigger
    trigger = null
    if (target?.isConnected && target.getAttribute('aria-disabled') !== 'true') target.focus()
  }

  async function closeDialog(close: () => void) {
    close()
    await restoreFocus()
  }

  async function onDialogKeydown(
    event: KeyboardEvent,
    dialogId: string,
    close: () => void,
  ) {
    if (event.key === 'Escape') {
      event.preventDefault()
      await closeDialog(close)
      return
    }
    if (event.key !== 'Tab') return
    const focusable = focusableElements(dialogId)
    if (focusable.length === 0) {
      event.preventDefault()
      return
    }
    const doc = getDocument()
    const first = focusable[0]
    const last = focusable[focusable.length - 1]
    if (event.shiftKey && doc?.activeElement === first) {
      event.preventDefault()
      last.focus()
    } else if (!event.shiftKey && doc?.activeElement === last) {
      event.preventDefault()
      first.focus()
    }
  }

  function onButtonKeydown(event: KeyboardEvent) {
    if (event.key !== 'Enter' && event.key !== ' ') return
    const source = event.target
    const button = source instanceof Element
      ? source.closest<HTMLElement>('[role="button"]')
      : null
    if (!button || button.getAttribute('aria-disabled') === 'true') return
    event.preventDefault()
    button.click()
  }

  return {
    captureTrigger,
    clearTrigger,
    focusDialog,
    restoreFocus,
    closeDialog,
    onDialogKeydown,
    onButtonKeydown,
  }
}
