import { defineStore } from 'pinia';
import { computed, getCurrentScope, onScopeDispose, ref } from 'vue';
import type { CurrentAccount, LoginPayload, RegisterPayload } from '@/types';
import { ApiError, authApi } from '@/api';
import {
  subscribeSessionInvalidation,
  type SessionInvalidationCode,
} from '@/modules/auth/session-events';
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
  const sessionFailureCode = ref<SessionInvalidationCode | null>(null);
  let sessionGeneration = 0;
  let candidateToken: string | null = null;

  const isLoggedIn = computed(() => Boolean(token.value) && !isTokenExpired());
  const isActive = computed(() => account.value?.accountStatus === 'ACTIVE');
  const isAdmin = computed(() => account.value?.role === 'ADMIN');

  class SessionSupersededError extends Error {
    constructor() {
      super('认证请求已被新的会话替代');
      this.name = 'SessionSupersededError';
    }
  }

  function invalidateSession(failureCode: SessionInvalidationCode | null = null): void {
    sessionGeneration++;
    candidateToken = null;
    sessionFailureCode.value = failureCode;
    token.value = null;
    account.value = null;
    clearToken();
  }

  const unsubscribeSessionInvalidation = subscribeSessionInvalidation((event) => {
    const persistedToken = getToken();
    if (event.token !== persistedToken && event.token !== candidateToken) return;
    invalidateSession(event.code);
  });
  if (getCurrentScope()) {
    onScopeDispose(unsubscribeSessionInvalidation);
  }

  async function login(payload: LoginPayload): Promise<void> {
    invalidateSession();
    const attemptGeneration = sessionGeneration;
    try {
      const response = await authApi.login(payload);
      if (attemptGeneration !== sessionGeneration) {
        throw new SessionSupersededError();
      }
      candidateToken = response.accessToken;
      setToken(response.accessToken, response.expiresAt);
      const nextAccount = await authApi.me();
      if (attemptGeneration !== sessionGeneration) {
        throw new SessionSupersededError();
      }
      token.value = response.accessToken;
      account.value = nextAccount;
      candidateToken = null;
    } catch (error) {
      if (attemptGeneration !== sessionGeneration) {
        throw error instanceof SessionSupersededError
          ? error
          : new SessionSupersededError();
      }
      invalidateSession();
      throw error;
    }
  }

  async function register(payload: RegisterPayload): Promise<void> {
    await authApi.register(payload);
  }

  async function fetchAccount(): Promise<void> {
    if (!token.value) return;
    const requestGeneration = sessionGeneration;
    const requestToken = token.value;
    try {
      const nextAccount = await authApi.me();
      if (requestGeneration !== sessionGeneration || requestToken !== token.value) return;
      account.value = nextAccount;
    } catch (error) {
      const invalidSessionError = error instanceof ApiError
        && (error.code === 40100 || error.code === 40301);
      if (requestGeneration !== sessionGeneration || requestToken !== token.value) {
        if (invalidSessionError) throw error;
        return;
      }
      if (invalidSessionError) {
        if (token.value || account.value) invalidateSession();
      }
      throw error;
    }
  }

  /** 清除可能过期的账号快照，但保留当前登录令牌。 */
  function clearAccountSnapshot(): void {
    sessionGeneration++;
    account.value = null;
  }

  /** 退出登录：仅清除客户端令牌（P0 不提供服务端登出） */
  function logout(): void {
    invalidateSession();
  }

  return {
    token,
    account,
    sessionFailureCode,
    isLoggedIn,
    isActive,
    isAdmin,
    login,
    register,
    fetchAccount,
    clearAccountSnapshot,
    logout,
  };
});
