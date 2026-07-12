package com.youthmemory.modules.admin.controller;

import com.youthmemory.common.api.ApiResponse;
import com.youthmemory.common.api.ApiResponseFactory;
import com.youthmemory.common.api.PageResponse;
import com.youthmemory.modules.admin.dto.AdminInviteCodeCreateRequest;
import com.youthmemory.modules.admin.dto.AdminInviteCodeCreateResponse;
import com.youthmemory.modules.admin.dto.AdminInviteCodeDisableRequest;
import com.youthmemory.modules.admin.dto.AdminInviteCodeResponse;
import com.youthmemory.modules.admin.service.AdminInviteCodeService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import java.util.UUID;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * 后台邀请码专属控制器。
 *
 * @author LJD
 */
@RestController
@RequestMapping("/api/v1/admin/invite-codes")
public class AdminInviteCodeController {

    private final AdminInviteCodeService adminInviteCodeService;

    /**
     * 创建后台邀请码控制器。
     *
     * @param adminInviteCodeService 后台邀请码服务
     * @author LJD
     */
    public AdminInviteCodeController(AdminInviteCodeService adminInviteCodeService) {
        this.adminInviteCodeService = adminInviteCodeService;
    }

    /**
     * 分页查询邀请码。
     *
     * @param jwt 当前认证 JWT
     * @param disabled 禁用状态筛选
     * @param page 页码
     * @param pageSize 每页数量
     * @return 邀请码分页
     * @author LJD
     */
    @GetMapping
    public ApiResponse<PageResponse<AdminInviteCodeResponse>> list(
            @AuthenticationPrincipal Jwt jwt,
            @RequestParam(required = false) Boolean disabled,
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "20") int pageSize) {
        return ApiResponseFactory.success(adminInviteCodeService.list(
                currentUserId(jwt), disabled, page, pageSize));
    }

    /**
     * 创建邀请码并一次性返回明文。
     *
     * @param jwt 当前认证 JWT
     * @param request 创建请求
     * @param servletRequest HTTP 请求
     * @return 创建结果
     * @author LJD
     */
    @PostMapping
    public ApiResponse<AdminInviteCodeCreateResponse> create(
            @AuthenticationPrincipal Jwt jwt,
            @Valid @RequestBody AdminInviteCodeCreateRequest request,
            HttpServletRequest servletRequest) {
        return ApiResponseFactory.success(adminInviteCodeService.create(
                currentUserId(jwt), request, servletRequest.getRemoteAddr()));
    }

    /**
     * 禁用路径指定的邀请码。
     *
     * @param jwt 当前认证 JWT
     * @param inviteId 邀请码主键
     * @param request 禁用请求
     * @param servletRequest HTTP 请求
     * @return 成功响应
     * @author LJD
     */
    @PatchMapping("/{inviteId}")
    public ApiResponse<Void> disable(
            @AuthenticationPrincipal Jwt jwt,
            @PathVariable UUID inviteId,
            @Valid @RequestBody AdminInviteCodeDisableRequest request,
            HttpServletRequest servletRequest) {
        adminInviteCodeService.disable(
                currentUserId(jwt), inviteId, request, servletRequest.getRemoteAddr());
        return ApiResponseFactory.success();
    }

    /**
     * 使用请求体目标 ID 禁用邀请码。
     *
     * @param jwt 当前认证 JWT
     * @param request 禁用请求
     * @param servletRequest HTTP 请求
     * @return 成功响应
     * @author LJD
     */
    @PatchMapping
    public ApiResponse<Void> disable(
            @AuthenticationPrincipal Jwt jwt,
            @Valid @RequestBody AdminInviteCodeDisableRequest request,
            HttpServletRequest servletRequest) {
        adminInviteCodeService.disable(currentUserId(jwt), request, servletRequest.getRemoteAddr());
        return ApiResponseFactory.success();
    }

    private static UUID currentUserId(Jwt jwt) {
        return UUID.fromString(jwt.getSubject());
    }
}
