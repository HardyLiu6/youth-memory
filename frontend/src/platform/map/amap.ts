import type {
  MapCityMarker,
  MapCitySelectEvent,
  MapLoadResult,
  MapMemberMarker,
  MapMemberSelectEvent,
  MapMarkerRenderOptions,
  MapRenderer,
  MapScope,
} from './types';
import { loadAmapSdk } from '@/platform/amap-loader';

/**
 * 高德地图 H5 实现（platform/map 适配层）
 *
 * 仅负责 H5 底图与城市标记渲染，不参与成员可见性、城市聚合或
 * 联系方式展示等业务裁决。业务层通过 MapRenderer 接口使用。
 *
 * SDK 加载与安全密钥配置统一由 platform/amap-loader 处理。
 */

/* eslint-disable @typescript-eslint/no-explicit-any */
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
const MEMBER_MARKER_Z_INDEX = 130;
const MARKER_CLICK_DELAY = 180;
const MEMBER_MARKER_CONTENT = '<div class="amap-member-pin" aria-hidden="true" style="width: 18px; height: 18px; background: #d65f4a; border: 2px solid #ffffff; border-radius: 50%; box-shadow: 0 0 0 4px rgba(214, 95, 74, 0.24);"></div>';

interface AmapMarkerInstance {
  on(event: 'click' | 'dblclick', handler: () => void): void;
}

let canvasContextPatchRefCount = 0;
let restoreCanvasContextPatch: (() => void) | null = null;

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

function buildMemberMarkerContent(): string {
  return MEMBER_MARKER_CONTENT;
}

export class AmapRenderer implements MapRenderer {
  private map: any = null;
  private markers: any[] = [];
  private memberMarkers: AmapMarkerInstance[] = [];
  private districtLayers: any[] = [];
  private boundaryOverlays: any[] = [];
  private selectHandler: ((event: MapCitySelectEvent) => void) | null = null;
  private memberSelectHandler: ((event: MapMemberSelectEvent) => void) | null = null;
  private memberMarkerGeneration = 0;
  private selectedCityCode: string | null = null;
  private scope: MapScope = { level: 'country' };
  private scopeVersion = 0;
  private releaseCanvasReadbackPatch: (() => void) | null = null;
  private markerClickTimer: ReturnType<typeof setTimeout> | null = null;

  async init(container: HTMLElement | string): Promise<void> {
    this.releaseCanvasReadbackPatch?.();
    this.releaseCanvasReadbackPatch = installCanvasReadbackPatch();
    try {
      const AMap = await loadAmapSdk();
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

  setMemberMarkers(markers: MapMemberMarker[]): void {
    const generation = ++this.memberMarkerGeneration;
    if (!this.map || !window.AMap) return;
    const AMap = window.AMap;
    this.memberMarkers.forEach((marker) => this.map.remove(marker));
    this.memberMarkers = markers.map((markerInput) => {
      const marker: AmapMarkerInstance = new AMap.Marker({
        position: [markerInput.longitude, markerInput.latitude],
        content: buildMemberMarkerContent(),
        offset: new AMap.Pixel(-10, -10),
        topWhenClick: true,
        zIndex: MEMBER_MARKER_Z_INDEX,
      });
      marker.on('click', () => {
        if (generation !== this.memberMarkerGeneration) return;
        this.memberSelectHandler?.({ memberId: markerInput.memberId });
      });
      return marker;
    });
    if (this.memberMarkers.length > 0) {
      this.map.add(this.memberMarkers);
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

  onMemberSelect(handler: (event: MapMemberSelectEvent) => void): void {
    this.memberSelectHandler = handler;
  }

  destroy(): void {
    this.cancelPendingMarkerSelect();
    this.memberMarkerGeneration += 1;
    if (this.map) {
      try {
        this.markers.forEach((marker) => this.map.remove(marker));
        this.memberMarkers.forEach((marker) => this.map.remove(marker));
        this.clearDistrictOverlays();
        this.map.destroy();
      } finally {
        this.map = null;
      }
    }
    this.markers = [];
    this.memberMarkers = [];
    this.releaseCanvasReadbackPatch?.();
    this.releaseCanvasReadbackPatch = null;
    this.selectHandler = null;
    this.memberSelectHandler = null;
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
