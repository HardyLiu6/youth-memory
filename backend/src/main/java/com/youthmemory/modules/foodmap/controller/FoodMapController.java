package com.youthmemory.modules.foodmap.controller;

import com.youthmemory.common.api.ApiResponse;
import com.youthmemory.common.api.ApiResponseFactory;
import com.youthmemory.common.api.PageResponse;
import com.youthmemory.modules.foodmap.config.FoodMapProperties;
import com.youthmemory.modules.foodmap.dto.CityAggregationResponse;
import com.youthmemory.modules.foodmap.dto.CityCatalogResponse;
import com.youthmemory.modules.foodmap.dto.DistrictCatalogResponse;
import com.youthmemory.modules.foodmap.dto.FoodMapMemberResponse;
import com.youthmemory.modules.foodmap.dto.FoodMapOptionsResponse;
import com.youthmemory.modules.foodmap.dto.MyFoodMapProfileResponse;
import com.youthmemory.modules.foodmap.dto.PublicFoodMapProfileResponse;
import com.youthmemory.modules.foodmap.dto.UpdateFoodMapProfileRequest;
import com.youthmemory.modules.foodmap.dto.UpdateFoodMapVisibilityRequest;
import com.youthmemory.modules.foodmap.service.AvailabilityStatus;
import com.youthmemory.modules.foodmap.service.FoodMapService;
import com.youthmemory.modules.foodmap.service.FoodTag;
import jakarta.validation.Valid;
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
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * 蹭饭地图查询与个人资料维护 HTTP 接口。
 *
 * @author LJD
 */
@RestController
@Validated
@EnableConfigurationProperties(FoodMapProperties.class)
@RequestMapping("/api/v1")
public class FoodMapController {
    private final FoodMapService service;

    /**
     * 创建蹭饭地图 HTTP 控制器。
     *
     * @param service 蹭饭地图应用服务
     * @author LJD
     */
    public FoodMapController(FoodMapService service) {
        this.service = service;
    }

    /**
     * 获取当前启用的受控城市目录。
     *
     * @param jwt 已认证用户的 JWT
     * @return 启用城市目录
     * @throws com.youthmemory.common.exception.BusinessException 当前用户不具备访问权限时抛出
     * @author LJD
     */
    @GetMapping("/cities")
    public ApiResponse<List<CityCatalogResponse>> cities(@AuthenticationPrincipal Jwt jwt) {
        return ApiResponseFactory.success(service.listCities(userId(jwt)));
    }

    /**
     * 获取指定启用城市下的受控区县目录。
     *
     * @param jwt 已认证用户的 JWT
     * @param cityCode 城市编码
     * @return 启用区县目录
     * @throws com.youthmemory.common.exception.BusinessException
     *         当前用户不具备访问权限或城市不存在、未启用时抛出
     * @author LJD
     */
    @GetMapping("/cities/{cityCode}/districts")
    public ApiResponse<List<DistrictCatalogResponse>> districts(
            @AuthenticationPrincipal Jwt jwt, @PathVariable String cityCode) {
        return ApiResponseFactory.success(service.listDistricts(userId(jwt), cityCode));
    }

    /**
     * 按可约状态和标签聚合城市级地图数据。
     *
     * @param jwt 已认证用户的 JWT
     * @param status 可选的可约状态筛选
     * @param tag 可选的饭局标签筛选
     * @return 城市级地图聚合结果
     * @throws com.youthmemory.common.exception.BusinessException 当前用户不具备访问权限时抛出
     * @author LJD
     */
    @GetMapping("/food-map/cities")
    public ApiResponse<List<CityAggregationResponse>> aggregations(@AuthenticationPrincipal Jwt jwt,
            @RequestParam(required = false) AvailabilityStatus status,
            @RequestParam(required = false) FoodTag tag) {
        return ApiResponseFactory.success(service.aggregate(userId(jwt), status, tag));
    }

    /**
     * 分页查询指定城市中允许展示的地图成员。
     *
     * @param jwt 已认证用户的 JWT
     * @param cityCode 受控城市编码
     * @param keyword 可选的安全展示名关键字
     * @param status 可选的可约状态筛选
     * @param tag 可选的饭局标签筛选
     * @param excludeSelf 是否排除当前用户
     * @param page 页码，从 1 开始
     * @param pageSize 每页记录数
     * @return 经隐私字段和位置精度过滤的成员分页结果
     * @throws com.youthmemory.common.exception.BusinessException 当前用户不具备访问权限或城市无效时抛出
     * @author LJD
     */
    @GetMapping("/food-map/members")
    public ApiResponse<PageResponse<FoodMapMemberResponse>> members(@AuthenticationPrincipal Jwt jwt,
            @RequestParam @NotBlank String cityCode, @RequestParam(required = false) String keyword,
            @RequestParam(required = false) AvailabilityStatus status,
            @RequestParam(required = false) FoodTag tag,
            @RequestParam(defaultValue = "false") boolean excludeSelf,
            @RequestParam(defaultValue = "1") @Min(1) @Max(10000) int page,
            @RequestParam(defaultValue = "20") @Min(1) @Max(50) int pageSize) {
        UUID viewerId = userId(jwt);
        return ApiResponseFactory.success(service.members(
                viewerId, cityCode, keyword, status, tag, excludeSelf, page, pageSize));
    }

    /**
     * 获取指定成员当前可公开的蹭饭资料投影。
     *
     * @param jwt 已认证用户的 JWT
     * @param userId 目标成员主键
     * @return 不包含真实姓名、联系方式和登录标识的蹭饭资料
     * @throws com.youthmemory.common.exception.BusinessException
     *         当前用户不是 ACTIVE 或目标不可公开时抛出
     * @author LJD
     */
    @GetMapping("/food-map/members/{userId}")
    public ApiResponse<PublicFoodMapProfileResponse> member(
            @AuthenticationPrincipal Jwt jwt, @PathVariable UUID userId) {
        return ApiResponseFactory.success(service.publicMember(userId(jwt), userId));
    }

    /**
     * 获取地图资料可选项和当前隐私协议。
     *
     * @param jwt 已认证用户的 JWT
     * @return 可约状态、饭局标签和当前隐私协议
     * @throws com.youthmemory.common.exception.BusinessException 当前用户不具备访问权限时抛出
     * @author LJD
     */
    @GetMapping("/food-map/options")
    public ApiResponse<FoodMapOptionsResponse> options(@AuthenticationPrincipal Jwt jwt) {
        return ApiResponseFactory.success(service.options(userId(jwt)));
    }

    /**
     * 获取当前用户自己的地图资料及后台治理状态。
     *
     * @param jwt 已认证令牌
     * @return 当前用户地图资料
     * @throws com.youthmemory.common.exception.BusinessException 当前用户不具备访问权限时抛出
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
     * @throws com.youthmemory.common.exception.BusinessException 当前用户不具备访问权限或资料违反业务规则时抛出
     * @author LJD
     */
    @PutMapping("/food-map/me")
    public ApiResponse<MyFoodMapProfileResponse> updateMine(@AuthenticationPrincipal Jwt jwt,
            @Valid @RequestBody UpdateFoodMapProfileRequest request) {
        return ApiResponseFactory.success(service.updateMine(userId(jwt), request));
    }

    /**
     * 仅关闭当前用户的地图展示意愿，不重写资料、位置或治理状态。
     *
     * @param jwt 已认证令牌
     * @param request 可见性请求；开启展示不允许走此端点
     * @return 保存后的完整地图资料
     * @throws com.youthmemory.common.exception.BusinessException
     *         资料不存在、账号无权限或尝试绕过开启确认时抛出
     * @author LJD
     */
    @PatchMapping("/food-map/me/visibility")
    public ApiResponse<MyFoodMapProfileResponse> updateVisibility(@AuthenticationPrincipal Jwt jwt,
            @Valid @RequestBody UpdateFoodMapVisibilityRequest request) {
        return ApiResponseFactory.success(service.updateVisibility(userId(jwt), request.visible()));
    }

    /**
     * 从已认证令牌中解析当前用户主键。
     *
     * @param jwt 已认证用户的 JWT
     * @return 当前用户主键
     * @throws IllegalArgumentException JWT subject 不是合法 UUID 时抛出
     * @author LJD
     */
    private static UUID userId(Jwt jwt) {
        return UUID.fromString(jwt.getSubject());
    }
}
