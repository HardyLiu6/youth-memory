/** P0 媒体用途 */
export type MediaPurpose = 'AVATAR' | 'SITE_IMAGE' | 'PROFILE_CARD_BACKGROUND';

/** 上传成功后的安全媒体元数据，不包含对象 Key 或访问链接 */
export interface MediaUploadResponse {
  id: string;
  purpose: MediaPurpose;
  contentType: string;
  sizeBytes: number;
  width: number;
  height: number;
}

/** 经后端授权的私有媒体短时访问链接 */
export interface MediaAccessUrlResponse {
  url: string;
  expiresInSeconds: number;
}
