import { nextTick as vueNextTick } from 'vue'

interface AdminPageAccessibilityDependencies {
  nextTick?: () => Promise<void>
  getDocument?: () => Document | undefined
  waitForPaint?: () => Promise<void>
}

interface AdminTriggerFocusContext {
  triggerId?: string
  triggerSelector?: string
  fallbackIds?: string[]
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

/** 供控件自身的 Enter / Space 监听调用，避免页面级代理和浏览器默认行为重复执行。 */
export function activateAdminControl(
  event: KeyboardEvent,
  action: () => void,
  disabled: boolean,
) {
  if (disabled || event.repeat) return
  action()
}

/** 仅当点击路径完全位于稳定 dialog panel 外部时关闭遮罩。 */
export function shouldCloseAdminDialogFromOverlay(event: MouseEvent): boolean {
  const path = typeof event.composedPath === 'function' ? event.composedPath() : []
  if (path.some((item) => (
    item instanceof Element && item.hasAttribute('data-dialog-panel')
  ))) return false
  return !(event.target instanceof Element
    && event.target.closest('[data-dialog-panel]'))
}

/** 管理页键盘激活、弹窗焦点约束与触发点恢复。 */
export function createAdminPageAccessibility(
  dependencies: AdminPageAccessibilityDependencies = {},
) {
  const waitForRender = dependencies.nextTick || vueNextTick
  const getDocument = dependencies.getDocument || (() => (
    typeof document === 'undefined' ? undefined : document
  ))
  const waitForPaint = dependencies.waitForPaint || (() => new Promise<void>((resolve) => {
    const view = getDocument()?.defaultView
    if (!view?.requestAnimationFrame) {
      resolve()
      return
    }
    view.requestAnimationFrame(() => resolve())
  }))
  let trigger: HTMLElement | null = null
  let triggerId = ''
  let triggerSelector = ''
  let fallbackIds: string[] = []
  let focusGeneration = 0
  let triggerGeneration = 0

  function resetTriggerContext() {
    trigger = null
    triggerId = ''
    triggerSelector = ''
    fallbackIds = []
    triggerGeneration = 0
  }

  function captureTrigger(
    target?: EventTarget | null,
    context: AdminTriggerFocusContext = {},
  ) {
    const doc = getDocument()
    const candidate = target instanceof HTMLElement
      ? target
      : doc?.activeElement instanceof HTMLElement ? doc.activeElement : null
    if (!candidate) return
    focusGeneration += 1
    triggerGeneration = focusGeneration
    trigger = candidate
    triggerId = context.triggerId || candidate.id
    const selectorValue = candidate.dataset.focusTrigger
    triggerSelector = context.triggerSelector
      || (selectorValue ? `[data-focus-trigger="${selectorValue}"]` : '')
    fallbackIds = context.fallbackIds || [
      candidate.dataset.focusFallbackCard,
      candidate.dataset.focusFallbackPanel,
      'admin-page-heading',
    ].filter((value): value is string => Boolean(value))
  }

  function clearTrigger() {
    focusGeneration += 1
    resetTriggerContext()
  }

  function focusableElements(dialogId: string): HTMLElement[] {
    const dialog = getDocument()?.getElementById(dialogId)
    if (!dialog) return []
    return Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter((element) => (
      element.getAttribute('aria-disabled') !== 'true'
      && element.getAttribute('aria-hidden') !== 'true'
    ))
  }

  async function focusDialog(dialogId: string, preferredSelector?: string) {
    // Opening another dialog invalidates any restore already waiting at a render
    // or paint boundary, while retaining the latest trigger for this dialog.
    focusGeneration += 1
    if (triggerGeneration) triggerGeneration = focusGeneration
    await waitForRender()
    const doc = getDocument()
    const dialog = doc?.getElementById(dialogId)
    const preferred = preferredSelector && dialog
      ? dialog.querySelector<HTMLElement>(preferredSelector)
      : null
    const preferredFocusable = preferred?.matches(FOCUSABLE_SELECTOR)
      ? preferred
      : preferred?.querySelector<HTMLElement>('textarea, input, select, [tabindex]:not([tabindex="-1"])')
    const target = preferredFocusable
      && preferredFocusable.getAttribute('aria-disabled') !== 'true'
      ? preferredFocusable
      : focusableElements(dialogId)[0]
    target?.focus()
  }

  async function restoreFocus() {
    const restoreGeneration = triggerGeneration
    const oldTrigger = trigger
    const savedTriggerId = triggerId
    const savedTriggerSelector = triggerSelector
    const savedFallbackIds = [...fallbackIds]
    if (!restoreGeneration) return
    // Detach only this restore's snapshot before yielding. A later capture owns a
    // fresh context and must never be cleared by this asynchronous operation.
    resetTriggerContext()
    await waitForRender()
    // uni-app H5 may commit a refreshed v-for at the following browser paint.
    // Wait for that boundary, then let Vue finish any resulting reactive render.
    await waitForPaint()
    await waitForRender()
    if (focusGeneration !== restoreGeneration) return
    const doc = getDocument()
    function resolveTarget(): HTMLElement | undefined {
      let selectorMatch: HTMLElement | null = null
      if (savedTriggerSelector) {
        try {
          selectorMatch = doc?.querySelector<HTMLElement>(savedTriggerSelector) || null
        } catch {
          selectorMatch = null
        }
      }
      return [
        oldTrigger,
        savedTriggerId ? doc?.getElementById(savedTriggerId) : null,
        selectorMatch,
        ...savedFallbackIds.map((id) => doc?.getElementById(id)),
      ].find((candidate): candidate is HTMLElement => (
        candidate instanceof HTMLElement
        && candidate.isConnected
        && candidate.getAttribute('aria-disabled') !== 'true'
        && candidate.getAttribute('aria-hidden') !== 'true'
      ))
    }
    const target = resolveTarget()
    target?.focus()

    // A uni-app custom element can replace the focused record one paint later.
    // Revalidate the live node and resolve the same stable fallback chain again.
    await waitForPaint()
    await waitForRender()
    if (focusGeneration !== restoreGeneration) return
    if (target?.isConnected && doc?.activeElement === target) return
    const activeElement = doc?.activeElement
    if (
      activeElement instanceof HTMLElement
      && activeElement !== doc?.body
      && activeElement !== doc?.documentElement
    ) return
    resolveTarget()?.focus()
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

  return {
    captureTrigger,
    clearTrigger,
    focusDialog,
    restoreFocus,
    closeDialog,
    onDialogKeydown,
  }
}
