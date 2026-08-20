package com.youthmemory.modules.foodmap.service;

import com.youthmemory.common.api.ApiResultCode;
import com.youthmemory.common.api.PageResponse;
import com.youthmemory.common.exception.BusinessException;
import com.youthmemory.common.security.CurrentUserService;
import com.youthmemory.modules.activity.service.MemberActivityScope;
import com.youthmemory.modules.activity.service.MemberActivityService;
import com.youthmemory.modules.activity.service.MemberActivityType;
import com.youthmemory.modules.foodmap.config.FoodMapProperties;
import com.youthmemory.modules.foodmap.dto.CityAggregationResponse;
import com.youthmemory.modules.foodmap.dto.CityCatalogResponse;
import com.youthmemory.modules.foodmap.dto.DistrictCatalogResponse;
import com.youthmemory.modules.foodmap.dto.FoodMapMemberResponse;
import com.youthmemory.modules.foodmap.dto.FoodMapOptionsResponse;
import com.youthmemory.modules.foodmap.dto.MyFoodMapProfileResponse;
import com.youthmemory.modules.foodmap.dto.PublicFoodMapProfileResponse;
import com.youthmemory.modules.foodmap.dto.UpdateFoodMapProfileRequest;
import com.youthmemory.modules.foodmap.repository.FoodMapRepository;
import com.youthmemory.modules.user.service.DirectoryService;
import com.youthmemory.modules.user.service.UserAccountService;
import java.math.BigDecimal;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 蹭饭地图查询与个人资料维护应用服务，负责 ACTIVE 授权和隐私版本裁决。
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
    private final MemberActivityService activityService;

    /**
     * 创建蹭饭地图查询服务。
     *
     * @param repository 地图仓储
     * @param currentUserService 当前用户权限裁决服务
     * @param directoryService 用户模块公开的脱敏联系方式服务
     * @param properties 隐私协议配置
     * @param userAccountService 用户账号服务
     * @param activityService 成员动态服务
     * @author LJD
     */
    public FoodMapService(
            FoodMapRepository repository,
            CurrentUserService currentUserService,
            DirectoryService directoryService,
            FoodMapProperties properties,
            UserAccountService userAccountService,
            MemberActivityService activityService) {
        this.repository = repository;
        this.currentUserService = currentUserService;
        this.directoryService = directoryService;
        this.properties = properties;
        this.userAccountService = userAccountService;
        this.activityService = activityService;
    }

    /**
     * 获取当前启用的受控城市目录。
     *
     * @param viewerId 当前查看用户主键
     * @return 启用城市目录
     * @throws BusinessException 当前用户不是 ACTIVE 状态时抛出
     * @author LJD
     */
    public List<CityCatalogResponse> listCities(UUID viewerId) {
        requireActive(viewerId);
        return repository.listEnabledCities();
    }

    /**
     * 获取指定启用城市下的受控区县目录。
     *
     * @param viewerId 当前查看用户主键
     * @param cityCode 城市编码
     * @return 启用区县目录
     * @throws BusinessException 当前用户不是 ACTIVE 或城市不存在、未启用时抛出
     * @author LJD
     */
    public List<DistrictCatalogResponse> listDistricts(UUID viewerId, String cityCode) {
        requireActive(viewerId);
        if (!repository.enabledCityExists(cityCode)) {
            throw new BusinessException(ApiResultCode.NOT_FOUND, "城市不存在或未启用");
        }
        return repository.listEnabledDistricts(cityCode);
    }

    /**
     * 获取地图资料可用选项和当前隐私协议。
     *
     * @param viewerId 当前查看用户主键
     * @return 受控的可约状态、饭局标签和隐私协议
     * @throws BusinessException 当前用户不是 ACTIVE 状态时抛出
     * @author LJD
     */
    public FoodMapOptionsResponse options(UUID viewerId) {
        requireActive(viewerId);
        return new FoodMapOptionsResponse(List.of(AvailabilityStatus.values()), List.of(FoodTag.values()),
                properties.privacyPolicyVersion(), properties.privacyPolicyText());
    }

    /**
     * 按可约状态和饭局标签聚合城市级地图数据。
     *
     * @param viewerId 当前查看用户主键
     * @param status 可选的可约状态筛选
     * @param tag 可选的饭局标签筛选
     * @return 城市级地图聚合结果
     * @throws BusinessException 当前用户不是 ACTIVE 状态时抛出
     * @author LJD
     */
    public List<CityAggregationResponse> aggregate(UUID viewerId, AvailabilityStatus status, FoodTag tag) {
        requireActive(viewerId);
        return repository.aggregate(properties.privacyPolicyVersion(), status, tag);
    }

    /**
     * 分页查询指定城市中允许展示的地图成员，并补充脱敏联系方式。
     *
     * @param viewerId 当前查看用户主键
     * @param cityCode 受控城市编码
     * @param keyword 可选的安全展示名关键字
     * @param status 可选的可约状态筛选
     * @param tag 可选的饭局标签筛选
     * @param page 页码，从 1 开始
     * @param pageSize 每页记录数
     * @return 经隐私规则过滤并补充脱敏联系方式的成员分页结果
     * @throws BusinessException 当前用户不是 ACTIVE 状态或城市无效时抛出
     * @author LJD
     */
    public PageResponse<FoodMapMemberResponse> members(UUID viewerId, String cityCode, String keyword,
            AvailabilityStatus status, FoodTag tag, boolean excludeSelf, int page, int pageSize) {
        requireActive(viewerId);
        if (!repository.enabledCityExists(cityCode)) {
            throw new BusinessException(ApiResultCode.NOT_FOUND, "城市不存在或未启用");
        }
        FoodMapRepository.MemberPage result = repository.pageMembers(
                properties.privacyPolicyVersion(), cityCode, keyword, status, tag,
                excludeSelf ? viewerId : null, page, pageSize);
        Map<UUID, List<com.youthmemory.modules.user.dto.UserContactResponse>> contacts =
                directoryService.listMaskedVisibleContacts(
                        viewerId, result.items().stream().map(member -> member.userId()).toList());
        List<FoodMapMemberResponse> items = result.items().stream()
                .map(member -> member.withContacts(contacts.getOrDefault(member.userId(), List.of())))
                .toList();
        return PageResponse.of(items, page, pageSize, result.total());
    }

    /**
     * 获取单个成员当前允许公开的蹭饭资料。
     *
     * <p>查看者必须为 ACTIVE；目标资料的可见性由仓储统一公开谓词裁决。未找到与不可见目标
     * 统一映射为资源不存在，避免泄露成员或资料存在性。
     *
     * @param viewerId 当前查看用户主键
     * @param targetUserId 目标成员主键
     * @return 最小公开饭局资料
     * @throws BusinessException 查看者非 ACTIVE 或目标不可公开时抛出
     * @author LJD
     */
    public PublicFoodMapProfileResponse publicMember(UUID viewerId, UUID targetUserId) {
        requireActive(viewerId);
        return repository.findPublicMember(targetUserId, properties.privacyPolicyVersion())
                .orElseThrow(() -> new BusinessException(ApiResultCode.NOT_FOUND, "资源不存在"));
    }

    /**
     * 保持既有内部调用默认包含查看者。
     *
     * @param viewerId 当前查看用户主键
     * @param cityCode 受控城市编码
     * @param keyword 可选名称关键字
     * @param status 可选状态
     * @param tag 可选标签
     * @param page 页码
     * @param pageSize 每页数量
     * @return 成员分页
     * @author LJD
     */
    public PageResponse<FoodMapMemberResponse> members(UUID viewerId, String cityCode, String keyword,
            AvailabilityStatus status, FoodTag tag, int page, int pageSize) {
        return members(viewerId, cityCode, keyword, status, tag, false, page, pageSize);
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
    @Transactional
    public MyFoodMapProfileResponse updateMine(UUID userId, UpdateFoodMapProfileRequest request) {
        userAccountService.lockActiveAccount(userId);
        if (!repository.enabledCityExists(request.cityCode())) {
            throw new BusinessException(ApiResultCode.NOT_FOUND, "城市不存在或未启用");
        }
        if (new HashSet<>(request.foodTags()).size() != request.foodTags().size()) {
            throw badRequest("地图标签不可重复");
        }
        MyFoodMapProfileResponse existing = repository.findMine(userId).orElse(null);
        DistrictCatalogResponse district = null;
        String locationText = null;
        if (request.locationPrecision() != LocationPrecision.CITY) {
            district = repository.findEnabledDistrict(request.cityCode(), request.districtCode())
                    .orElseThrow(() -> badRequest("区县不存在、未启用或不属于所选城市"));
            if (request.locationLat() == null || request.locationLng() == null) {
                throw badRequest("区级或精确位置必须同时提供坐标");
            }
            if (request.locationLat().doubleValue() < 3 || request.locationLat().doubleValue() > 54
                    || request.locationLng().doubleValue() < 73 || request.locationLng().doubleValue() > 136) {
                throw badRequest("位置坐标超出支持范围");
            }
            locationText = district.cityName() + " · " + district.districtName();
            if (request.locationPrecision() == LocationPrecision.PRECISE) {
                if (canReusePreciseLocationText(existing, request)) {
                    locationText = existing.locationText();
                } else if (request.markerLabel() == null || request.markerLabel().isBlank()
                        || request.markerLabel().length() > 80) {
                    throw badRequest("精确标记点名称不能为空且不能超过80字");
                } else {
                    locationText += " · " + request.markerLabel();
                }
            }
        }
        if (containsContact(request.message())) {
            throw badRequest("公开留言不得包含联系方式");
        }
        boolean precisionUpgrade = existing != null
                && isPrecisionUpgrade(existing.locationPrecision(), request.locationPrecision());
        boolean confirmationRequired = request.visible() && (existing == null || !existing.visible()
                || !properties.privacyPolicyVersion().equals(existing.privacyPolicyVersion()) || precisionUpgrade);
        if (confirmationRequired && !properties.privacyPolicyVersion().equals(request.privacyPolicyVersion())) {
            throw badRequest("开启展示前必须确认当前隐私协议");
        }
        String version = existing == null ? null : existing.privacyPolicyVersion();
        OffsetDateTime confirmedAt = existing == null ? null : existing.privacyConfirmedAt();
        if (confirmationRequired) {
            version = properties.privacyPolicyVersion();
            confirmedAt = OffsetDateTime.now(ZoneOffset.UTC);
        }
        repository.upsert(userId, request, locationText, version, confirmedAt);
        MyFoodMapProfileResponse saved = repository.findMine(userId).orElseThrow();
        publishMapChange(userId, existing, saved);
        return saved;
    }

    /**
     * 仅关闭资料所有者的地图展示意愿，保留完整资料与管理员治理状态。
     *
     * @param userId 当前用户主键
     * @param visible 目标展示意愿；仅允许 {@code false}
     * @return 关闭后的完整资料
     * @throws BusinessException 账号无权限、资料不存在或尝试通过专用端点开启时抛出
     * @author LJD
     */
    @org.springframework.transaction.annotation.Transactional
    public MyFoodMapProfileResponse updateVisibility(UUID userId, boolean visible) {
        userAccountService.lockActiveAccount(userId);
        if (visible) {
            throw badRequest("开启地图展示需保存完整资料并确认当前隐私协议");
        }
        MyFoodMapProfileResponse existing = repository.findMine(userId).orElseThrow(
                () -> new BusinessException(ApiResultCode.NOT_FOUND, "地图资料不存在"));
        if (!existing.visible()) {
            return existing;
        }
        if (!repository.updateOwnerVisibility(userId, false)) {
            throw new BusinessException(ApiResultCode.NOT_FOUND, "地图资料不存在");
        }
        activityService.suppressFoodMapEvents(userId);
        return repository.findMine(userId).orElseThrow(
                () -> new BusinessException(ApiResultCode.NOT_FOUND, "地图资料不存在"));
    }

    private void publishMapChange(UUID userId, MyFoodMapProfileResponse before, MyFoodMapProfileResponse after) {
        if (!after.visible()) {
            activityService.suppressFoodMapEvents(userId);
            return;
        }
        MemberActivityType type;
        if (before == null || !before.visible()) {
            type = MemberActivityType.FOOD_MAP_JOINED;
        } else if (before.availabilityStatus() != after.availabilityStatus()) {
            type = MemberActivityType.FOOD_MAP_STATUS_CHANGED;
        } else if (samePublicProfile(before, after)) {
            return;
        } else if (isPrecisionDowngrade(before.locationPrecision(), after.locationPrecision())
                && sameNonLocationPublicProfile(before, after)) {
            return;
        } else {
            type = MemberActivityType.FOOD_MAP_UPDATED;
        }
        activityService.record(userId, type, MemberActivityScope.FOOD_MAP);
    }

    private static boolean samePublicProfile(
            MyFoodMapProfileResponse before, MyFoodMapProfileResponse after) {
        return Objects.equals(before.cityCode(), after.cityCode())
                && Objects.equals(before.districtCode(), after.districtCode())
                && before.locationPrecision() == after.locationPrecision()
                && sameDecimal(before.locationLat(), after.locationLat())
                && sameDecimal(before.locationLng(), after.locationLng())
                && Objects.equals(before.locationText(), after.locationText())
                && before.availabilityStatus() == after.availabilityStatus()
                && new HashSet<>(before.foodTags()).equals(new HashSet<>(after.foodTags()))
                && Objects.equals(before.message(), after.message())
                && before.visible() == after.visible();
    }

    private static boolean sameNonLocationPublicProfile(
            MyFoodMapProfileResponse before, MyFoodMapProfileResponse after) {
        return Objects.equals(before.cityCode(), after.cityCode())
                && before.availabilityStatus() == after.availabilityStatus()
                && new HashSet<>(before.foodTags()).equals(new HashSet<>(after.foodTags()))
                && Objects.equals(before.message(), after.message())
                && before.visible() == after.visible();
    }

    private static boolean sameDecimal(BigDecimal first, BigDecimal second) {
        return first == null ? second == null : second != null && first.compareTo(second) == 0;
    }

    /**
     * 判断精确位置请求是否可不解析原文本地复用已保存的受控位置文本。
     *
     * @param existing 已保存资料，可为空
     * @param request 当前完整更新请求
     * @return 仅既有精确位置身份完全一致、文本非空且请求省略标记名称时返回 {@code true}
     * @author LJD
     */
    private static boolean canReusePreciseLocationText(
            MyFoodMapProfileResponse existing, UpdateFoodMapProfileRequest request) {
        return request.locationPrecision() == LocationPrecision.PRECISE
                && request.markerLabel() == null
                && existing != null
                && existing.locationPrecision() == LocationPrecision.PRECISE
                && existing.locationText() != null
                && !existing.locationText().isBlank()
                && Objects.equals(existing.cityCode(), request.cityCode())
                && Objects.equals(existing.districtCode(), request.districtCode())
                && sameDecimal(existing.locationLat(), request.locationLat())
                && sameDecimal(existing.locationLng(), request.locationLng());
    }

    /**
     * 判断本次位置精度是否比已保存精度更高。
     *
     * @param existingPrecision 已保存的位置精度
     * @param requestedPrecision 请求保存的位置精度
     * @return 从城市级升级到区级或精确级，或从区级升级到精确级时返回 {@code true}
     * @author LJD
     */
    private static boolean isPrecisionUpgrade(LocationPrecision existingPrecision,
            LocationPrecision requestedPrecision) {
        return switch (existingPrecision) {
            case CITY -> requestedPrecision == LocationPrecision.DISTRICT
                    || requestedPrecision == LocationPrecision.PRECISE;
            case DISTRICT -> requestedPrecision == LocationPrecision.PRECISE;
            case PRECISE -> false;
        };
    }

    private static boolean isPrecisionDowngrade(LocationPrecision existingPrecision,
            LocationPrecision requestedPrecision) {
        return switch (existingPrecision) {
            case CITY -> false;
            case DISTRICT -> requestedPrecision == LocationPrecision.CITY;
            case PRECISE -> requestedPrecision == LocationPrecision.DISTRICT
                    || requestedPrecision == LocationPrecision.CITY;
        };
    }

    /**
     * 检测公开留言中是否包含手机号、邮箱或常见即时通讯账号。
     *
     * @param message 待检查的公开留言
     * @return 包含联系方式时返回 {@code true}，否则返回 {@code false}
     * @author LJD
     */
    private static boolean containsContact(String message) {
        return message != null && (message.matches(".*(?:1[3-9]\\d{9}|[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}).*")
                || message.toLowerCase(java.util.Locale.ROOT).matches(".*(?:微信|wechat|vx|qq)[：: ]*[A-Za-z0-9_-]{4,}.*"));
    }

    /**
     * 创建参数错误业务异常。
     *
     * @param message 安全的错误提示
     * @return 参数错误业务异常
     * @author LJD
     */
    private static BusinessException badRequest(String message) {
        return new BusinessException(ApiResultCode.BAD_REQUEST, message);
    }

    /**
     * 校验当前用户具备 ACTIVE 账号状态。
     *
     * @param userId 当前用户主键
     * @throws BusinessException 当前用户不是 ACTIVE 状态时抛出
     * @author LJD
     */
    private void requireActive(UUID userId) {
        currentUserService.requireActive(userId);
    }
}
