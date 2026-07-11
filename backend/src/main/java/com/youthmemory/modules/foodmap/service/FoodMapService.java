package com.youthmemory.modules.foodmap.service;

import com.youthmemory.common.api.ApiResultCode;
import com.youthmemory.common.api.PageResponse;
import com.youthmemory.common.exception.BusinessException;
import com.youthmemory.common.security.CurrentUserService;
import com.youthmemory.modules.foodmap.config.FoodMapProperties;
import com.youthmemory.modules.foodmap.dto.CityAggregationResponse;
import com.youthmemory.modules.foodmap.dto.CityCatalogResponse;
import com.youthmemory.modules.foodmap.dto.FoodMapMemberResponse;
import com.youthmemory.modules.foodmap.dto.FoodMapOptionsResponse;
import com.youthmemory.modules.foodmap.dto.MyFoodMapProfileResponse;
import com.youthmemory.modules.foodmap.dto.UpdateFoodMapProfileRequest;
import com.youthmemory.modules.foodmap.repository.FoodMapRepository;
import com.youthmemory.modules.user.service.DirectoryService;
import com.youthmemory.modules.user.service.UserAccountService;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.HashSet;
import java.util.Map;
import java.util.List;
import java.util.UUID;
import org.springframework.stereotype.Service;

/**
 * 蹭饭地图查询应用服务，负责 ACTIVE 授权和隐私版本裁决。
 *
 * @author LJD
 */
@Service
public class FoodMapService {
    private final FoodMapRepository repository;
    private final CurrentUserService currentUserService;
    private final DirectoryService directoryService;
    private final FoodMapProperties properties;
    private final UserAccountService userAccountService;

    /**
     * 创建蹭饭地图查询服务。
     *
     * @param repository 地图仓储
     * @param currentUserService 当前用户权限裁决服务
     * @param directoryService 用户模块公开的脱敏联系方式服务
     * @param properties 隐私协议配置
     * @author LJD
     */
    public FoodMapService(
            FoodMapRepository repository,
            CurrentUserService currentUserService,
            DirectoryService directoryService,
            FoodMapProperties properties,
            UserAccountService userAccountService) {
        this.repository = repository;
        this.currentUserService = currentUserService;
        this.directoryService = directoryService;
        this.properties = properties;
        this.userAccountService = userAccountService;
    }

    /** @param viewerId 当前用户 @return 启用城市目录 @throws BusinessException 非 ACTIVE 用户 */
    public List<CityCatalogResponse> listCities(UUID viewerId) {
        requireActive(viewerId);
        return repository.listEnabledCities();
    }

    /** @param viewerId 当前用户 @return 受控选项 @throws BusinessException 非 ACTIVE 用户 */
    public FoodMapOptionsResponse options(UUID viewerId) {
        requireActive(viewerId);
        return new FoodMapOptionsResponse(List.of(AvailabilityStatus.values()), List.of(FoodTag.values()),
                properties.privacyPolicyVersion(), properties.privacyPolicyText());
    }

    /** @param viewerId 当前用户 @param status 状态 @param tag 标签
     * @return 城市级聚合 @throws BusinessException 非 ACTIVE 用户 */
    public List<CityAggregationResponse> aggregate(UUID viewerId, AvailabilityStatus status, FoodTag tag) {
        requireActive(viewerId);
        return repository.aggregate(properties.privacyPolicyVersion(), status, tag);
    }

    /** @param viewerId 当前用户 @param cityCode 城市编码 @param keyword 关键字
     * @param status 状态 @param tag 标签 @param page 页码 @param pageSize 每页数
     * @return 隐私过滤后的成员页 @throws BusinessException 非 ACTIVE 用户或城市无效 */
    public PageResponse<FoodMapMemberResponse> members(UUID viewerId, String cityCode, String keyword,
            AvailabilityStatus status, FoodTag tag, int page, int pageSize) {
        requireActive(viewerId);
        if (!repository.enabledCityExists(cityCode)) {
            throw new BusinessException(ApiResultCode.NOT_FOUND, "城市不存在或未启用");
        }
        FoodMapRepository.MemberPage result = repository.pageMembers(
                properties.privacyPolicyVersion(), cityCode, keyword, status, tag, page, pageSize);
        Map<UUID, List<com.youthmemory.modules.user.dto.UserContactResponse>> contacts =
                directoryService.listMaskedVisibleContacts(
                        viewerId, result.items().stream().map(FoodMapMemberResponse::userId).toList());
        List<FoodMapMemberResponse> items = result.items().stream()
                .map(member -> member.withContacts(contacts.getOrDefault(member.userId(), List.of())))
                .toList();
        return PageResponse.of(items, page, pageSize, result.total());
    }

    /**
     * 获取当前用户自己的完整地图资料。
     *
     * @param userId 当前用户主键
     * @return 已保存资料或稳定默认值
     * @throws BusinessException 用户不是 ACTIVE
     * @author LJD
     */
    public MyFoodMapProfileResponse mine(UUID userId) {
        requireActive(userId);
        return repository.findMine(userId).orElseGet(MyFoodMapProfileResponse::empty);
    }

    /**
     * 幂等保存当前用户地图资料并执行城市、位置、留言和隐私确认校验。
     *
     * @param userId 当前用户主键
     * @param request 完整更新请求
     * @return 保存后的完整资料
     * @throws BusinessException 请求违反地图隐私或字段规则
     * @author LJD
     */
    @org.springframework.transaction.annotation.Transactional
    public MyFoodMapProfileResponse updateMine(UUID userId, UpdateFoodMapProfileRequest request) {
        userAccountService.lockActiveAccount(userId);
        if (!repository.enabledCityExists(request.cityCode())) {
            throw new BusinessException(ApiResultCode.NOT_FOUND, "城市不存在或未启用");
        }
        if (new HashSet<>(request.foodTags()).size() != request.foodTags().size()) {
            throw badRequest("地图标签不可重复");
        }
        if (request.locationPrecision() != LocationPrecision.CITY
                && (request.locationLat() == null || request.locationLng() == null
                || request.locationText() == null || request.locationText().isBlank())) {
            throw badRequest("区级或精确位置必须提供坐标和位置描述");
        }
        if (request.locationLat() != null && (request.locationLat().doubleValue() < 3
                || request.locationLat().doubleValue() > 54)) {
            throw badRequest("位置坐标超出支持范围");
        }
        if (request.locationLng() != null && (request.locationLng().doubleValue() < 73
                || request.locationLng().doubleValue() > 136)) {
            throw badRequest("位置坐标超出支持范围");
        }
        if (containsContact(request.message())) {
            throw badRequest("公开留言不得包含联系方式");
        }
        MyFoodMapProfileResponse existing = repository.findMine(userId).orElse(null);
        boolean confirmationRequired = request.visible() && (existing == null || !existing.visible()
                || !properties.privacyPolicyVersion().equals(existing.privacyPolicyVersion()));
        if (confirmationRequired && !properties.privacyPolicyVersion().equals(request.privacyPolicyVersion())) {
            throw badRequest("开启展示前必须确认当前隐私协议");
        }
        String version = existing == null ? null : existing.privacyPolicyVersion();
        OffsetDateTime confirmedAt = existing == null ? null : existing.privacyConfirmedAt();
        if (confirmationRequired) {
            version = properties.privacyPolicyVersion();
            confirmedAt = OffsetDateTime.now(ZoneOffset.UTC);
        }
        repository.upsert(userId, request, version, confirmedAt);
        return repository.findMine(userId).orElseThrow();
    }

    private static boolean containsContact(String message) {
        return message != null && (message.matches(".*(?:1[3-9]\\d{9}|[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}).*")
                || message.toLowerCase(java.util.Locale.ROOT).matches(".*(?:微信|wechat|vx|qq)[：: ]*[A-Za-z0-9_-]{4,}.*"));
    }

    private static BusinessException badRequest(String message) {
        return new BusinessException(ApiResultCode.BAD_REQUEST, message);
    }

    private void requireActive(UUID userId) {
        currentUserService.requireActive(userId);
    }
}
