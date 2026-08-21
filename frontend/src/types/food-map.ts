/**
 * 蹭饭地图类型
 * 对应需求文档 §5.3 蹭饭地图、§8.5/§8.6 数据模型
 */

import type { UserContact } from './user';

/** 约饭状态 */
export type AvailabilityStatus =
  | 'OPEN_TO_MEET'
  | 'LIMITED_AVAILABILITY'
  | 'PASSING_BY';

/** 食物标签（预设） */
export type FoodTag =
  | 'COFFEE'
  | 'MILK_TEA'
  | 'HOT_POT'
  | 'BBQ'
  | 'CANTEEN_MEMORY'
  | 'CITY_WALK'
  | 'WEEKEND_MEAL'
  | 'OTHER';

/** 地图资料管理员治理状态（与用户 visible 分离） */
export type ModerationStatus = 'NORMAL' | 'HIDDEN';

/** 地址暴露精度 */
export type LocationPrecision = 'CITY' | 'DISTRICT' | 'PRECISE';

/** 城市目录项 */
export interface CityCatalogItem {
  cityCode: string;
  cityName: string;
  provinceName: string;
  provinceAdcode: string;
  cityAdcode: string;
  longitude: number;
  latitude: number;
}

/** 区县目录项（GET /cities/{cityCode}/districts） */
export interface DistrictCatalogItem {
  cityCode: string;
  cityName: string;
  districtCode: string;
  districtName: string;
}

/** 城市聚合统计 */
export interface CityAggregation {
  cityCode: string;
  cityName: string;
  provinceName: string;
  provinceAdcode?: string;
  cityAdcode?: string;
  longitude: number;
  latitude: number;
  visibleMemberCount: number;
  /** OPEN_TO_MEET 或 LIMITED_AVAILABILITY 的可见成员数 */
  openToMeetCount: number;
  /** 标签包含 COFFEE 的可见成员数 */
  coffeeCount: number;
}

/** 我的地图资料（GET /food-map/me） */
export interface MyFoodMapProfile {
  cityCode: string | null;
  districtCode: string | null;
  locationLat: number | null;
  locationLng: number | null;
  locationText: string | null;
  locationPrecision: LocationPrecision;
  availabilityStatus: AvailabilityStatus | null;
  foodTags: FoodTag[];
  message: string | null;
  visible: boolean;
  moderationStatus: ModerationStatus;
  privacyPolicyVersion: string | null;
  privacyConfirmedAt: string | null;
  updatedAt: string | null;
}

/** 地图成员卡片（经隐私过滤） */
export interface FoodMapMember {
  userId: string;
  nickname: string | null;
  realName: string | null;
  avatarAssetId: string | null;
  cityCode: string;
  districtCode: string | null;
  /** 根据 owner 的 location_precision 返回：CITY 只返回 cityCode，DISTRICT 返回 locationText 到区级，PRECISE 返回经纬度 */
  locationLat: number | null;
  locationLng: number | null;
  locationText: string | null;
  availabilityStatus: AvailabilityStatus;
  foodTags: FoodTag[];
  message: string | null;
  /** 联系方式返回脱敏值，查看明文需单独请求 */
  contacts: UserContact[];
  updatedAt: string;
}

/** 目标成员公开蹭饭资料，不包含真实姓名或联系方式。 */
export interface PublicFoodMapProfile {
  userId: string;
  nickname: string | null;
  avatarAssetId: string | null;
  cityCode: string;
  districtCode: string | null;
  locationPrecision: LocationPrecision;
  locationLat: number | null;
  locationLng: number | null;
  locationText: string | null;
  availabilityStatus: AvailabilityStatus;
  foodTags: FoodTag[];
  message: string | null;
  updatedAt: string;
}

/** 地图选项：状态/标签/当前隐私文案版本 */
export interface FoodMapOptions {
  availabilityStatuses: AvailabilityStatus[];
  foodTags: FoodTag[];
  privacyPolicyVersion: string;
  privacyPolicyText: string;
}

/** 更新我的地图资料 */
export interface UpdateFoodMapProfilePayload {
  cityCode: string;
  districtCode?: string | null;
  locationLat?: number | null;
  locationLng?: number | null;
  markerLabel?: string | null;
  locationPrecision?: LocationPrecision;
  availabilityStatus: AvailabilityStatus;
  foodTags: FoodTag[];
  message?: string;
  visible: boolean;
  /** visible 由 false 改 true 或隐私版本变更时必须携带 */
  privacyPolicyVersion?: string;
}

/** 专用关闭展示请求；开启仍必须使用完整更新并确认当前隐私协议。 */
export interface UpdateFoodMapVisibilityPayload {
  visible: false;
}
