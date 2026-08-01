package com.youthmemory.modules.activity.controller;

import com.youthmemory.common.api.ApiResponse;
import com.youthmemory.common.api.ApiResponseFactory;
import com.youthmemory.common.api.PageResponse;
import com.youthmemory.modules.activity.dto.MemberActivity;
import com.youthmemory.modules.activity.service.MemberActivityService;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import java.util.UUID;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * 可信成员动态 HTTP 接口。
 *
 * @author LJD
 */
@RestController
@Validated
@RequestMapping("/api/v1/activities")
public class MemberActivityController {

    private final MemberActivityService service;

    /** @param service 成员动态服务 @author LJD */
    public MemberActivityController(MemberActivityService service) {
        this.service = service;
    }

    /**
     * 读取当前仍可见的可信成员动态。
     *
     * @param jwt 已认证用户令牌
     * @param page 页码
     * @param pageSize 每页数量
     * @return 成员动态分页
     * @author LJD
     */
    @GetMapping
    public ApiResponse<PageResponse<MemberActivity>> list(
            @AuthenticationPrincipal Jwt jwt,
            @RequestParam(defaultValue = "1") @Min(1) @Max(10000) int page,
            @RequestParam(defaultValue = "4") @Min(1) @Max(50) int pageSize) {
        return ApiResponseFactory.success(service.list(UUID.fromString(jwt.getSubject()), page, pageSize));
    }
}
