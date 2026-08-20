import { http } from './request';
import {
  parseCardStyleResponse,
  parseMyProfileResponse,
  parsePublicUserProfileResponse,
} from './response-contracts';
import type {
  ContactRevealResponse,
  ContactType,
  DirectoryUser,
  MediaUploadResponse,
  PageData,
  PageParams,
  UpdateCardStylePayload,
  UpdateMyProfilePayload,
  UserContact,
  UserContactInput,
} from '@/types';

/** 用户资料与同学录 API（/api/v1/users/*） */
export const userApi = {
  /** 获取我的完整资料与隐私开关 */
  async getMyProfile() {
    return parseMyProfileResponse(await http.get<unknown>('/users/me'));
  },
  /** 更新我的资料和展示设置 */
  async updateMyProfile(payload: UpdateMyProfilePayload) {
    return parseMyProfileResponse(await http.put<unknown>('/users/me', payload));
  },
  /** 完整替换我的联系方式，响应仅包含脱敏值 */
  updateContacts(contacts: UserContactInput[]) {
    return http.put<UserContact[]>('/users/me/contacts', { contacts });
  },
  /** 上传或替换当前用户头像 */
  uploadAvatar(filePath: string) {
    return http.upload<MediaUploadResponse>('/users/me/avatar', filePath);
  },
  /** 完整替换服务端名片样式；背景资源只能保留当前绑定，不能由此接口指定。 */
  async updateCardStyle(payload: UpdateCardStylePayload) {
    return parseCardStyleResponse(await http.put<unknown>('/users/me/card-style', payload));
  },
  /** 上传、净化并原子替换当前用户的私有名片背景。 */
  async uploadCardBackground(filePath: string) {
    return parseCardStyleResponse(await http.upload<unknown>('/users/me/card-background', filePath));
  },
  /** 申请删除当前账号 */
  requestDeletion() {
    return http.post<void>('/users/me/deletion-request');
  },
  /** 同学录分页查询 */
  listDirectory(
    params: PageParams & {
      keyword?: string;
      cityCode?: string;
      currentStatus?: string;
      className?: string;
      graduationYear?: number;
    },
  ) {
    return http.get<PageData<DirectoryUser>>('/users', {
      page: params.page,
      pageSize: params.pageSize,
      keyword: params.keyword,
      cityCode: params.cityCode,
      currentStatus: params.currentStatus,
      className: params.className,
      graduationYear: params.graduationYear,
    });
  },
  /** 经隐私过滤的用户详情 */
  async getDetail(userId: string) {
    return parsePublicUserProfileResponse(
      await http.get<unknown>(`/users/${encodeURIComponent(userId)}`),
    );
  },
  /** 查看目标用户某联系方式的明文 */
  revealContact(userId: string, contactType: ContactType) {
    return http.post<ContactRevealResponse>(
      `/users/${encodeURIComponent(userId)}/contacts/reveal`,
      { contactType },
    );
  },
};
