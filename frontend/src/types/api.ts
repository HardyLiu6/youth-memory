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
  | 50000;

/** 仅由客户端传输层产生、不会冒充后端业务码的错误码 */
export type ClientErrorCode = 'NETWORK_ERROR';

/** API 调用可能返回的后端响应码或客户端传输错误码 */
export type ApiErrorCode = ResponseCode | ClientErrorCode;

/** 无返回值接口在 JSON 响应中的 data 固定为 null */
export type ApiResponseData<T> = T extends void ? null : T;

/** 统一响应体 */
export interface ApiResponse<T = unknown> {
  code: ResponseCode;
  message: string;
  data: ApiResponseData<T>;
  timestamp: string;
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
