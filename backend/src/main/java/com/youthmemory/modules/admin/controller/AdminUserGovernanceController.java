package com.youthmemory.modules.admin.controller;

import com.youthmemory.common.api.ApiResponse;
import com.youthmemory.common.api.ApiResponseFactory;
import com.youthmemory.common.api.PageResponse;
import com.youthmemory.modules.admin.dto.AdminAuditLogResponse;
import com.youthmemory.modules.admin.dto.AdminUserActionRequest;
import com.youthmemory.modules.admin.dto.AdminUserResponse;
import com.youthmemory.modules.admin.service.AdminUserGovernanceService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import java.util.UUID;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * 后台用户治理控制器，提供账号审核、状态治理和审计日志查询接口。
 *
 * @author LJD
 */
@RestController
@RequestMapping("/api/v1/admin")
public class AdminUserGovernanceController {

    private final AdminUserGovernanceService adminUserGovernanceService;

    /**
     * 创建后台用户治理控制器。
     *
     * @param adminUserGovernanceService 后台用户治理服务
     * @author LJD
     */
    public AdminUserGovernanceController(AdminUserGovernanceService adminUserGovernanceService) {
        this.adminUserGovernanceService = adminUserGovernanceService;
    }

    /**
     * 分页查询后台用户治理列表。
     *
     * @param jwt 当前认证 JWT
     * @param status 账号状态筛选
     * @param page 当前页码
     * @param pageSize 每页数量
     * @return 后台用户分页响应
     * @author LJD
     */
    @GetMapping("/users")
    public ApiResponse<PageResponse<AdminUserResponse>> listUsers(
            @AuthenticationPrincipal Jwt jwt,
            @RequestParam(required = false) String status,
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "20") int pageSize) {
        return ApiResponseFactory.success(adminUserGovernanceService.listUsers(
                currentUserId(jwt), status, page, pageSize));
    }

    /**
     * 查询单个后台用户治理详情。
     *
     * @param jwt 当前认证 JWT
     * @param userId 目标用户主键
     * @return 后台用户治理详情
     * @author LJD
     */
    @GetMapping("/users/{userId}")
    public ApiResponse<AdminUserResponse> getUser(
            @AuthenticationPrincipal Jwt jwt,
            @PathVariable UUID userId) {
        return ApiResponseFactory.success(adminUserGovernanceService.getUser(currentUserId(jwt), userId));
    }

    /**
     * 对路径指定的用户执行治理动作。
     *
     * @param jwt 当前认证 JWT
     * @param userId 目标用户主键
     * @param request 治理动作请求
     * @param servletRequest HTTP 请求
     * @return 成功响应
     * @author LJD
     */
    @PatchMapping("/users/{userId}")
    public ApiResponse<Void> patchUser(
            @AuthenticationPrincipal Jwt jwt,
            @PathVariable UUID userId,
            @Valid @RequestBody AdminUserActionRequest request,
            HttpServletRequest servletRequest) {
        adminUserGovernanceService.patchUser(
                currentUserId(jwt), userId, request, servletRequest.getRemoteAddr());
        return ApiResponseFactory.success();
    }

    /**
     * 使用请求体中的用户主键执行兼容治理动作。
     *
     * @param jwt 当前认证 JWT
     * @param request 治理动作请求
     * @param servletRequest HTTP 请求
     * @return 成功响应
     * @author LJD
     */
    @PatchMapping("/users")
    public ApiResponse<Void> patchUser(
            @AuthenticationPrincipal Jwt jwt,
            @Valid @RequestBody AdminUserActionRequest request,
            HttpServletRequest servletRequest) {
        adminUserGovernanceService.patchUser(
                currentUserId(jwt), request, servletRequest.getRemoteAddr());
        return ApiResponseFactory.success();
    }

    /**
     * 分页查询不含敏感元数据的管理员审计日志。
     *
     * @param jwt 当前认证 JWT
     * @param targetType 目标类型筛选
     * @param targetId 目标主键筛选
     * @param action 操作动作筛选
     * @param page 当前页码
     * @param pageSize 每页数量
     * @return 审计日志分页响应
     * @author LJD
     */
    @GetMapping("/audit-logs")
    public ApiResponse<PageResponse<AdminAuditLogResponse>> listAuditLogs(
            @AuthenticationPrincipal Jwt jwt,
            @RequestParam(required = false) String targetType,
            @RequestParam(required = false) String targetId,
            @RequestParam(required = false) String action,
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "20") int pageSize) {
        return ApiResponseFactory.success(adminUserGovernanceService.listAuditLogs(
                currentUserId(jwt), targetType, targetId, action, page, pageSize));
    }

    private static UUID currentUserId(Jwt jwt) {
        return UUID.fromString(jwt.getSubject());
    }
}
