/**
 * 认证相关类型
 * 对应需求文档 §4.1 角色与账号状态、§5.1 注册审核登录
 */

/** 账号角色 */
export type Role = 'USER' | 'ADMIN';

/** 账号状态 */
export type AccountStatus =
  | 'PENDING'
  | 'ACTIVE'
  | 'REJECTED'
  | 'DISABLED'
  | 'DELETED';

/** 登录响应：短期 JWT 访问令牌 */
export interface LoginResult {
  accessToken: string;
  expiresAt: string;
}

/** 当前账号信息（GET /auth/me） */
export interface CurrentAccount {
  userId: string;
  role: Role;
  accountStatus: AccountStatus;
  /** REJECTED 时的原因摘要 */
  rejectionReason?: string;
  /** 当前账号可用能力清单，供前端控制入口展示 */
  capabilities: string[];
}

/** 注册请求 */
export interface RegisterPayload {
  realName: string;
  nickname?: string;
  email: string;
  password: string;
  inviteCode: string;
  className?: string;
  major?: string;
}

/** 登录请求 */
export interface LoginPayload {
  email: string;
  password: string;
}
