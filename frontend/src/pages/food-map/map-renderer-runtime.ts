import type { MapLoadResult, MapRenderer } from '@/platform/map'

type RendererFactory = (
  element: HTMLElement,
) => Promise<{ renderer: MapRenderer | null; result: MapLoadResult }>

/** 获取地图 renderer；SDK 不可用时只通知视图降级，不触碰业务聚合数据。 */
export async function acquireFoodMapRenderer(
  element: HTMLElement,
  factory: RendererFactory,
  markUnavailable: () => void,
): Promise<MapRenderer | null> {
  try {
    const { renderer, result } = await factory(element)
    if (renderer && result === 'ok') return renderer
  } catch {
    // 统一按不可用处理，具体 SDK/网络错误不进入用户文案。
  }
  markUnavailable()
  return null
}
