/**
 * 为 uni-app H5 的自定义 button 元素补齐键盘激活。
 * preventDefault 避免浏览器再合成一次 click；禁用控件不触发业务事件。
 */
export function activateButtonOnKeyboard(event: KeyboardEvent): boolean {
  if (event.key !== 'Enter' && event.key !== ' ') return false
  event.preventDefault()
  const target = event.currentTarget as HTMLElement | null
  if (
    !target
    || target.getAttribute('aria-disabled') === 'true'
    || target.hasAttribute('disabled')
  ) {
    return false
  }
  target.click()
  return true
}
