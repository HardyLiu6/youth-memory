package com.youthmemory.common.api;

import org.springframework.http.HttpStatus;

/**
 * 后端统一业务响应码定义，同时维护业务码与 HTTP 状态的默认映射。
 *
 * @author LJD
 */
public enum ApiResultCode {
    SUCCESS(0, "成功", HttpStatus.OK),
    BAD_REQUEST(40000, "请求参数错误", HttpStatus.BAD_REQUEST),
    UNAUTHORIZED(40100, "未登录或令牌无效", HttpStatus.UNAUTHORIZED),
    INVALID_CREDENTIALS(40101, "邮箱或密码错误", HttpStatus.UNAUTHORIZED),
    FORBIDDEN(40300, "无访问权限", HttpStatus.FORBIDDEN),
    ACCOUNT_NOT_ACTIVE(40301, "账号不可用", HttpStatus.FORBIDDEN),
    NOT_FOUND(40400, "资源不存在", HttpStatus.NOT_FOUND),
    METHOD_NOT_ALLOWED(40500, "请求方法不支持", HttpStatus.METHOD_NOT_ALLOWED),
    CONFLICT(40900, "资源状态冲突", HttpStatus.CONFLICT),
    TOO_MANY_REQUESTS(42900, "请求过于频繁", HttpStatus.TOO_MANY_REQUESTS),
    INTERNAL_ERROR(50000, "系统繁忙，请稍后再试", HttpStatus.INTERNAL_SERVER_ERROR);

    private final int code;
    private final String message;
    private final HttpStatus httpStatus;

    ApiResultCode(int code, String message, HttpStatus httpStatus) {
        this.code = code;
        this.message = message;
        this.httpStatus = httpStatus;
    }

    /**
     * 获取业务响应码。
     *
     * @return 业务响应码
     */
    public int getCode() {
        return code;
    }

    /**
     * 获取默认响应消息。
     *
     * @return 默认响应消息
     */
    public String getMessage() {
        return message;
    }

    /**
     * 获取默认 HTTP 状态。
     *
     * @return HTTP 状态
     */
    public HttpStatus getHttpStatus() {
        return httpStatus;
    }

    /**
     * 将 Spring MVC 错误状态转换为统一业务响应码。
     *
     * @param status HTTP 状态
     * @return 对应业务响应码，无法识别时返回系统错误码
     */
    public static ApiResultCode fromHttpStatus(HttpStatus status) {
        if (status == null) {
            return INTERNAL_ERROR;
        }
        return switch (status) {
            case BAD_REQUEST -> BAD_REQUEST;
            case UNAUTHORIZED -> UNAUTHORIZED;
            case FORBIDDEN -> FORBIDDEN;
            case NOT_FOUND -> NOT_FOUND;
            case METHOD_NOT_ALLOWED -> METHOD_NOT_ALLOWED;
            case CONFLICT -> CONFLICT;
            case TOO_MANY_REQUESTS -> TOO_MANY_REQUESTS;
            default -> INTERNAL_ERROR;
        };
    }
}
