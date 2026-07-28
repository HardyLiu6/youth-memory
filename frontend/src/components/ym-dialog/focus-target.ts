export type FocusableTarget = HTMLElement | { $el?: unknown }

/**
 * Resolve Vue template refs across native H5 elements and uni-app component proxies.
 */
export function resolveFocusableElement(target: FocusableTarget | null): HTMLElement | null {
  if (target instanceof HTMLElement) return target
  if (target && target.$el instanceof HTMLElement) return target.$el
  return null
}
