import type {
  MapCityMarker,
  MapCitySelectEvent,
  MapLoadResult,
  MapRenderer,
} from './types';

/**
 * 高德地图 H5 实现（platform/map 适配层）
 *
 * 仅负责 H5 底图与城市标记渲染，不参与成员可见性、城市聚合或
 * 联系方式展示等业务裁决。业务层通过 MapRenderer 接口使用。
 */

/* eslint-disable @typescript-eslint/no-explicit-any */
declare global {
  interface Window {
    AMap?: any;
  }
}

const AMAP_JS_API = 'https://webapi.amap.com/maps?v=2.0';

let amapLoaderPromise: Promise<any> | null = null;

/** 动态加载高德 JS API */
function loadAmap(): Promise<any> {
  if (window.AMap) return Promise.resolve(window.AMap);
  if (amapLoaderPromise) return amapLoaderPromise;
  amapLoaderPromise = new Promise((resolve, reject) => {
    const key = import.meta.env.VITE_AMAP_WEB_KEY;
    if (!key) {
      reject(new Error('缺少 VITE_AMAP_WEB_KEY 配置'));
      return;
    }
    const script = document.createElement('script');
    script.src = `${AMAP_JS_API}&key=${key}`;
    script.onerror = () => reject(new Error('高德地图脚本加载失败'));
    script.onload = () => {
      if (window.AMap) resolve(window.AMap);
      else reject(new Error('高德地图未就绪'));
    };
    document.head.appendChild(script);
  });
  return amapLoaderPromise;
}

export class AmapRenderer implements MapRenderer {
  private map: any = null;
  private markers: any[] = [];
  private selectHandler: ((event: MapCitySelectEvent) => void) | null = null;

  async init(container: HTMLElement | string): Promise<void> {
    const AMap = await loadAmap();
    this.map = new AMap.Map(container, {
      zoom: 4,
      center: [104.0, 35.0],
    });
  }

  setMarkers(markers: MapCityMarker[]): void {
    if (!this.map || !window.AMap) return;
    this.markers.forEach((m) => this.map.remove(m));
    this.markers = markers.map((m) => {
      const marker = new window.AMap.Marker({
        position: [m.longitude, m.latitude],
        title: `${m.cityName}（${m.visibleMemberCount} 人）`,
      });
      marker.on('click', () => {
        this.selectHandler?.({ cityCode: m.cityCode });
      });
      return marker;
    });
    this.map.add(this.markers);
  }

  onCitySelect(handler: (event: MapCitySelectEvent) => void): void {
    this.selectHandler = handler;
  }

  destroy(): void {
    this.markers = [];
    if (this.map) {
      this.map.destroy();
      this.map = null;
    }
    this.selectHandler = null;
  }
}

/** 尝试创建高德渲染器，失败时返回 unavailable 供调用方回退城市列表 */
export async function createAmapRenderer(
  container: HTMLElement | string,
): Promise<{ renderer: MapRenderer | null; result: MapLoadResult }> {
  try {
    const renderer = new AmapRenderer();
    await renderer.init(container);
    return { renderer, result: 'ok' };
  } catch {
    return { renderer: null, result: 'unavailable' };
  }
}
