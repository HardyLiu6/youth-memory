import { defineStore } from 'pinia';
import { computed, ref } from 'vue';
import type { CurrentAccount, LoginPayload, RegisterPayload } from '@/types';
import { ApiError, authApi } from '@/api';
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
  const storedToken = getToken();
  const expired = Boolean(storedToken) && isTokenExpired();
  if (expired) {
    clearToken();
  }

  const token = ref<string | null>(expired ? null : storedToken);
  const account = ref<CurrentAccount | null>(null);

  const isLoggedIn = computed(() => Boolean(token.value) && !isTokenExpired());
  const isActive = computed(() => account.value?.accountStatus === 'ACTIVE');
  const isAdmin = computed(() => account.value?.role === 'ADMIN');

  async function login(payload: LoginPayload): Promise<void> {
    logout();
    try {
      const response = await authApi.login(payload);
      setToken(response.accessToken, response.expiresAt);
      const nextAccount = await authApi.me();
      token.value = response.accessToken;
      account.value = nextAccount;
    } catch (error) {
      logout();
      throw error;
    }
  }

  async function register(payload: RegisterPayload): Promise<void> {
    await authApi.register(payload);
  }

  async function fetchAccount(): Promise<void> {
    if (!token.value) return;
    try {
      account.value = await authApi.me();
    } catch (error) {
      if (error instanceof ApiError && (error.code === 40100 || error.code === 40301)) {
        logout();
      }
      throw error;
    }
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
