/**
 * 地图渲染适配接口
 *
 * 业务层只依赖此接口，不耦合特定地图 SDK。
 * 输入仅为城市中心点与聚合统计，输出为城市选择事件。
 * 地图加载失败时由调用方切换城市列表，不影响业务流程。
 */

/** 地图标记输入：城市中心点与聚合统计 */
export interface MapCityMarker {
  cityCode: string;
  cityName: string;
  longitude: number;
  latitude: number;
  visibleMemberCount: number;
  openToMeetCount: number;
}

/** 城市选择事件 */
export interface MapCitySelectEvent {
  cityCode: string;
}

/** 地图渲染器适配接口 */
export interface MapRenderer {
  /** 初始化地图容器 */
  init(container: HTMLElement | string): Promise<void>;
  /** 设置城市标记 */
  setMarkers(markers: MapCityMarker[]): void;
  /** 注册城市选择回调 */
  onCitySelect(handler: (event: MapCitySelectEvent) => void): void;
  /** 销毁地图实例 */
  destroy(): void;
}

/** 地图加载结果，用于决定是否回退城市列表 */
export type MapLoadResult = 'ok' | 'unavailable';
