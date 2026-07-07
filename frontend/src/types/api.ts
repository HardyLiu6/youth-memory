/**
 * 统一 API 响应模型与分页结构
 * 对应需求文档 §9.1 通用规则
 */

/** 统一响应码 */
export type ResponseCode =
  | 0
  | 40000
  | 40100
  | 40101
  | 40300
  | 40301
  | 40400
  | 40500
  | 40900
  | 42900
  | 50000
  | 'OK'
  | 'UNAUTHENTICATED'
  | 'FORBIDDEN'
  | 'ACCOUNT_PENDING'
  | 'ACCOUNT_DISABLED'
  | 'VALIDATION_ERROR'
  | 'RESOURCE_NOT_FOUND'
  | 'CONFLICT'
  | 'RATE_LIMITED';

/** 统一响应体 */
export interface ApiResponse<T = unknown> {
  code: ResponseCode;
  message: string;
  data: T;
}

/** 分页数据 */
export interface PageData<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
}

/** 分页请求参数（page 从 1 开始，pageSize 默认 20、最大 50） */
export interface PageParams {
  page?: number;
  pageSize?: number;
}
