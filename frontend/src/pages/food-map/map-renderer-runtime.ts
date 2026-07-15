import type { MapLoadResult, MapRenderer } from '@/platform/map'

type RendererFactory = (
  element: HTMLElement,
) => Promise<{ renderer: MapRenderer | null; result: MapLoadResult }>

/** 持有地图 renderer 的异步代际；卸载后的迟到实例会立即销毁且不会激活页面。 */
export function createFoodMapRendererRuntime(
  factory: RendererFactory,
  markUnavailable: () => void,
) {
  let generation = 0
  let disposed = false
  let activeRenderer: MapRenderer | null = null

  async function initialize(
    element: HTMLElement,
    activate: (renderer: MapRenderer) => void,
  ): Promise<MapRenderer | null> {
    const requestGeneration = ++generation
    let candidate: MapRenderer | null = null
    try {
      const result = await factory(element)
      candidate = result.renderer
      if (disposed || requestGeneration !== generation) {
        candidate?.destroy()
        return null
      }
      if (!candidate || result.result !== 'ok') {
        candidate?.destroy()
        markUnavailable()
        return null
      }
      activeRenderer?.destroy()
      activeRenderer = candidate
      try {
        activate(candidate)
      } catch {
        candidate.destroy()
        activeRenderer = null
        markUnavailable()
        return null
      }
      return candidate
    } catch {
      if (disposed || requestGeneration !== generation) {
        candidate?.destroy()
        return null
      }
      markUnavailable()
      return null
    }
  }

  function cleanup() {
    disposed = true
    generation += 1
    activeRenderer?.destroy()
    activeRenderer = null
  }

  return {
    initialize,
    isDisposed: () => disposed,
    cleanup,
  }
}
