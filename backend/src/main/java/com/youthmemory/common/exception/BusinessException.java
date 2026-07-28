package com.youthmemory.common.exception;

import com.youthmemory.common.api.ApiResultCode;
import java.util.Objects;
import org.springframework.http.HttpStatus;
import org.springframework.lang.NonNull;

/**
 * 业务异常，携带统一响应码和对应 HTTP 状态。
 *
 * @author LJD
 */
public class BusinessException extends RuntimeException {

    private static final long serialVersionUID = 1L;

    private final ApiResultCode resultCode;
    private final HttpStatus httpStatus;

    /**
     * 使用结果码默认消息创建业务异常。
     *
     * @param resultCode 业务结果码
     */
    public BusinessException(ApiResultCode resultCode) {
        this(resultCode, resultCode.getMessage());
    }

    /**
     * 使用结果码和自定义消息创建业务异常。
     *
     * @param resultCode 业务结果码
     * @param message 自定义错误消息
     */
    public BusinessException(ApiResultCode resultCode, String message) {
        super(message);
        ApiResultCode requiredCode = Objects.requireNonNull(resultCode, "resultCode must not be null");
        this.resultCode = requiredCode;
        this.httpStatus = requiredCode.getHttpStatus();
    }

    /**
     * 使用结果码、HTTP 状态和自定义消息创建业务异常。
     *
     * @param resultCode 业务结果码
     * @param httpStatus HTTP 状态
     * @param message 自定义错误消息
     */
    public BusinessException(ApiResultCode resultCode, HttpStatus httpStatus, String message) {
        super(message);
        this.resultCode = Objects.requireNonNull(resultCode, "resultCode must not be null");
        this.httpStatus = Objects.requireNonNull(httpStatus, "httpStatus must not be null");
    }

    /**
     * 获取业务结果码。
     *
     * @return 业务结果码
     */
    public ApiResultCode getResultCode() {
        return resultCode;
    }

    /**
     * 获取响应使用的 HTTP 状态。
     *
     * @return HTTP 状态
     */
    public @NonNull HttpStatus getHttpStatus() {
        return Objects.requireNonNull(httpStatus, "httpStatus must not be null");
    }
}
