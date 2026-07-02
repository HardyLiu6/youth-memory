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
 *
 * 安全密钥配置（高德 JS API 2.0 要求）：
 * - 开发环境：通过 VITE_AMAP_SECURITY_CODE 明文设置（window._AMapSecurityConfig.securityJsCode）
 * - 生产环境：通过 VITE_AMAP_SERVICE_HOST 代理服务器转发（window._AMapSecurityConfig.serviceHost）
 * 必须在加载高德脚本之前设置，否则无效。
 */

/* eslint-disable @typescript-eslint/no-explicit-any */
declare global {
  interface Window {
    AMap?: any;
    _AMapSecurityConfig?: {
      securityJsCode?: string;
      serviceHost?: string;
    };
  }
}

const AMAP_JS_API = 'https://webapi.amap.com/maps?v=2.0';
const SCRIPT_TIMEOUT = 10000;

let amapLoaderPromise: Promise<any> | null = null;
let callbackId = 0;

/** 在加载高德脚本前设置安全密钥 */
function setupSecurityConfig() {
  if (typeof window === 'undefined') return;
  if (window._AMapSecurityConfig) return;
  const securityJsCode = import.meta.env.VITE_AMAP_SECURITY_CODE?.trim();
  const serviceHost = import.meta.env.VITE_AMAP_SERVICE_HOST?.trim();
  window._AMapSecurityConfig = {};
  if (serviceHost) {
    // 生产环境：代理服务器转发，密钥不暴露在前端
    window._AMapSecurityConfig.serviceHost = serviceHost;
  } else if (securityJsCode) {
    // 开发环境：明文安全密钥
    window._AMapSecurityConfig.securityJsCode = securityJsCode;
  }
}

/** 动态加载高德 JS API（使用 callback + onload 双保险） */
function loadAmap(): Promise<any> {
  if (typeof window === 'undefined') return Promise.reject(new Error('非浏览器环境'));
  if (window.AMap) return Promise.resolve(window.AMap);
  if (amapLoaderPromise) return amapLoaderPromise;

  amapLoaderPromise = new Promise((resolve, reject) => {
    const key = import.meta.env.VITE_AMAP_WEB_KEY?.trim();
    if (!key) {
      reject(new Error('缺少 VITE_AMAP_WEB_KEY 配置'));
      return;
    }

    // 必须在脚本加载前设置安全密钥
    setupSecurityConfig();

    const id = ++callbackId;
    const cbName = `__amapLoaderCallback${id}`;
    const timeout = setTimeout(() => {
      cleanup();
      reject(new Error('高德地图脚本加载超时'));
    }, SCRIPT_TIMEOUT);

    function cleanup() {
      clearTimeout(timeout);
      // eslint-disable-next-line @typescript-eslint/no-dynamic-delete
      delete (window as any)[cbName];
      const existing = document.getElementById(script.id);
      if (existing) existing.remove();
    }

    (window as any)[cbName] = () => {
      cleanup();
      if (window.AMap) resolve(window.AMap);
      else reject(new Error('高德地图未就绪'));
    };

    const script = document.createElement('script');
    script.id = `amap-loader-${id}`;
    script.async = false;
    script.src = `${AMAP_JS_API}&key=${key}&callback=${cbName}`;
    // 开发调试：输出带掩码的脚本 URL，便于排查 key/安全密钥问题
    if (import.meta.env.DEV) {
      const maskedKey = `${key.slice(0, 4)}****${key.slice(-4)}`;
      // eslint-disable-next-line no-console
      console.log('[AMap] loading script:', `${AMAP_JS_API}&key=${maskedKey}&callback=${cbName}`);
    }
    script.onerror = () => {
      cleanup();
      reject(new Error('高德地图脚本加载失败'));
    };
    script.onload = () => {
      // 若 callback 未被触发，兜底检查
      if (window.AMap) {
        cleanup();
        resolve(window.AMap);
      }
    };
    document.head.appendChild(script);
  });

  return amapLoaderPromise;
}

/** 自定义城市标记内容（数字气泡 + 城市名） */
function buildCityMarkerContent(m: MapCityMarker): string {
  const count = m.visibleMemberCount;
  const openCount = m.openToMeetCount;
  return `<div class="amap-city-pin" data-city="${m.cityCode}">
    <div class="amap-city-bub">${m.cityName} · ${count}</div>
    <div class="amap-city-dot${openCount > 0 ? ' open' : ''}"></div>
  </div>`;
}

export class AmapRenderer implements MapRenderer {
  private map: any = null;
  private markers: any[] = [];
  private selectHandler: ((event: MapCitySelectEvent) => void) | null = null;
  private selectedCityCode: string | null = null;

  async init(container: HTMLElement | string): Promise<void> {
    const AMap = await loadAmap();
    // 确保容器是有效的 DOM 元素
    // 使用 nodeType 判断比 instanceof HTMLElement 更宽松，在 iframe/跨域等场景更可靠
    let el: HTMLElement | null = null;
    if (typeof container === 'string') {
      el = document.getElementById(container);
    } else if (container && (container as any).nodeType === 1) {
      el = container as HTMLElement;
    }
    if (!el) {
      throw new Error('Map container div not exist');
    }
    this.map = new AMap.Map(el, {
      zoom: 4,
      center: [104.0, 35.0],
      mapStyle: 'amap://styles/whitesmoke',
      features: ['bg', 'road', 'building'],
    });
  }

  setMarkers(markers: MapCityMarker[]): void {
    if (!this.map || !window.AMap) return;
    const AMap = window.AMap;
    this.markers.forEach((m) => this.map.remove(m));
    this.markers = markers.map((m) => {
      const isSelected = m.cityCode === this.selectedCityCode;
      const marker = new AMap.Marker({
        position: [m.longitude, m.latitude],
        content: buildCityMarkerContent(m),
        offset: new AMap.Pixel(-40, -50),
        topWhenClick: true,
      });
      marker.setExtData({ cityCode: m.cityCode });
      marker.on('click', () => {
        this.selectHandler?.({ cityCode: m.cityCode });
      });
      if (isSelected) {
        marker.setLabel({
          content: `<div class="amap-city-label-sel">${m.cityName}（${m.visibleMemberCount} 人 · ${m.openToMeetCount} 可约）</div>`,
          direction: 'top',
        });
      }
      return marker;
    });
    this.map.add(this.markers);

    // 自动适配视野到所有标记
    if (markers.length > 0) {
      const points = markers.map((m) => [m.longitude, m.latitude]);
      this.map.setFitView(this.markers, false, [60, 60, 60, 60]);
    }
  }

  /** 设置当前选中的城市，用于高亮 */
  setSelectedCity(cityCode: string | null): void {
    this.selectedCityCode = cityCode;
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
    this.selectedCityCode = null;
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
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    // 安全：只输出错误类型和消息，不输出 key/安全密钥
    // eslint-disable-next-line no-console
    console.warn('[AMap] map load failed:', message);
    return { renderer: null, result: 'unavailable' };
  }
}
