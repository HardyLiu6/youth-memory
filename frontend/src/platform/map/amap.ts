import type {
  MapCityMarker,
  MapCitySelectEvent,
  MapLoadResult,
  MapMarkerRenderOptions,
  MapRenderer,
  MapScope,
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
const CONTAINER_WAIT_TIMEOUT = 3000;
const CONTAINER_WAIT_INTERVAL = 50;
const NATIVE_CONTAINER_CLASS = 'amap-native-container';
const DEFAULT_ZOOM = 4;
const DEFAULT_CENTER = [104.0, 35.0] as const;
const MIN_ZOOM = 3;
const MAX_ZOOM = 18;
const FIT_VIEW_PADDING = [60, 60, 60, 60] as const;
const DISTRICT_LAYER_Z_INDEX = 8;
const DISTRICT_HIGHLIGHT_Z_INDEX = 11;
const DISTRICT_BOUNDARY_Z_INDEX = 12;
const MARKER_CLICK_DELAY = 180;

let amapLoaderPromise: Promise<any> | null = null;
let callbackId = 0;
let canvasContextPatchRefCount = 0;
let restoreCanvasContextPatch: (() => void) | null = null;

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

function isAmapDebugEnabled(): boolean {
  return import.meta.env.VITE_AMAP_DEBUG === 'true';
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
    // 显式开启时才输出带掩码脚本 URL，避免开发控制台常驻噪声。
    if (isAmapDebugEnabled()) {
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
  }).catch((err) => {
    amapLoaderPromise = null;
    throw err;
  });

  return amapLoaderPromise;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isElement(value: unknown): value is HTMLElement {
  return Boolean(value && typeof value === 'object' && (value as any).nodeType === 1);
}

function isDivElement(value: unknown): value is HTMLDivElement {
  return isElement(value) && value.tagName.toLowerCase() === 'div';
}

function escapeAttrValue(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

function findContainerById(id: string): HTMLElement | null {
  if (typeof document === 'undefined') return null;

  const byId = typeof document.getElementById === 'function'
    ? document.getElementById(id)
    : null;
  if (isElement(byId)) return byId;

  if (typeof document.querySelector !== 'function') return null;

  if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') {
    const byEscapedId = document.querySelector(`#${CSS.escape(id)}`);
    if (isElement(byEscapedId)) return byEscapedId;
  }

  const byAttr = document.querySelector(`[id="${escapeAttrValue(id)}"]`);
  return isElement(byAttr) ? byAttr : null;
}

async function resolveMapContainer(container: HTMLElement | string): Promise<HTMLElement | null> {
  if (typeof container !== 'string') {
    return isElement(container) ? container : null;
  }

  const id = container.trim();
  if (!id) return null;

  const deadline = Date.now() + CONTAINER_WAIT_TIMEOUT;
  do {
    const el = findContainerById(id);
    if (el) return el;
    await delay(CONTAINER_WAIT_INTERVAL);
  } while (Date.now() < deadline);

  return findContainerById(id);
}

function ensureNativeDivContainer(el: HTMLElement): HTMLDivElement {
  if (isDivElement(el)) return el;

  const existing = Array.from(el.children).find((child): child is HTMLDivElement =>
    isDivElement(child) && child.classList.contains(NATIVE_CONTAINER_CLASS),
  );
  if (existing) return existing;

  const div = document.createElement('div');
  div.className = NATIVE_CONTAINER_CLASS;
  Object.assign(div.style, {
    position: 'absolute',
    inset: '0',
    width: '100%',
    height: '100%',
  });

  if (
    typeof window !== 'undefined'
    && typeof window.getComputedStyle === 'function'
    && window.getComputedStyle(el).position === 'static'
  ) {
    el.style.position = 'relative';
  }

  el.appendChild(div);
  return div;
}

function addWillReadFrequentlyOption(options: unknown): unknown {
  if (options && typeof options === 'object') {
    const record = options as Record<string, unknown>;
    if (record.willReadFrequently !== undefined) return options;
    return { ...record, willReadFrequently: true };
  }
  return { willReadFrequently: true };
}

function installCanvasReadbackPatch(): () => void {
  if (typeof HTMLCanvasElement === 'undefined') return () => undefined;

  canvasContextPatchRefCount += 1;
  if (canvasContextPatchRefCount > 1) {
    let released = false;
    return () => {
      if (released) return;
      released = true;
      canvasContextPatchRefCount = Math.max(0, canvasContextPatchRefCount - 1);
      if (canvasContextPatchRefCount === 0) {
        restoreCanvasContextPatch?.();
        restoreCanvasContextPatch = null;
      }
    };
  }

  const prototype = HTMLCanvasElement.prototype;
  const originalGetContext = prototype.getContext;

  const patchedGetContext = function (
    this: HTMLCanvasElement,
    contextId: string,
    options?: unknown,
  ) {
    if (contextId === '2d') {
      return (originalGetContext as any).call(
        this,
        contextId,
        addWillReadFrequentlyOption(options),
      );
    }
    return (originalGetContext as any).call(this, contextId, options);
  } as HTMLCanvasElement['getContext'];

  prototype.getContext = patchedGetContext;
  restoreCanvasContextPatch = () => {
    prototype.getContext = originalGetContext;
  };

  let released = false;
  return () => {
    if (released) return;
    released = true;
    canvasContextPatchRefCount = Math.max(0, canvasContextPatchRefCount - 1);
    if (canvasContextPatchRefCount === 0) {
      restoreCanvasContextPatch?.();
      restoreCanvasContextPatch = null;
    }
  };
}

function getDistrictSearchLevel(scope: MapScope): 'province' | 'city' | null {
  if (scope.level === 'province') return 'province';
  if (scope.level === 'city') return 'city';
  return null;
}

function getDistrictSearchKeyword(scope: Exclude<MapScope, { level: 'country' }>): string {
  return scope.adcode || scope.name;
}

function isSameScope(a: MapScope, b: MapScope): boolean {
  if (a.level !== b.level) return false;
  if (a.level === 'country' || b.level === 'country') return true;
  return a.name === b.name
    && a.adcode === b.adcode
    && (a.level !== 'city' || b.level !== 'city' || a.provinceAdcode === b.provinceAdcode);
}

function getMarkerScopeClass(markerLevel: MapCityMarker['markerLevel'], scope: MapScope): string {
  if (markerLevel === 'province') return 'amap-city-pin--city';
  if (markerLevel === 'city') return 'amap-city-pin--province';
  if (scope.level === 'province') return 'amap-city-pin--province';
  if (scope.level === 'city') return 'amap-city-pin--province';
  return 'amap-city-pin--city';
}

function getDistrictLayerStyles(scope: MapScope) {
  const selectedName = scope.level === 'country' ? '' : scope.name;
  return {
    'stroke-width': scope.level === 'country' ? 0.7 : 1.1,
    'city-stroke': 'rgba(139, 94, 60, 0.2)',
    'province-stroke': 'rgba(139, 94, 60, 0.22)',
    fill(data: { NAME_CHN?: string }) {
      if (scope.level === 'country') return 'rgba(255, 253, 248, 0.08)';
      return data?.NAME_CHN === selectedName
        ? 'rgba(196, 111, 63, 0.2)'
        : 'rgba(255, 253, 248, 0.1)';
    },
  };
}

function getDistrictBoundaryOptions(path: unknown, scope: Exclude<MapScope, { level: 'country' }>) {
  const isCity = scope.level === 'city';
  return {
    path,
    strokeColor: isCity ? '#3b79a0' : '#8b5e3c',
    strokeWeight: isCity ? 2.4 : 2,
    strokeOpacity: 0.9,
    fillColor: isCity ? 'rgba(62, 118, 154, 0.2)' : 'rgba(196, 111, 63, 0.22)',
    fillOpacity: 0.42,
    zIndex: DISTRICT_BOUNDARY_Z_INDEX,
  };
}

/** 自定义城市标记内容（数字气泡 + 城市名） */
function buildCityMarkerContent(m: MapCityMarker, scope: MapScope, isSelected = false): string {
  const count = m.visibleMemberCount;
  const openCount = m.openToMeetCount;
  const markerLevel = m.markerLevel ?? 'city';
  const scopeClass = getMarkerScopeClass(markerLevel, scope);
  const selectedClass = isSelected ? ' amap-city-pin--selected' : '';
  return `<div class="amap-city-pin ${scopeClass}${selectedClass}" data-city="${m.cityCode}" data-level="${markerLevel}">
    <div class="amap-city-bub">${m.cityName} · ${count}</div>
    <div class="amap-city-dot${openCount > 0 ? ' open' : ''}"></div>
  </div>`;
}

export class AmapRenderer implements MapRenderer {
  private map: any = null;
  private markers: any[] = [];
  private districtLayers: any[] = [];
  private boundaryOverlays: any[] = [];
  private selectHandler: ((event: MapCitySelectEvent) => void) | null = null;
  private selectedCityCode: string | null = null;
  private scope: MapScope = { level: 'country' };
  private scopeVersion = 0;
  private releaseCanvasReadbackPatch: (() => void) | null = null;
  private markerClickTimer: ReturnType<typeof setTimeout> | null = null;

  async init(container: HTMLElement | string): Promise<void> {
    this.releaseCanvasReadbackPatch?.();
    this.releaseCanvasReadbackPatch = installCanvasReadbackPatch();
    try {
      const AMap = await loadAmap();
      // uni-app H5 的真实 DOM 可能晚于 Vue nextTick 出现，短暂等待可避免误判失败。
      const el = await resolveMapContainer(container);
      if (!el) {
        throw new Error('Map container div not exist');
      }
      const mapContainer = ensureNativeDivContainer(el);
      this.map = new AMap.Map(mapContainer, {
        zoom: DEFAULT_ZOOM,
        center: [...DEFAULT_CENTER],
        mapStyle: 'amap://styles/whitesmoke',
        features: ['bg', 'road', 'building'],
      });
      this.applyScope();
    } catch (err) {
      this.releaseCanvasReadbackPatch?.();
      this.releaseCanvasReadbackPatch = null;
      throw err;
    }
  }

  setMarkers(markers: MapCityMarker[], options: MapMarkerRenderOptions = {}): void {
    if (!this.map || !window.AMap) return;
    const AMap = window.AMap;
    this.markers.forEach((m) => this.map.remove(m));
    this.markers = markers.map((m) => {
      const isSelected = m.cityCode === this.selectedCityCode;
      const marker = new AMap.Marker({
        position: [m.longitude, m.latitude],
        content: buildCityMarkerContent(m, this.scope, isSelected),
        offset: new AMap.Pixel(-40, -50),
        topWhenClick: true,
      });
      marker.setExtData({ cityCode: m.cityCode });
      const eventBase: Omit<MapCitySelectEvent, 'action'> = {
        cityCode: m.cityCode,
        cityName: m.cityName,
        level: m.markerLevel ?? 'city',
        provinceName: m.provinceName,
        provinceAdcode: m.provinceAdcode,
        cityAdcode: m.cityAdcode,
      };
      marker.on('click', () => this.scheduleMarkerSelect(eventBase));
      marker.on('dblclick', () => {
        this.cancelPendingMarkerSelect();
        this.selectHandler?.({ ...eventBase, action: 'drill' });
      });
      return marker;
    });
    this.map.add(this.markers);

    // 自动适配视野到所有标记
    if (markers.length > 0 && options.fitView !== false) {
      this.map.setFitView(this.getFitViewTargets(), false, [...FIT_VIEW_PADDING]);
    }
  }

  setScope(scope: MapScope): void {
    if (isSameScope(this.scope, scope)) return;
    this.scope = scope;
    this.scopeVersion += 1;
    this.applyScope();
  }

  zoom(delta: number): void {
    if (!this.map || typeof this.map.setZoom !== 'function') return;
    const currentZoom =
      typeof this.map.getZoom === 'function'
        ? Number(this.map.getZoom())
        : DEFAULT_ZOOM;
    const nextZoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, currentZoom + delta));
    this.map.setZoom(nextZoom);
  }

  resetView(): void {
    if (!this.map) return;
    const targets = this.getFitViewTargets();
    if (targets.length > 0 && typeof this.map.setFitView === 'function') {
      this.map.setFitView(targets, false, [...FIT_VIEW_PADDING]);
      return;
    }
    if (typeof this.map.setZoomAndCenter === 'function') {
      this.map.setZoomAndCenter(DEFAULT_ZOOM, [...DEFAULT_CENTER]);
    }
  }

  /** 设置当前选中的城市，用于高亮 */
  setSelectedCity(cityCode: string | null): void {
    this.selectedCityCode = cityCode;
  }

  private applyScope(): void {
    if (!this.map || !window.AMap) return;

    this.clearDistrictOverlays();
    if (this.scope.level === 'country') {
      this.addCountryLayer();
      return;
    }

    this.addScopedDistrictLayer(this.scope);
    this.focusDistrict(this.scope, this.scopeVersion);
  }

  private clearDistrictOverlays(): void {
    if (!this.map) return;
    this.districtLayers.forEach((layer) => this.map.remove(layer));
    if (this.boundaryOverlays.length > 0) {
      this.map.remove(this.boundaryOverlays);
    }
    this.districtLayers = [];
    this.boundaryOverlays = [];
  }

  private addCountryLayer(): void {
    const AMap = window.AMap;
    if (!AMap?.DistrictLayer?.Country) return;

    const layer = new AMap.DistrictLayer.Country({
      zIndex: DISTRICT_LAYER_Z_INDEX,
      zooms: [MIN_ZOOM, MAX_ZOOM],
      SOC: 'CHN',
      depth: 1,
    });
    layer.setStyles?.(getDistrictLayerStyles({ level: 'country' }));
    this.districtLayers.push(layer);
    this.map.add(layer);
  }

  private addScopedDistrictLayer(scope: Exclude<MapScope, { level: 'country' }>): void {
    const AMap = window.AMap;
    if (!AMap?.DistrictLayer?.Province) return;

    const layer = new AMap.DistrictLayer.Province({
      zIndex: DISTRICT_HIGHLIGHT_Z_INDEX,
      zooms: [MIN_ZOOM, MAX_ZOOM],
      adcode: scope.adcode,
      depth: scope.level === 'province' ? 2 : 0,
    });
    layer.setStyles?.(getDistrictLayerStyles(scope));
    this.districtLayers.push(layer);
    this.map.add(layer);
  }

  private focusDistrict(scope: Exclude<MapScope, { level: 'country' }>, version: number): void {
    const AMap = window.AMap;
    const level = getDistrictSearchLevel(scope);
    if (!AMap || !level || typeof AMap.plugin !== 'function') {
      this.resetView();
      return;
    }

    AMap.plugin('AMap.DistrictSearch', () => {
      if (version !== this.scopeVersion || !this.map) return;
      if (typeof AMap.DistrictSearch !== 'function' || typeof AMap.Polygon !== 'function') {
        this.resetView();
        return;
      }

      const district = new AMap.DistrictSearch({
        level,
        extensions: 'all',
        subdistrict: 0,
      });
      district.search(getDistrictSearchKeyword(scope), (status: string, result: any) => {
        if (version !== this.scopeVersion || !this.map) return;
        const boundaries = status === 'complete'
          ? result?.districtList?.[0]?.boundaries
          : null;
        if (!Array.isArray(boundaries) || boundaries.length === 0) {
          this.resetView();
          return;
        }

        const overlays = boundaries.map((path: unknown) =>
          new AMap.Polygon(getDistrictBoundaryOptions(path, scope)),
        );
        this.boundaryOverlays = overlays;
        this.map.add(overlays);
        this.map.setFitView(this.getFitViewTargets(), false, [...FIT_VIEW_PADDING]);
      });
    });
  }

  private getFitViewTargets(): any[] {
    return this.boundaryOverlays.length > 0
      ? [...this.boundaryOverlays, ...this.markers]
      : this.markers;
  }

  onCitySelect(handler: (event: MapCitySelectEvent) => void): void {
    this.selectHandler = handler;
  }

  destroy(): void {
    this.cancelPendingMarkerSelect();
    this.markers = [];
    this.clearDistrictOverlays();
    if (this.map) {
      try {
        this.map.destroy();
      } finally {
        this.map = null;
      }
    }
    this.releaseCanvasReadbackPatch?.();
    this.releaseCanvasReadbackPatch = null;
    this.selectHandler = null;
    this.selectedCityCode = null;
    this.scope = { level: 'country' };
    this.scopeVersion += 1;
  }

  private scheduleMarkerSelect(eventBase: Omit<MapCitySelectEvent, 'action'>): void {
    this.cancelPendingMarkerSelect();
    this.markerClickTimer = setTimeout(() => {
      this.markerClickTimer = null;
      this.selectHandler?.({ ...eventBase, action: 'select' });
    }, MARKER_CLICK_DELAY);
  }

  private cancelPendingMarkerSelect(): void {
    if (!this.markerClickTimer) return;
    clearTimeout(this.markerClickTimer);
    this.markerClickTimer = null;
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
