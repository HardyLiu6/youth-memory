export interface NativeInputAccessibilityOptions {
  label: string
  invalid: boolean
  describedBy?: string
}

/** 将 uni-app H5 host 上的语义同步到真正可聚焦的原生 input。 */
export function syncNativeInputAccessibility(
  host: Element,
  options: NativeInputAccessibilityOptions,
): boolean {
  const control = host.matches('input') ? host : host.querySelector('input')
  if (!control) return false
  control.setAttribute('aria-label', options.label)
  control.setAttribute('aria-invalid', String(options.invalid))
  if (options.describedBy) control.setAttribute('aria-describedby', options.describedBy)
  else control.removeAttribute('aria-describedby')
  return true
}
