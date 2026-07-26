export interface AccessibleKeyboardEvent {
  key: string
  shiftKey?: boolean
  target?: unknown
  currentTarget?: unknown
  preventDefault: () => void
}

interface AccessibleActivationOptions {
  disabled?: boolean
  selfOnly?: boolean
}

/** 统一 Enter/Space 激活行为，并支持 switch 的禁用和根节点限制。 */
export function handleAccessibleActivation(
  event: AccessibleKeyboardEvent,
  action: () => void,
  options: AccessibleActivationOptions = {},
): boolean {
  if (options.disabled) return false
  if (options.selfOnly && event.target !== event.currentTarget) return false
  if (event.key !== 'Enter' && event.key !== ' ') return false
  event.preventDefault()
  action()
  return true
}

/** 将 dialog Escape 键统一路由到关闭与焦点恢复。 */
export async function handleDialogEscape(
  event: AccessibleKeyboardEvent,
  close: () => void | Promise<void>,
): Promise<boolean> {
  if (event.key !== 'Escape') return false
  event.preventDefault()
  await close()
  return true
}

export const CITY_TRIGGER_ID = 'food-map-city-trigger'
export const CITY_CLOSE_ID = 'food-map-city-close'
export const CITY_DIALOG_ID = 'food-map-city-dialog'

export function cityOptionId(cityCode: string): string {
  return `food-map-city-option-${cityCode}`
}

export interface FocusableElement {
  focus: () => void
}

interface DialogTabLoopDependencies {
  resolveFocusableElements?: () => FocusableElement[]
  resolveActiveElement?: () => FocusableElement | null
  resolveShiftKey?: () => boolean
}

interface DialogFocusDependencies extends DialogTabLoopDependencies {
  setOpen: (open: boolean) => void
  nextTick: () => Promise<unknown>
  resolveElement: (id: string) => FocusableElement | null
  entryId: string
  triggerId: string
}

/** 在弹窗首尾控件间循环 Tab/Shift+Tab 焦点；位于中间控件时交还浏览器默认顺序。 */
function handleDialogTabLoop(
  dependencies: DialogTabLoopDependencies,
  event: AccessibleKeyboardEvent,
): boolean {
  if (event.key !== 'Tab') return false

  const elements = dependencies.resolveFocusableElements?.() || []
  const first = elements[0]
  const last = elements.at(-1)
  if (!first || !last) return false

  const activeElement = dependencies.resolveActiveElement?.() ?? event.target
  const shiftKey = Boolean(event.shiftKey || dependencies.resolveShiftKey?.())
  const destination = shiftKey
    ? activeElement === first ? last : null
    : activeElement === last ? first : null
  if (!destination) return false

  event.preventDefault()
  destination.focus()
  return true
}

/** 管理通用弹窗的入口焦点，并在关闭后把焦点还给触发控件。 */
export function createDialogFocusController(dependencies: DialogFocusDependencies) {
  let activeTriggerId = dependencies.triggerId

  async function open(triggerId?: string): Promise<void> {
    activeTriggerId = triggerId || dependencies.triggerId
    dependencies.setOpen(true)
    await dependencies.nextTick()
    dependencies.resolveElement(dependencies.entryId)?.focus()
  }

  async function close(): Promise<void> {
    const triggerId = activeTriggerId
    activeTriggerId = dependencies.triggerId
    dependencies.setOpen(false)
    await dependencies.nextTick()
    dependencies.resolveElement(triggerId)?.focus()
  }

  function handleTab(event: AccessibleKeyboardEvent): boolean {
    return handleDialogTabLoop(dependencies, event)
  }

  return { open, close, handleTab }
}

interface CityPickerFocusDependencies extends DialogTabLoopDependencies {
  setOpen: (open: boolean) => void
  nextTick: () => Promise<unknown>
  resolveElement: (id: string) => FocusableElement | null
}

/** 管理城市弹窗的入口焦点、Tab/Shift+Tab 首尾循环与关闭后的焦点恢复。 */
export function createCityPickerFocusController(dependencies: CityPickerFocusDependencies) {
  async function open(selectedCityCode: string): Promise<void> {
    dependencies.setOpen(true)
    await dependencies.nextTick()
    const selected = selectedCityCode
      ? dependencies.resolveElement(cityOptionId(selectedCityCode))
      : null
    ;(selected || dependencies.resolveElement(CITY_CLOSE_ID))?.focus()
  }

  async function close(): Promise<void> {
    dependencies.setOpen(false)
    await dependencies.nextTick()
    dependencies.resolveElement(CITY_TRIGGER_ID)?.focus()
  }

  function handleTab(event: AccessibleKeyboardEvent): boolean {
    return handleDialogTabLoop(dependencies, event)
  }

  return { open, close, handleTab }
}

/** H5 有 DOM 时解析焦点元素，SSR/小程序环境安全返回 null。 */
export function resolveH5FocusableElement(id: string): FocusableElement | null {
  if (typeof document === 'undefined') return null
  const element = document.getElementById(id)
  return element && typeof element.focus === 'function' ? element : null
}

/** 解析 H5 当前真实焦点元素；SSR、非 DOM 端或不可聚焦节点安全返回 null。 */
export function resolveH5ActiveElement(): FocusableElement | null {
  if (typeof document === 'undefined') return null
  const element = document.activeElement
  return element && 'focus' in element && typeof element.focus === 'function'
    ? element as FocusableElement
    : null
}

/** 跟踪原生 H5 Shift 状态，补偿框架归一化键盘事件丢失修饰键字段。 */
export function createH5ShiftKeyTracker() {
  let shiftPressed = false
  const isShiftPressed = () => shiftPressed

  if (typeof document === 'undefined') {
    return { isShiftPressed, dispose: () => {} }
  }

  const handleKeyDown = (event: KeyboardEvent) => {
    shiftPressed = event.key === 'Shift' || event.shiftKey
  }
  const handleKeyUp = (event: KeyboardEvent) => {
    shiftPressed = event.key === 'Shift' ? false : event.shiftKey
  }
  const resetShiftState = () => {
    shiftPressed = false
  }

  document.addEventListener('keydown', handleKeyDown, true)
  document.addEventListener('keyup', handleKeyUp, true)
  if (typeof window !== 'undefined') window.addEventListener('blur', resetShiftState)

  return {
    isShiftPressed,
    dispose: () => {
      document.removeEventListener('keydown', handleKeyDown, true)
      document.removeEventListener('keyup', handleKeyUp, true)
      if (typeof window !== 'undefined') window.removeEventListener('blur', resetShiftState)
      resetShiftState()
    },
  }
}

/** 解析弹窗内可参与 Tab 循环的 H5 控件；SSR 与非 DOM 端安全返回空数组。 */
export function resolveH5FocusableElements(rootId: string): FocusableElement[] {
  if (typeof document === 'undefined') return []
  const root = document.getElementById(rootId)
  if (!root) return []

  const selectors = [
    'button',
    'uni-button[tabindex]:not([tabindex="-1"])',
    'a[href]',
    'input',
    'select',
    'textarea',
    '[tabindex]:not([tabindex="-1"])',
  ].join(',')
  return Array.from(root.querySelectorAll<HTMLElement>(selectors)).filter((element) => {
    const disabled = element.hasAttribute('disabled')
      || ('disabled' in element && Boolean((element as HTMLButtonElement).disabled))
      || element.getAttribute('aria-disabled') === 'true'
    const hidden = isH5ElementHidden(element)
    return typeof element.focus === 'function' && !disabled && !hidden
  })
}

function isH5ElementHidden(element: HTMLElement): boolean {
  if (element.tagName === 'INPUT' && element.getAttribute('type')?.toLowerCase() === 'hidden') {
    return true
  }

  const view = element.ownerDocument.defaultView
  let current: HTMLElement | null = element
  while (current) {
    if (current.hasAttribute('hidden') || current.getAttribute('aria-hidden') === 'true') return true
    const style = view?.getComputedStyle(current)
    if (style?.display === 'none'
      || style?.visibility === 'hidden'
      || style?.visibility === 'collapse') return true
    current = current.parentElement
  }
  return false
}
