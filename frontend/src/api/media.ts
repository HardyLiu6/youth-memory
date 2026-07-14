import { http } from './request';
import type { MediaAccessUrlResponse } from '@/types';

/** 私有媒体访问授权 API（/api/v1/media/*） */
export const mediaApi = {
  /** 获取指定媒体资源的短时访问链接 */
  getAccessUrl(assetId: string) {
    return http.get<MediaAccessUrlResponse>(
      `/media/${encodeURIComponent(assetId)}/access-url`,
    );
  },
};
