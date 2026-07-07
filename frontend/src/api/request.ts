import type { ApiResponse, ResponseCode } from '@/types';
import { clearToken, getToken } from '@/utils';

const BASE_URL = import.meta.env.VITE_API_BASE_URL || '/api/v1';

/** 默认请求超时时间（毫秒），防止请求挂起导致资源泄露 */
const DEFAULT_TIMEOUT = 30000;

/** 业务错误：携带后端语义码与 HTTP 状态码 */
export class ApiError extends Error {
  code: ResponseCode;
  statusCode: number;
  constructor(code: ResponseCode, message: string, statusCode: number) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.statusCode = statusCode;
  }
}

interface RequestOptions {
  url: string;
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  data?: unknown;
  params?: Record<string, unknown>;
  /** 是否携带鉴权头，默认 true */
  auth?: boolean;
}

function buildUrl(url: string, params?: Record<string, unknown>): string {
  if (!params) return url;
  const search = Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(
      ([k, v]) =>
        `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`,
    )
    .join('&');
  return search ? `${url}?${search}` : url;
}

function mapStatusToCode(status: number): ResponseCode {
  switch (status) {
    case 401:
      return 'UNAUTHENTICATED';
    case 403:
      return 'FORBIDDEN';
    case 404:
      return 'RESOURCE_NOT_FOUND';
    case 409:
      return 'CONFLICT';
    case 429:
      return 'RATE_LIMITED';
    default:
      return 'VALIDATION_ERROR';
  }
}

function request<T>(options: RequestOptions): Promise<T> {
  const { url, method = 'GET', data, params, auth = true } = options;
  const header: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (auth) {
    const token = getToken();
    if (token) {
      header['Authorization'] = `Bearer ${token}`;
    }
  }

  return new Promise<T>((resolve, reject) => {
    uni.request({
      url: `${BASE_URL}${buildUrl(url, params)}`,
      // uni.request 类型枚举未包含 PATCH，H5 底层支持，此处放宽断言
      method: method as UniApp.RequestOptions['method'],
      data: data as AnyObject,
      header,
      timeout: DEFAULT_TIMEOUT,
      success: (res) => {
        const body = res.data as ApiResponse<T>;
        const statusCode = res.statusCode;
        if (statusCode >= 200 && statusCode < 300) {
          if (body.code === 'OK' || body.code === 0) {
            resolve(body.data);
            return;
          }
          reject(new ApiError(body.code, body.message, statusCode));
          return;
        }
        // 401：令牌失效，清除本地令牌，由调用方引导登录
        if (statusCode === 401) {
          clearToken();
        }
        const code = body?.code ?? mapStatusToCode(statusCode);
        reject(new ApiError(code, body?.message ?? '请求失败', statusCode));
      },
      fail: (err) => {
        // 不直接暴露底层 errMsg，防止泄露内部地址或系统信息
        reject(
          new ApiError('RATE_LIMITED', '网络异常，请稍后重试', 0),
        );
      },
    });
  });
}

export const http = {
  get<T>(url: string, params?: Record<string, unknown>, auth = true) {
    return request<T>({ url, method: 'GET', params, auth });
  },
  post<T>(url: string, data?: unknown, auth = true) {
    return request<T>({ url, method: 'POST', data, auth });
  },
  put<T>(url: string, data?: unknown, auth = true) {
    return request<T>({ url, method: 'PUT', data, auth });
  },
  patch<T>(url: string, data?: unknown, auth = true) {
    return request<T>({ url, method: 'PATCH', data, auth });
  },
  delete<T>(url: string, auth = true) {
    return request<T>({ url, method: 'DELETE', auth });
  },
};
