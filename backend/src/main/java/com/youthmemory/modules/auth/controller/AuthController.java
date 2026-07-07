package com.youthmemory.modules.auth.controller;

import com.youthmemory.common.api.ApiResponse;
import com.youthmemory.common.api.ApiResponseFactory;
import com.youthmemory.modules.auth.dto.CurrentAccountResponse;
import com.youthmemory.modules.auth.dto.LoginRequest;
import com.youthmemory.modules.auth.dto.LoginResponse;
import com.youthmemory.modules.auth.service.AuthService;
import jakarta.validation.Valid;
import java.util.UUID;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * 认证接口控制器，提供登录和当前账号查询能力。
 *
 * @author LJD
 */
@RestController
@RequestMapping("/api/v1/auth")
public class AuthController {

    private final AuthService authService;

    public AuthController(AuthService authService) {
        this.authService = authService;
    }

    /**
     * 使用邮箱和密码登录并签发访问令牌。
     *
     * @param request 登录请求
     * @return 登录响应
     */
    @PostMapping("/login")
    public ApiResponse<LoginResponse> login(@Valid @RequestBody LoginRequest request) {
        return ApiResponseFactory.success(authService.login(request));
    }

    /**
     * 获取当前访问令牌对应的账号信息。
     *
     * @param jwt 当前认证 JWT
     * @return 当前账号信息
     */
    @GetMapping("/me")
    public ApiResponse<CurrentAccountResponse> me(@AuthenticationPrincipal Jwt jwt) {
        return ApiResponseFactory.success(authService.currentAccount(UUID.fromString(jwt.getSubject())));
    }
}
