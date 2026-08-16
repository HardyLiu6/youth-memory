package com.youthmemory.modules.admin.service;

import com.youthmemory.common.api.ApiResultCode;
import com.youthmemory.common.api.PageResponse;
import com.youthmemory.common.exception.BusinessException;
import com.youthmemory.common.security.CurrentUserService;
import com.youthmemory.modules.admin.dto.AdminMediaActionRequest;
import com.youthmemory.modules.auth.service.AdmissionRateLimiter;
import com.youthmemory.modules.media.dto.MediaGovernanceAssetResponse;
import com.youthmemory.modules.media.service.MediaGovernanceService;
import com.youthmemory.modules.user.card.UserCardStyleService;
import java.util.Locale;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 后台媒体治理编排服务。
 *
 * @author LJD
 */
@Service
public class AdminMediaGovernanceService {
    private static final String TARGET_TYPE = "MEDIA_ASSET";
    private static final String AUDIT_ACTION = "MEDIA_DELETE";
    private final CurrentUserService currentUserService;
    private final MediaGovernanceService mediaGovernanceService;
    private final UserCardStyleService cardStyleService;
    private final AdminAuditService adminAuditService;
    private final AdmissionRateLimiter admissionRateLimiter;

    /**
     * 创建后台媒体治理服务。
     *
     * @param currentUserService 当前用户服务
     * @param mediaGovernanceService 媒体公开治理服务
     * @param cardStyleService 用户名片样式公开应用服务
     * @param adminAuditService 管理员审计服务
     * @param admissionRateLimiter 管理员写限流器
     * @author LJD
     */
    public AdminMediaGovernanceService(CurrentUserService currentUserService,
            MediaGovernanceService mediaGovernanceService, UserCardStyleService cardStyleService,
            AdminAuditService adminAuditService, AdmissionRateLimiter admissionRateLimiter) {
        this.currentUserService = currentUserService;
        this.mediaGovernanceService = mediaGovernanceService;
        this.cardStyleService = cardStyleService;
        this.adminAuditService = adminAuditService;
        this.admissionRateLimiter = admissionRateLimiter;
    }

    /**
     * 查询媒体治理列表。
     *
     * @param actorId 管理员主键
     * @param status 状态筛选
     * @param purpose 用途筛选
     * @param page 页码
     * @param pageSize 每页数量
     * @return 安全媒体分页
     * @author LJD
     */
    @Transactional(readOnly = true)
    public PageResponse<MediaGovernanceAssetResponse> list(
            UUID actorId, String status, String purpose, int page, int pageSize) {
        currentUserService.requireAdmin(actorId);
        return mediaGovernanceService.list(status, purpose, page, pageSize);
    }

    /**
     * 删除路径指定媒体。
     *
     * @param actorId 管理员主键
     * @param assetId 媒体主键
     * @param request 动作请求
     * @param actorIp 来源 IP
     * @author LJD
     */
    @Transactional
    public void delete(UUID actorId, UUID assetId, AdminMediaActionRequest request, String actorIp) {
        currentUserService.requireAdmin(actorId);
        deleteAuthorized(actorId, assetId, request, actorIp);
    }

    /**
     * 删除请求体指定媒体，先完成管理员授权再解析字符串 UUID。
     *
     * @param actorId 管理员主键
     * @param request 动作请求
     * @param actorIp 来源 IP
     * @author LJD
     */
    @Transactional
    public void delete(UUID actorId, AdminMediaActionRequest request, String actorIp) {
        currentUserService.requireAdmin(actorId);
        deleteAuthorized(actorId, parseAssetId(request.assetId()), request, actorIp);
    }

    private void deleteAuthorized(UUID actorId, UUID assetId, AdminMediaActionRequest request, String actorIp) {
        requireDeleteAction(request.action());
        String reason = AdminGovernanceReasonPolicy.require("DELETE", request.reason());
        admissionRateLimiter.checkAdminWrite(actorId);
        reason = adminAuditService.sanitizeReasonSummary(reason);
        adminAuditService.append(actorId, actorIp, TARGET_TYPE, assetId, AUDIT_ACTION, reason);
        cardStyleService.detachBackgroundForMediaDeletion(assetId, actorId);
        if (!mediaGovernanceService.scheduleDeletion(assetId)) {
            throw new BusinessException(ApiResultCode.CONFLICT, "媒体状态已变更，请刷新后重试");
        }
    }

    private static void requireDeleteAction(String value) {
        if (value == null || !"DELETE".equals(value.trim().toUpperCase(Locale.ROOT))) {
            throw new BusinessException(ApiResultCode.BAD_REQUEST, "操作类型不支持");
        }
    }

    private static UUID parseAssetId(String value) {
        if (value == null || value.isBlank()) {
            throw new BusinessException(ApiResultCode.BAD_REQUEST, "媒体资源 ID 不能为空");
        }
        try {
            return UUID.fromString(value.trim());
        } catch (IllegalArgumentException exception) {
            throw new BusinessException(ApiResultCode.BAD_REQUEST, "媒体资源 ID 格式错误");
        }
    }
}
