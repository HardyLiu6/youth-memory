export interface AppearanceLifecycleOptions {
  install: () => () => void
  hasDom: () => boolean
}

/** Coordinates the replaceable H5 appearance runtime with app lifecycle callbacks. */
export function createAppearanceLifecycle(options: AppearanceLifecycleOptions) {
  let dispose: (() => void) | undefined

  return {
    onShow(): void {
      if (!options.hasDom()) return
      dispose?.()
      dispose = options.install()
    },
    onUnmounted(): void {
      dispose?.()
      dispose = undefined
    },
  }
}
