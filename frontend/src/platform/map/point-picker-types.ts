import type { AddressCascadeValue } from '@/components/ym-address-cascade/address-data'

/** 地图中心点经受控逆地理编码后可提交的候选位置。 */
export interface MapPointCandidate {
  longitude: number
  latitude: number
  address: AddressCascadeValue
}

/** 地图中心点微调方向。 */
export type MapPointNudgeDirection = 'up' | 'down' | 'left' | 'right'

/**
 * 手动地图选点适配接口。
 *
 * 适配层只维护地图和受控地址确认，不负责候选保留、页面交互或权限裁决。
 */
export interface MapPointPicker {
  init(container: HTMLElement | string, center: [number, number]): Promise<void>
  setExpectedAddress(value: Pick<AddressCascadeValue, 'cityCode' | 'districtCode'>): void
  setInteractionEnabled(enabled: boolean): void
  onCenterChange(handler: () => void): void
  nudge(direction: MapPointNudgeDirection): void
  confirmCenter(): Promise<MapPointCandidate>
  destroy(): void
}
