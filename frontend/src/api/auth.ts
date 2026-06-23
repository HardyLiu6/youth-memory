import { http } from './request';
import type {
  CurrentAccount,
  LoginPayload,
  LoginResult,
  RegisterPayload,
} from '@/types';

/** 认证相关 API（/api/v1/auth/*） */
export const authApi = {
  /** 注册为待审核用户 */
  register(payload: RegisterPayload) {
    return http.post<void>('/auth/register', payload, false);
  },
  /** 登录并返回短期访问令牌 */
  login(payload: LoginPayload) {
    return http.post<LoginResult>('/auth/login', payload, false);
  },
  /** 当前账号状态、角色与可用能力 */
  me() {
    return http.get<CurrentAccount>('/auth/me');
  },
  /** REJECTED 用户更新资料后重新提交审核 */
  reapply(payload: Partial<RegisterPayload>) {
    return http.post<void>('/auth/reapply', payload);
  },
};
