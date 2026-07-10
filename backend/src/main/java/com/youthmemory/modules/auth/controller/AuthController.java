package com.youthmemory.modules.auth.controller;

import com.youthmemory.common.api.ApiResponse;
import com.youthmemory.common.api.ApiResponseFactory;
import com.youthmemory.modules.auth.dto.CurrentAccountResponse;
import com.youthmemory.modules.auth.dto.LoginRequest;
import com.youthmemory.modules.auth.dto.LoginResponse;
import com.youthmemory.modules.auth.dto.RegisterRequest;
import com.youthmemory.modules.auth.dto.ReapplyRequest;
import com.youthmemory.modules.auth.dto.SendVerifyCodeRequest;
import com.youthmemory.modules.auth.service.AuthService;
import com.youthmemory.modules.auth.service.RegistrationService;
import jakarta.servlet.http.HttpServletRequest;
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
 * 认证接口控制器，提供登录、当前账号查询、注册申请和重新提交审核能力。
 *
 * @author LJD
 */
@RestController
@RequestMapping("/api/v1/auth")
public class AuthController {

    private final AuthService authService;
    private final RegistrationService registrationService;

    /**
     * 创建认证接口控制器。
     *
     * @param authService 认证服务
     * @param registrationService 注册服务
     * @author LJD
     */
    public AuthController(AuthService authService, RegistrationService registrationService) {
        this.authService = authService;
        this.registrationService = registrationService;
    }

    /**
     * 发送注册邮箱验证码。响应不暴露邮箱是否已注册。
     *
     * @param request 发送验证码请求
     * @param servletRequest HTTP 请求
     * @return 成功响应
     * @author LJD
     */
    @PostMapping("/send-verify-code")
    public ApiResponse<Void> sendVerifyCode(
            @Valid @RequestBody SendVerifyCodeRequest request,
            HttpServletRequest servletRequest) {
        registrationService.sendVerifyCode(request, servletRequest.getRemoteAddr());
        return ApiResponseFactory.success();
    }

    /**
     * 提交邀请码注册申请，成功后账号进入待审核状态。
     *
     * @param request 注册请求
     * @return 成功响应
     * @author LJD
     */
    @PostMapping("/register")
    public ApiResponse<Void> register(@Valid @RequestBody RegisterRequest request) {
        registrationService.register(request);
        return ApiResponseFactory.success();
    }

    /**
     * 当前被拒账号重新提交审核资料。
     *
     * @param jwt 当前认证 JWT
     * @param request 重新提交审核请求
     * @return 成功响应
     * @author LJD
     */
    @PostMapping("/reapply")
    public ApiResponse<Void> reapply(
            @AuthenticationPrincipal Jwt jwt,
            @Valid @RequestBody ReapplyRequest request) {
        registrationService.reapply(UUID.fromString(jwt.getSubject()), request);
        return ApiResponseFactory.success();
    }

    /**
     * 使用邮箱和密码登录并签发访问令牌。
     *
     * @param request 登录请求
     * @return 登录响应
     * @author LJD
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
     * @author LJD
     */
    @GetMapping("/me")
    public ApiResponse<CurrentAccountResponse> me(@AuthenticationPrincipal Jwt jwt) {
        return ApiResponseFactory.success(authService.currentAccount(UUID.fromString(jwt.getSubject())));
    }
}
