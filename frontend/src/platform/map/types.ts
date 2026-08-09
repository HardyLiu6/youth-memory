/**
 * 地图渲染适配接口
 *
 * 业务层只依赖此接口，不耦合特定地图 SDK。
 * 输入仅为城市中心点与聚合统计，输出为城市选择事件。
 * 地图加载失败时由调用方切换城市列表，不影响业务流程。
 */

/** 地图标记层级：全国视图用省级标记，省/市视图用城市标记 */
export type MapMarkerLevel = 'province' | 'city';

/** 地图标记动作：单击只选中，双击进入下一级 */
export type MapMarkerAction = 'select' | 'drill';

/** 地图标记输入：行政区中心点与聚合统计 */
export interface MapCityMarker {
  cityCode: string;
  cityName: string;
  markerLevel?: MapMarkerLevel;
  provinceName?: string;
  provinceAdcode?: string;
  cityAdcode?: string;
  longitude: number;
  latitude: number;
  visibleMemberCount: number;
  openToMeetCount: number;
}

/** 地图标记渲染选项 */
export interface MapMarkerRenderOptions {
  /** 是否在更新标记后自动适配视野；单击选择时应关闭 */
  fitView?: boolean;
}

/** 地图行政区展示层级 */
export type MapScope =
  | { level: 'country' }
  | { level: 'province'; name: string; adcode: string }
  | { level: 'city'; name: string; adcode: string; provinceAdcode?: string };

/** 地图标记选择事件 */
export interface MapCitySelectEvent {
  cityCode: string;
  cityName?: string;
  level?: MapMarkerLevel;
  action?: MapMarkerAction;
  provinceName?: string;
  provinceAdcode?: string;
  cityAdcode?: string;
}

/** 成员精确位置标记输入；仅用于后端已授权返回的 PRECISE 投影。 */
export interface MapMemberMarker {
  memberId: string;
  longitude: number;
  latitude: number;
}

/** 成员标记选择事件；不得携带成员资料或联系方式。 */
export interface MapMemberSelectEvent {
  memberId: string;
}

/** 地图渲染器适配接口 */
export interface MapRenderer {
  /** 初始化地图容器 */
  init(container: HTMLElement | string): Promise<void>;
  /** 设置地图标记 */
  setMarkers(markers: MapCityMarker[], options?: MapMarkerRenderOptions): void;
  /** 设置当前选中标记，用于渲染高亮标记 */
  setSelectedCity(cityCode: string | null): void;
  /** 设置当前行政区展示层级，用于行政区高亮和视野聚焦 */
  setScope(scope: MapScope): void;
  /** 按层级缩放地图，正数放大、负数缩小 */
  zoom(delta: number): void;
  /** 重置地图视野到当前标记范围或初始全国视野 */
  resetView(): void;
  /** 注册地图标记选择回调 */
  onCitySelect(handler: (event: MapCitySelectEvent) => void): void;
  /** 设置成员精确位置标记 */
  setMemberMarkers(markers: MapMemberMarker[]): void;
  /** 注册成员标记选择回调 */
  onMemberSelect(handler: (event: MapMemberSelectEvent) => void): void;
  /** 销毁地图实例 */
  destroy(): void;
}

/** 地图加载结果，用于决定是否回退城市列表 */
export type MapLoadResult = 'ok' | 'unavailable';
