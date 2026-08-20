import { http } from './request';
import { parseMediaAccessUrlResponse } from './response-contracts';

/** 私有媒体访问授权 API（/api/v1/media/*） */
export const mediaApi = {
  /** 获取指定媒体资源的短时访问链接 */
  async getAccessUrl(assetId: string) {
    return parseMediaAccessUrlResponse(
      await http.get<unknown>(`/media/${encodeURIComponent(assetId)}/access-url`),
    );
  },
};
