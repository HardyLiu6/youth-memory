package com.youthmemory.modules.admin.service;

import com.youthmemory.common.api.ApiResultCode;
import com.youthmemory.common.api.PageResponse;
import com.youthmemory.common.exception.BusinessException;
import com.youthmemory.common.security.CurrentUserService;
import com.youthmemory.modules.admin.dto.AdminFoodMapActionRequest;
import com.youthmemory.modules.auth.service.AdmissionRateLimiter;
import com.youthmemory.modules.foodmap.dto.FoodMapGovernanceProfileResponse;
import com.youthmemory.modules.foodmap.service.FoodMapGovernanceAction;
import com.youthmemory.modules.foodmap.service.FoodMapGovernanceService;
import com.youthmemory.modules.foodmap.service.ModerationStatus;
import java.util.Locale;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 后台蹭饭地图治理编排服务。
 *
 * @author LJD
 */
@Service
public class AdminFoodMapGovernanceService {
    private static final String TARGET_TYPE = "FOOD_MAP_PROFILE";
    private final CurrentUserService currentUserService;
    private final FoodMapGovernanceService foodMapGovernanceService;
    private final AdminAuditService adminAuditService;
    private final AdmissionRateLimiter admissionRateLimiter;

    /**
     * 创建后台地图治理编排服务。
     *
     * @param currentUserService 当前用户服务
     * @param foodMapGovernanceService 地图治理领域服务
     * @param adminAuditService 管理员审计服务
     * @param admissionRateLimiter 管理写操作限流器
     * @author LJD
     */
    public AdminFoodMapGovernanceService(CurrentUserService currentUserService,
            FoodMapGovernanceService foodMapGovernanceService, AdminAuditService adminAuditService,
            AdmissionRateLimiter admissionRateLimiter) {
        this.currentUserService = currentUserService;
        this.foodMapGovernanceService = foodMapGovernanceService;
        this.adminAuditService = adminAuditService;
        this.admissionRateLimiter = admissionRateLimiter;
    }

    /**
     * 分页查询治理资料。
     *
     * @param actorId 当前管理员主键
     * @param moderationStatus 治理状态
     * @param page 页码
     * @param pageSize 每页数量
     * @return 安全资料分页
     * @author LJD
     */
    @Transactional(readOnly = true)
    public PageResponse<FoodMapGovernanceProfileResponse> listProfiles(
            UUID actorId, String moderationStatus, int page, int pageSize) {
        currentUserService.requireAdmin(actorId);
        return foodMapGovernanceService.listProfiles(parseStatus(moderationStatus), page, pageSize);
    }

    /**
     * 执行路径指定资料的治理动作。
     *
     * @param actorId 当前管理员主键
     * @param profileId 地图资料主键
     * @param request 治理动作请求
     * @param actorIp 来源 IP
     * @author LJD
     */
    @Transactional
    public void patchProfile(UUID actorId, UUID profileId, AdminFoodMapActionRequest request, String actorIp) {
        currentUserService.requireAdmin(actorId);
        transitionAuthorized(actorId, profileId, request, actorIp);
    }

    /**
     * 执行请求体指定资料的治理动作。
     *
     * @param actorId 当前管理员主键
     * @param request 治理动作请求
     * @param actorIp 来源 IP
     * @author LJD
     */
    @Transactional
    public void patchProfile(UUID actorId, AdminFoodMapActionRequest request, String actorIp) {
        currentUserService.requireAdmin(actorId);
        transitionAuthorized(actorId, parseProfileId(request.profileId()), request, actorIp);
    }

    private void transitionAuthorized(
            UUID actorId, UUID profileId, AdminFoodMapActionRequest request, String actorIp) {
        FoodMapGovernanceAction action = parseAction(request.action());
        String reason = AdminGovernanceReasonPolicy.require(action.name(), request.reason());
        admissionRateLimiter.checkAdminWrite(actorId);
        reason = adminAuditService.sanitizeReasonSummary(reason);
        if (!foodMapGovernanceService.transitionProfile(profileId, actorId, action)) {
            throw new BusinessException(ApiResultCode.CONFLICT, "地图资料状态已变更，请刷新后重试");
        }
        adminAuditService.append(actorId, actorIp, TARGET_TYPE, profileId, action.name(), reason);
    }

    private static ModerationStatus parseStatus(String value) {
        if (value == null || value.isBlank()) {
            return null;
        }
        try {
            return ModerationStatus.valueOf(value.trim().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException exception) {
            throw new BusinessException(ApiResultCode.BAD_REQUEST, "治理状态不支持");
        }
    }

    private static FoodMapGovernanceAction parseAction(String value) {
        try {
            return FoodMapGovernanceAction.valueOf(value.trim().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException | NullPointerException exception) {
            throw new BusinessException(ApiResultCode.BAD_REQUEST, "操作类型不支持");
        }
    }

    private static UUID parseProfileId(String value) {
        if (value == null || value.isBlank()) {
            throw new BusinessException(ApiResultCode.BAD_REQUEST, "地图资料 ID 不能为空");
        }
        try {
            return UUID.fromString(value.trim());
        } catch (IllegalArgumentException exception) {
            throw new BusinessException(ApiResultCode.BAD_REQUEST, "地图资料 ID 格式错误");
        }
    }
}
