package com.youthmemory.modules.foodmap.controller;

import com.youthmemory.common.api.ApiResponse;
import com.youthmemory.common.api.ApiResponseFactory;
import com.youthmemory.common.api.PageResponse;
import com.youthmemory.modules.foodmap.dto.CityAggregationResponse;
import com.youthmemory.modules.foodmap.dto.CityCatalogResponse;
import com.youthmemory.modules.foodmap.dto.FoodMapMemberResponse;
import com.youthmemory.modules.foodmap.dto.FoodMapOptionsResponse;
import com.youthmemory.modules.foodmap.dto.MyFoodMapProfileResponse;
import com.youthmemory.modules.foodmap.dto.UpdateFoodMapProfileRequest;
import jakarta.validation.Valid;
import com.youthmemory.modules.foodmap.service.AvailabilityStatus;
import com.youthmemory.modules.foodmap.service.FoodMapService;
import com.youthmemory.modules.foodmap.service.FoodTag;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import java.util.List;
import java.util.UUID;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RestController;
import com.youthmemory.modules.foodmap.config.FoodMapProperties;

/**
 * 蹭饭地图只读 HTTP 接口。
 *
 * @author LJD
 */
@RestController
@Validated
@EnableConfigurationProperties(FoodMapProperties.class)
@RequestMapping("/api/v1")
public class FoodMapController {
    private final FoodMapService service;

    /** @param service 地图应用服务 @author LJD */
    public FoodMapController(FoodMapService service) { this.service = service; }

    /** @param jwt 已认证令牌 @return 启用城市目录 */
    @GetMapping("/cities")
    public ApiResponse<List<CityCatalogResponse>> cities(@AuthenticationPrincipal Jwt jwt) {
        return ApiResponseFactory.success(service.listCities(userId(jwt)));
    }

    /** @param jwt 已认证令牌 @param status 状态筛选 @param tag 标签筛选
     * @return 仅城市级统计 */
    @GetMapping("/food-map/cities")
    public ApiResponse<List<CityAggregationResponse>> aggregations(@AuthenticationPrincipal Jwt jwt,
            @RequestParam(required = false) AvailabilityStatus status,
            @RequestParam(required = false) FoodTag tag) {
        return ApiResponseFactory.success(service.aggregate(userId(jwt), status, tag));
    }

    /** @param jwt 已认证令牌 @param cityCode 必填受控城市 @param keyword 安全展示名关键字
     * @param status 状态筛选 @param tag 标签筛选 @param page 页码 @param pageSize 每页数
     * @return 经字段和位置精度过滤的成员页 */
    @GetMapping("/food-map/members")
    public ApiResponse<PageResponse<FoodMapMemberResponse>> members(@AuthenticationPrincipal Jwt jwt,
            @RequestParam @NotBlank String cityCode, @RequestParam(required = false) String keyword,
            @RequestParam(required = false) AvailabilityStatus status,
            @RequestParam(required = false) FoodTag tag,
            @RequestParam(defaultValue = "1") @Min(1) @Max(10000) int page,
            @RequestParam(defaultValue = "20") @Min(1) @Max(50) int pageSize) {
        return ApiResponseFactory.success(service.members(userId(jwt), cityCode, keyword, status, tag, page, pageSize));
    }

    /** @param jwt 已认证令牌 @return 状态、标签和当前隐私协议 */
    @GetMapping("/food-map/options")
    public ApiResponse<FoodMapOptionsResponse> options(@AuthenticationPrincipal Jwt jwt) {
        return ApiResponseFactory.success(service.options(userId(jwt)));
    }

    /**
     * 获取当前用户自己的地图资料及后台治理状态。
     *
     * @param jwt 已认证令牌
     * @return 当前用户地图资料
     * @author LJD
     */
    @GetMapping("/food-map/me")
    public ApiResponse<MyFoodMapProfileResponse> mine(@AuthenticationPrincipal Jwt jwt) {
        return ApiResponseFactory.success(service.mine(userId(jwt)));
    }

    /**
     * 创建或完整更新当前用户地图资料。
     *
     * @param jwt 已认证令牌
     * @param request 经 Bean Validation 校验的完整资料
     * @return 保存后的地图资料
     * @author LJD
     */
    @PutMapping("/food-map/me")
    public ApiResponse<MyFoodMapProfileResponse> updateMine(@AuthenticationPrincipal Jwt jwt,
            @Valid @RequestBody UpdateFoodMapProfileRequest request) {
        return ApiResponseFactory.success(service.updateMine(userId(jwt), request));
    }

    private static UUID userId(Jwt jwt) { return UUID.fromString(jwt.getSubject()); }
}
