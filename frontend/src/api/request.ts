import type { ApiErrorCode, ApiResponseData, ResponseCode } from '@/types';
import { publishSessionInvalidation } from '@/modules/auth/session-events';
import { clearToken, getToken } from '@/utils';

const BASE_URL = import.meta.env.VITE_API_BASE_URL || '/api/v1';

/** 默认请求超时时间（毫秒），防止请求挂起导致资源泄露 */
const DEFAULT_TIMEOUT = 30000;

/** 响应结构不可信时使用固定文案，避免回显网关或内部服务信息 */
const SAFE_RESPONSE_ERROR_MESSAGE = '响应异常，请稍后重试';

/** 业务错误：携带后端语义码与 HTTP 状态码 */
export class ApiError extends Error {
  code: ApiErrorCode;
  statusCode: number;
  constructor(code: ApiErrorCode, message: string, statusCode: number) {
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
    case 400:
      return 40000;
    case 401:
      return 40100;
    case 403:
      return 40300;
    case 404:
      return 40400;
    case 405:
      return 40500;
    case 409:
      return 40900;
    case 429:
      return 42900;
    default:
      return 50000;
  }
}

const RESPONSE_CODES: readonly ResponseCode[] = [
  0,
  40000,
  40100,
  40101,
  40300,
  40301,
  40400,
  40500,
  40900,
  42900,
  50000,
];

function isResponseCode(value: unknown): value is ResponseCode {
  return typeof value === 'number' && RESPONSE_CODES.includes(value as ResponseCode);
}

interface ValidatedApiResponse {
  code: ResponseCode;
  message: string;
  data: unknown;
  timestamp: string;
}

function validateResponse(body: unknown): ValidatedApiResponse | null {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return null;
  }

  const candidate = body as Record<string, unknown>;
  if (
    !isResponseCode(candidate.code)
    || typeof candidate.message !== 'string'
    || candidate.message.length === 0
    || typeof candidate.timestamp !== 'string'
    || candidate.timestamp.length === 0
    || !Object.prototype.hasOwnProperty.call(candidate, 'data')
    || candidate.data === undefined
  ) {
    return null;
  }

  return {
    code: candidate.code,
    message: candidate.message,
    data: candidate.data,
    timestamp: candidate.timestamp,
  };
}

function handleResponse<Data>(
  statusCode: number,
  body: unknown,
  hasAuthorization: boolean,
  resolve: (data: Data) => void,
  reject: (reason: ApiError) => void,
): void {
  const response = validateResponse(body);
  const invalidationCode = statusCode === 401
    ? 40100
    : response?.code === 40100 || response?.code === 40301
      ? response.code
      : null;
  if (hasAuthorization && invalidationCode) {
    clearToken();
    publishSessionInvalidation(invalidationCode);
  }

  if (!response) {
    reject(new ApiError(
      mapStatusToCode(statusCode),
      SAFE_RESPONSE_ERROR_MESSAGE,
      statusCode,
    ));
    return;
  }

  if (statusCode >= 200 && statusCode < 300 && response.code === 0) {
    resolve(response.data as Data);
    return;
  }

  reject(new ApiError(response.code, response.message, statusCode));
}

function request<T>(options: RequestOptions): Promise<ApiResponseData<T>> {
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
  const hasAuthorization = Boolean(header.Authorization);

  return new Promise<ApiResponseData<T>>((resolve, reject) => {
    uni.request({
      url: `${BASE_URL}${buildUrl(url, params)}`,
      // uni.request 类型枚举未包含 PATCH，H5 底层支持，此处放宽断言
      method: method as UniApp.RequestOptions['method'],
      data: data as AnyObject,
      header,
      timeout: DEFAULT_TIMEOUT,
      success: (res) => {
        handleResponse<ApiResponseData<T>>(
          res.statusCode,
          res.data,
          hasAuthorization,
          resolve,
          reject,
        );
      },
      fail: () => {
        // 不直接暴露底层 errMsg，防止泄露内部地址或系统信息
        reject(new ApiError('NETWORK_ERROR', '网络异常，请稍后重试', 0));
      },
    });
  });
}

function upload<T>(
  url: string,
  filePath: string,
  name = 'file',
  formData?: Record<string, string | number | boolean>,
): Promise<ApiResponseData<T>> {
  const header: Record<string, string> = {};
  const token = getToken();
  if (token) {
    header.Authorization = `Bearer ${token}`;
  }
  const hasAuthorization = Boolean(header.Authorization);

  return new Promise<ApiResponseData<T>>((resolve, reject) => {
    uni.uploadFile({
      url: `${BASE_URL}${url}`,
      filePath,
      name,
      formData,
      header,
      timeout: DEFAULT_TIMEOUT,
      success: (res) => {
        let body: unknown;
        try {
          body = JSON.parse(res.data) as unknown;
        } catch {
          body = undefined;
        }
        handleResponse<ApiResponseData<T>>(
          res.statusCode,
          body,
          hasAuthorization,
          resolve,
          reject,
        );
      },
      fail: () => {
        // 上传失败同样只返回稳定文案，不回显 errMsg、文件路径或请求地址
        reject(new ApiError('NETWORK_ERROR', '网络异常，请稍后重试', 0));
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
  upload,
};
