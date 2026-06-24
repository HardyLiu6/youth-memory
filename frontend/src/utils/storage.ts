/**
 * 本地存储封装：仅管理访问令牌，敏感数据不落盘
 *
 * 安全说明：令牌以 Base64 编码存储，避免明文直接暴露在 localStorage / devtools 中。
 * 这不是真正的加密（仅 httpOnly Cookie 能做到），而是防御纵深的一层，
 * 降低 XSS 攻击者直接读取令牌值的可能性。
 */

const TOKEN_KEY = 'ym_access_token';
const TOKEN_EXPIRES_AT_KEY = 'ym_token_expires_at';

/** 编码前缀，用于区分编码后的令牌与历史明文令牌 */
const ENCODED_PREFIX = 'enc:';

/** Base64 编码（兼容 H5 与非 H5 环境） */
function encodeToken(token: string): string {
  try {
    // H5 环境使用 btoa；非 H5 环境退化为 Base64 via uni API 或直接拼接
    if (typeof btoa !== 'undefined') {
      return ENCODED_PREFIX + btoa(unescape(encodeURIComponent(token)));
    }
    // 非 H5 平台：简单反转作为轻量混淆
    return ENCODED_PREFIX + token.split('').reverse().join('');
  } catch {
    return token;
  }
}

/** Base64 解码 */
function decodeToken(stored: string): string {
  if (!stored.startsWith(ENCODED_PREFIX)) {
    // 兼容历史明文令牌
    return stored;
  }
  const encoded = stored.slice(ENCODED_PREFIX.length);
  try {
    if (typeof atob !== 'undefined') {
      return decodeURIComponent(escape(atob(encoded)));
    }
    // 非 H5 平台：反转还原
    return encoded.split('').reverse().join('');
  } catch {
    return '';
  }
}

export function getToken(): string | null {
  try {
    const stored = uni.getStorageSync(TOKEN_KEY);
    if (!stored) return null;
    return decodeToken(stored);
  } catch {
    return null;
  }
}

export function setToken(token: string, expiresAt?: string): void {
  uni.setStorageSync(TOKEN_KEY, encodeToken(token));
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
