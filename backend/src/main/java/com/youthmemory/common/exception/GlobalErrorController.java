package com.youthmemory.common.exception;

import com.youthmemory.common.api.ApiResponse;
import com.youthmemory.common.api.ApiResponseFactory;
import com.youthmemory.common.api.ApiResultCode;
import jakarta.servlet.RequestDispatcher;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.boot.web.servlet.error.ErrorController;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.lang.NonNull;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * 兜底错误控制器，将容器转发到 {@code /error} 的错误转换为统一响应体。
 *
 * @author LJD
 */
@RestController
@RequestMapping("${server.error.path:${error.path:/error}}")
public class GlobalErrorController implements ErrorController {

    /**
     * 处理 Spring Boot 默认错误路径。
     *
     * @param request 当前 HTTP 请求
     * @return 统一错误响应
     */
    @RequestMapping
    public ResponseEntity<ApiResponse<Void>> error(HttpServletRequest request) {
        HttpStatus status = resolveStatus(request);
        ApiResultCode resultCode = ApiResultCode.fromHttpStatus(status);
        return ResponseEntity.status(status).body(ApiResponseFactory.error(resultCode));
    }

    private static @NonNull HttpStatus resolveStatus(HttpServletRequest request) {
        Object statusCode = request.getAttribute(RequestDispatcher.ERROR_STATUS_CODE);
        if (statusCode instanceof Integer code) {
            HttpStatus status = HttpStatus.resolve(code);
            if (status != null) {
                return status;
            }
        }
        return HttpStatus.INTERNAL_SERVER_ERROR;
    }
}
