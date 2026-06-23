/**
 * 用户资料与同学录类型
 * 对应需求文档 §5.2 个人资料与同学录、§8.2/§8.3 数据模型
 */

/** 联系方式类型 */
export type ContactType = 'WECHAT' | 'EMAIL';

/** 联系方式（与登录邮箱分离） */
export interface UserContact {
  id: string;
  contactType: ContactType;
  /** 仅当 visibleToActiveUsers 为 true 且查看者为 ACTIVE 时后端才返回 */
  value: string;
  visibleToActiveUsers: boolean;
}

/** 我的完整资料（GET /users/me） */
export interface MyProfile {
  userId: string;
  nickname?: string;
  realName?: string;
  className?: string;
  major?: string;
  currentCityCode?: string;
  currentStatus?: string;
  bio?: string;
  avatarAssetId?: string;
  /** 是否出现在同学录 */
  directoryVisible: boolean;
  showRealName: boolean;
  showAvatar: boolean;
  contacts: UserContact[];
}

/** 同学录卡片（经隐私过滤，字段按调用方权限缺省） */
export interface DirectoryUser {
  userId: string;
  nickname?: string;
  realName?: string;
  avatarUrl?: string;
  currentCityCode?: string;
  currentStatus?: string;
  bio?: string;
}

/** 更新我的资料 */
export type UpdateMyProfilePayload = Partial<
  Pick<
    MyProfile,
    | 'nickname'
    | 'realName'
    | 'className'
    | 'major'
    | 'currentCityCode'
    | 'currentStatus'
    | 'bio'
    | 'directoryVisible'
    | 'showRealName'
    | 'showAvatar'
  >
>;
