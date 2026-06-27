import { http } from './request';
import type {
  ContactRevealResponse,
  ContactType,
  DirectoryUser,
  MyProfile,
  PageData,
  PageParams,
  UpdateMyProfilePayload,
} from '@/types';

/** 用户资料与同学录 API（/api/v1/users/*） */
export const userApi = {
  /** 获取我的完整资料与隐私开关 */
  getMyProfile() {
    return http.get<MyProfile>('/users/me');
  },
  /** 更新我的资料和展示设置 */
  updateMyProfile(payload: UpdateMyProfilePayload) {
    return http.put<MyProfile>('/users/me', payload);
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
  getDetail(userId: string) {
    return http.get<DirectoryUser>(`/users/${userId}`);
  },
  /** 查看目标用户某联系方式的明文 */
  revealContact(userId: string, contactType: ContactType) {
    return http.post<ContactRevealResponse>(
      `/users/${userId}/contacts/reveal`,
      { contactType },
    );
  },
};
