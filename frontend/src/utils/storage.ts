/**
 * 本地存储封装：仅管理访问令牌，敏感数据不落盘
 */

const TOKEN_KEY = 'ym_access_token';
const TOKEN_EXPIRES_AT_KEY = 'ym_token_expires_at';

export function getToken(): string | null {
  try {
    return uni.getStorageSync(TOKEN_KEY) || null;
  } catch {
    return null;
  }
}

export function setToken(token: string, expiresAt?: string): void {
  uni.setStorageSync(TOKEN_KEY, token);
  if (expiresAt) {
    uni.setStorageSync(TOKEN_EXPIRES_AT_KEY, expiresAt);
  }
}

export function clearToken(): void {
  uni.removeStorageSync(TOKEN_KEY);
  uni.removeStorageSync(TOKEN_EXPIRES_AT_KEY);
}

/** 令牌是否已过期 */
export function isTokenExpired(): boolean {
  const expiresAt = uni.getStorageSync(TOKEN_EXPIRES_AT_KEY);
  if (!expiresAt) return false;
  return Date.now() >= new Date(expiresAt as string).getTime();
}
