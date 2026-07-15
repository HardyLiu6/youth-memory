export interface AccessibleKeyboardEvent {
  key: string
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

export function cityOptionId(cityCode: string): string {
  return `food-map-city-option-${cityCode}`
}

interface FocusableElement {
  focus: () => void
}

interface CityPickerFocusDependencies {
  setOpen: (open: boolean) => void
  nextTick: () => Promise<unknown>
  resolveElement: (id: string) => FocusableElement | null
}

/** 管理城市弹窗打开后的入口焦点与关闭后的焦点恢复。 */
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

  return { open, close }
}

/** H5 有 DOM 时解析焦点元素，SSR/小程序环境安全返回 null。 */
export function resolveH5FocusableElement(id: string): FocusableElement | null {
  if (typeof document === 'undefined') return null
  const element = document.getElementById(id)
  return element && typeof element.focus === 'function' ? element : null
}
