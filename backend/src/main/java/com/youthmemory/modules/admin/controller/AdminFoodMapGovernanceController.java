package com.youthmemory.modules.admin.controller;

import com.youthmemory.common.api.ApiResponse;
import com.youthmemory.common.api.ApiResponseFactory;
import com.youthmemory.common.api.PageResponse;
import com.youthmemory.modules.admin.dto.AdminFoodMapActionRequest;
import com.youthmemory.modules.admin.service.AdminFoodMapGovernanceService;
import com.youthmemory.modules.foodmap.dto.FoodMapGovernanceProfileResponse;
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
 * 后台蹭饭地图治理 HTTP 控制器。
 *
 * @author LJD
 */
@RestController
@RequestMapping("/api/v1/admin/food-map-profiles")
public class AdminFoodMapGovernanceController {
    private final AdminFoodMapGovernanceService service;

    /**
     * 创建后台地图治理控制器。
     *
     * @param service 后台地图治理服务
     * @author LJD
     */
    public AdminFoodMapGovernanceController(AdminFoodMapGovernanceService service) {
        this.service = service;
    }

    /**
     * 分页查询地图治理资料。
     *
     * @param jwt 当前认证 JWT
     * @param moderationStatus 治理状态筛选
     * @param page 页码
     * @param pageSize 每页数量
     * @return 安全治理资料分页
     * @author LJD
     */
    @GetMapping
    public ApiResponse<PageResponse<FoodMapGovernanceProfileResponse>> list(
            @AuthenticationPrincipal Jwt jwt,
            @RequestParam(required = false) String moderationStatus,
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "20") int pageSize) {
        return ApiResponseFactory.success(service.listProfiles(
                UUID.fromString(jwt.getSubject()), moderationStatus, page, pageSize));
    }

    /**
     * 治理路径指定的地图资料。
     *
     * @param jwt 当前认证 JWT
     * @param profileId 地图资料主键
     * @param request 治理动作请求
     * @param servletRequest HTTP 请求
     * @return 成功响应
     * @author LJD
     */
    @PatchMapping("/{profileId}")
    public ApiResponse<Void> patch(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID profileId,
            @Valid @RequestBody AdminFoodMapActionRequest request, HttpServletRequest servletRequest) {
        service.patchProfile(UUID.fromString(jwt.getSubject()), profileId, request, servletRequest.getRemoteAddr());
        return ApiResponseFactory.success();
    }

    /**
     * 治理请求体指定的地图资料。
     *
     * @param jwt 当前认证 JWT
     * @param request 治理动作请求
     * @param servletRequest HTTP 请求
     * @return 成功响应
     * @author LJD
     */
    @PatchMapping
    public ApiResponse<Void> patch(@AuthenticationPrincipal Jwt jwt,
            @Valid @RequestBody AdminFoodMapActionRequest request, HttpServletRequest servletRequest) {
        service.patchProfile(UUID.fromString(jwt.getSubject()), request, servletRequest.getRemoteAddr());
        return ApiResponseFactory.success();
    }
}
