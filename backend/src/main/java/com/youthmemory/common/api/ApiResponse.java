package com.youthmemory.common.api;

import io.swagger.v3.oas.annotations.media.Schema;
import java.time.LocalDateTime;

/**
 * 后端接口统一响应体。
 *
 * @param code 业务响应码
 * @param message 响应消息
 * @param data 响应数据
 * @param timestamp 响应生成时间
 * @param <T> 响应数据类型
 * @author LJD
 */
public record ApiResponse<T>(
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED) int code,
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED) String message,
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED, nullable = true) T data,
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED) LocalDateTime timestamp) {
}
