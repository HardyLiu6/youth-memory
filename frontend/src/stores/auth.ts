import { defineStore } from 'pinia';
import { computed, ref } from 'vue';
import type { CurrentAccount, LoginPayload, RegisterPayload } from '@/types';
import { authApi } from '@/api';
import {
  clearToken,
  getToken,
  isTokenExpired,
  setToken,
} from '@/utils';

/**
 * 认证状态：持有访问令牌与当前账号信息
 * 仅做客户端展示控制，权限裁决在后端
 */
export const useAuthStore = defineStore('auth', () => {
  const token = ref<string | null>(getToken());
  const account = ref<CurrentAccount | null>(null);

  const isLoggedIn = computed(() => !!token.value && !isTokenExpired());
  const isActive = computed(() => account.value?.accountStatus === 'ACTIVE');
  const isAdmin = computed(() => account.value?.role === 'ADMIN');

  async function login(payload: LoginPayload): Promise<void> {
    const res = await authApi.login(payload);
    token.value = res.accessToken;
    setToken(res.accessToken, res.expiresAt);
    await fetchAccount();
  }

  async function register(payload: RegisterPayload): Promise<void> {
    await authApi.register(payload);
  }

  async function fetchAccount(): Promise<void> {
    if (!token.value) return;
    account.value = await authApi.me();
  }

  /** 退出登录：仅清除客户端令牌（P0 不提供服务端登出） */
  function logout(): void {
    token.value = null;
    account.value = null;
    clearToken();
  }

  return {
    token,
    account,
    isLoggedIn,
    isActive,
    isAdmin,
    login,
    register,
    fetchAccount,
    logout,
  };
});
