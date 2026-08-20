import { http } from './request';
import { parsePublicFoodMapProfileResponse } from './response-contracts';
import type {
  CityAggregation,
  CityCatalogItem,
  DistrictCatalogItem,
  FoodMapMember,
  FoodMapOptions,
  MyFoodMapProfile,
  PageData,
  PageParams,
  UpdateFoodMapProfilePayload,
  UpdateFoodMapVisibilityPayload,
} from '@/types';

/** 蹭饭地图 API（/api/v1/food-map/*、/api/v1/cities） */
export const foodMapApi = {
  /** 获取启用城市目录 */
  listCities() {
    return http.get<CityCatalogItem[]>('/cities');
  },
  /** 获取指定启用城市的受控区县目录 */
  async listDistricts(cityCode: string) {
    const normalizedCityCode = cityCode.trim();
    if (!/^\d{6}$/u.test(normalizedCityCode)) {
      throw new Error('城市编码必须为 6 位数字');
    }
    return http.get<DistrictCatalogItem[]>(
      `/cities/${encodeURIComponent(normalizedCityCode)}/districts`,
    );
  },
  /** 城市聚合；支持状态、标签过滤 */
  listCityAggregations(params: { status?: string; tag?: string }) {
    return http.get<CityAggregation[]>('/food-map/cities', params);
  },
  /** 按城市查询成员；cityCode 必填 */
  listMembers(
    cityCode: string,
    params: PageParams & {
      keyword?: string
      status?: string
      tag?: string
      excludeSelf?: boolean
    },
  ) {
    return http.get<PageData<FoodMapMember>>('/food-map/members', {
      cityCode,
      ...params,
    });
  },
  /** 我的地图资料，含管理员隐藏提示 */
  getMyProfile() {
    return http.get<MyFoodMapProfile>('/food-map/me');
  },
  /** 获取目标成员当前仍公开的蹭饭资料。 */
  async getPublicMember(userId: string) {
    return parsePublicFoodMapProfileResponse(
      await http.get<unknown>(`/food-map/members/${encodeURIComponent(userId)}`),
    );
  },
  /** 创建或完整更新我的地图资料 */
  updateMyProfile(payload: UpdateFoodMapProfilePayload) {
    return http.put<MyFoodMapProfile>('/food-map/me', payload);
  },
  /** 仅关闭展示，不重发或覆盖地图资料字段 */
  updateMyVisibility(visible: UpdateFoodMapVisibilityPayload['visible']) {
    return http.patch<MyFoodMapProfile>('/food-map/me/visibility', { visible });
  },
  /** 状态、标签、当前隐私文案版本 */
  getOptions() {
    return http.get<FoodMapOptions>('/food-map/options');
  },
};
