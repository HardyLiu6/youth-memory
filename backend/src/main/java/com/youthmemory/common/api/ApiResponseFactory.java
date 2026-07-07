package com.youthmemory.common.api;

import java.time.LocalDateTime;
import java.util.Objects;

/**
 * 统一响应体工厂，负责生成成功、失败和指定结果码的响应对象。
 *
 * @author LJD
 */
public final class ApiResponseFactory {

    private ApiResponseFactory() {
    }

    /**
     * 构造不携带业务数据的成功响应。
     *
     * @param <T> 响应数据类型
     * @return 成功响应
     */
    public static <T> ApiResponse<T> success() {
        return result(ApiResultCode.SUCCESS, null);
    }

    /**
     * 构造携带业务数据的成功响应。
     *
     * @param data 响应数据
     * @param <T> 响应数据类型
     * @return 成功响应
     */
    public static <T> ApiResponse<T> success(T data) {
        return result(ApiResultCode.SUCCESS, data);
    }

    /**
     * 构造使用自定义消息的成功响应。
     *
     * @param message 自定义成功消息
     * @param data 响应数据
     * @param <T> 响应数据类型
     * @return 成功响应
     */
    public static <T> ApiResponse<T> success(String message, T data) {
        return new ApiResponse<>(ApiResultCode.SUCCESS.getCode(), message, data, LocalDateTime.now());
    }

    /**
     * 基于业务结果码构造失败响应。
     *
     * @param resultCode 业务结果码
     * @param <T> 响应数据类型
     * @return 失败响应
     */
    public static <T> ApiResponse<T> error(ApiResultCode resultCode) {
        return result(resultCode, null);
    }

    /**
     * 基于业务结果码和自定义消息构造失败响应。
     *
     * @param resultCode 业务结果码
     * @param message 自定义错误消息
     * @param <T> 响应数据类型
     * @return 失败响应
     */
    public static <T> ApiResponse<T> error(ApiResultCode resultCode, String message) {
        ApiResultCode requiredCode = Objects.requireNonNull(resultCode, "resultCode must not be null");
        return new ApiResponse<>(requiredCode.getCode(), message, null, LocalDateTime.now());
    }

    /**
     * 基于业务结果码构造响应。
     *
     * @param resultCode 业务结果码
     * @param <T> 响应数据类型
     * @return 响应对象
     */
    public static <T> ApiResponse<T> result(ApiResultCode resultCode) {
        return result(resultCode, null);
    }

    /**
     * 基于业务结果码和数据构造响应。
     *
     * @param resultCode 业务结果码
     * @param data 响应数据
     * @param <T> 响应数据类型
     * @return 响应对象
     */
    public static <T> ApiResponse<T> result(ApiResultCode resultCode, T data) {
        ApiResultCode requiredCode = Objects.requireNonNull(resultCode, "resultCode must not be null");
        return new ApiResponse<>(
                requiredCode.getCode(),
                requiredCode.getMessage(),
                data,
                LocalDateTime.now());
    }

    /**
     * 基于自定义业务码、消息和数据构造失败响应。
     *
     * @param code 自定义业务码
     * @param message 自定义错误消息
     * @param data 响应数据
     * @param <T> 响应数据类型
     * @return 失败响应
     */
    public static <T> ApiResponse<T> error(int code, String message, T data) {
        return new ApiResponse<>(code, message, data, LocalDateTime.now());
    }
}
