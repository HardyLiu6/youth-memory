package com.youthmemory.modules.admin.controller;

import com.youthmemory.common.api.ApiResponse;
import com.youthmemory.common.api.ApiResponseFactory;
import com.youthmemory.common.api.PageResponse;
import com.youthmemory.modules.admin.dto.AdminMediaActionRequest;
import com.youthmemory.modules.admin.service.AdminMediaGovernanceService;
import com.youthmemory.modules.media.dto.MediaGovernanceAssetResponse;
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
 * 后台媒体治理 HTTP 控制器。
 *
 * @author LJD
 */
@RestController
@RequestMapping("/api/v1/admin/media-assets")
public class AdminMediaGovernanceController {
    private final AdminMediaGovernanceService service;

    /**
     * 创建后台媒体治理控制器。
     *
     * @param service 后台媒体治理服务
     * @author LJD
     */
    public AdminMediaGovernanceController(AdminMediaGovernanceService service) {
        this.service = service;
    }

    /**
     * 分页查询媒体资源。
     *
     * @param jwt 当前认证 JWT
     * @param status 状态筛选
     * @param purpose 用途筛选
     * @param page 页码
     * @param pageSize 每页数量
     * @return 安全媒体分页
     * @author LJD
     */
    @GetMapping
    public ApiResponse<PageResponse<MediaGovernanceAssetResponse>> list(
            @AuthenticationPrincipal Jwt jwt,
            @RequestParam(required = false) String status,
            @RequestParam(required = false) String purpose,
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "20") int pageSize) {
        return ApiResponseFactory.success(service.list(
                currentUserId(jwt), status, purpose, page, pageSize));
    }

    /**
     * 删除路径指定媒体。
     *
     * @param jwt 当前认证 JWT
     * @param assetId 媒体主键
     * @param request 动作请求
     * @param servletRequest HTTP 请求
     * @return 成功响应
     * @author LJD
     */
    @PatchMapping("/{assetId}")
    public ApiResponse<Void> delete(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID assetId,
            @Valid @RequestBody AdminMediaActionRequest request, HttpServletRequest servletRequest) {
        service.delete(currentUserId(jwt), assetId, request, servletRequest.getRemoteAddr());
        return ApiResponseFactory.success();
    }

    /**
     * 删除请求体指定媒体。
     *
     * @param jwt 当前认证 JWT
     * @param request 动作请求
     * @param servletRequest HTTP 请求
     * @return 成功响应
     * @author LJD
     */
    @PatchMapping
    public ApiResponse<Void> delete(@AuthenticationPrincipal Jwt jwt,
            @Valid @RequestBody AdminMediaActionRequest request, HttpServletRequest servletRequest) {
        service.delete(currentUserId(jwt), request, servletRequest.getRemoteAddr());
        return ApiResponseFactory.success();
    }

    private static UUID currentUserId(Jwt jwt) {
        return UUID.fromString(jwt.getSubject());
    }
}
