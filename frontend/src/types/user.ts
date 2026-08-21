/**
 * 用户资料与同学录类型
 * 对应需求文档 §5.2 个人资料与同学录、§8.2/§8.3/§8.4 数据模型
 */

/** 联系方式类型 */
export type ContactType =
  | 'WECHAT'
  | 'QQ'
  | 'PHONE'
  | 'EMAIL'
  | 'WEIBO'
  | 'XIAOHONGSHU'
  | 'DOUYIN'
  | 'OTHER';

/** 个人当前状态（受控枚举，区别于蹭饭状态） */
export type CurrentStatus =
  | 'WORKING'
  | 'POSTGRADUATE'
  | 'POSTGRADUATE_PREP'
  | 'OVERSEAS'
  | 'FREELANCE'
  | 'JOB_SEEKING'
  | 'OTHER';

/** 服务端支持的名片背景。值与后端枚举严格一致。 */
export type CardBackground =
  | 'GRAIN'
  | 'FILMSTRIP'
  | 'CONTOUR'
  | 'BLUEPRINT'
  | 'CAMPUS'
  | 'WARM'
  | 'CUSTOM';

/** 服务端支持的名片强调色。值与后端枚举严格一致。 */
export type CardAccent = 'DEFAULT' | 'FILM' | 'BLUE' | 'GREEN';

/** 服务端支持的头像形状。值与后端枚举严格一致。 */
export type CardAvatarShape = 'CIRCLE' | 'SQUIRCLE';

/** 服务端权威名片样式。自定义背景资源只可由专用上传接口绑定。 */
export interface CardStyle {
  background: CardBackground;
  backgroundAssetId: string | null;
  accent: CardAccent;
  avatarShape: CardAvatarShape;
  showAvatar: boolean;
  showRealNameBadge: boolean;
  showBio: boolean;
  showCity: boolean;
  showGraduationYear: boolean;
  showClassName: boolean;
  showCurrentStatus: boolean;
}

/** 完整替换名片受控字段的请求；媒体资源主键不属于该契约。 */
export interface UpdateCardStylePayload {
  background: CardBackground;
  accent: CardAccent;
  avatarShape: CardAvatarShape;
  showAvatar: boolean;
  showRealNameBadge: boolean;
  showBio: boolean;
  showCity: boolean;
  showGraduationYear: boolean;
  showClassName: boolean;
  showCurrentStatus: boolean;
}

/** 联系方式（与登录邮箱分离） */
export interface UserContact {
  type: ContactType;
  /** 默认返回脱敏值（如 lin_****_2026）；查看明文需调用 POST /users/{id}/contacts/reveal */
  maskedValue: string;
  visibleToActiveUsers: boolean;
}

/** 联系方式完整替换请求中的单条明文输入 */
export interface UserContactInput {
  type: ContactType;
  value: string;
  visibleToActiveUsers: boolean;
}

/** 我的完整资料（GET /users/me） */
export interface MyProfile {
  nickname: string | null;
  realName: string;
  className: string | null;
  major: string | null;
  graduationYear: number | null;
  currentCityCode: string | null;
  currentStatus: CurrentStatus | null;
  bio: string | null;
  avatarAssetId: string | null;
  /** 是否出现在同学录 */
  directoryVisible: boolean;
  showRealName: boolean;
  showAvatar: boolean;
  contacts: UserContact[];
  cardStyle: CardStyle;
}

/** 同学录卡片（经隐私过滤，字段按调用方权限缺省） */
export interface DirectoryUser {
  userId: string;
  nickname: string | null;
  realName: string | null;
  className: string | null;
  major: string | null;
  graduationYear: number | null;
  currentCityCode: string | null;
  currentStatus: CurrentStatus | null;
  bio: string | null;
  avatarAssetId: string | null;
  /** 联系方式返回脱敏值，查看明文需单独请求 */
  contacts: UserContact[];
}

/** 单个成员公开主页资料；区别于不携带名片样式的同学录列表项。 */
export interface PublicUserProfile extends DirectoryUser {
  cardStyle: CardStyle;
}

/** 同学录查询参数 */
export interface DirectoryQuery {
  keyword?: string;
  cityCode?: string;
  currentStatus?: CurrentStatus;
  className?: string;
  graduationYear?: number;
  page?: number;
  pageSize?: number;
}

/** 完整更新我的资料；所有后端白名单字段随 PUT 一并提交 */
export interface UpdateMyProfilePayload {
  nickname: string | null;
  realName: string;
  className: string | null;
  major: string | null;
  graduationYear: number | null;
  currentCityCode: string | null;
  currentStatus: CurrentStatus | null;
  bio: string | null;
  directoryVisible: boolean;
  showRealName: boolean;
  showAvatar: boolean;
}

/** 联系方式明文查看响应（POST /users/{id}/contacts/reveal） */
export interface ContactRevealResponse {
  contactType: ContactType;
  /** 明文值，前端展示 60 秒后需恢复脱敏 */
  value: string;
  /** 后端建议的明文展示时长 */
  displaySeconds: number;
}
