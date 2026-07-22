package com.youthmemory.modules.admin.service;

import com.youthmemory.common.api.ApiResultCode;
import com.youthmemory.common.api.PageResponse;
import com.youthmemory.common.exception.BusinessException;
import com.youthmemory.common.security.CurrentUserService;
import com.youthmemory.modules.admin.dto.AdminInviteCodeCreateRequest;
import com.youthmemory.modules.admin.dto.AdminInviteCodeCreateResponse;
import com.youthmemory.modules.admin.dto.AdminInviteCodeDisableRequest;
import com.youthmemory.modules.admin.dto.AdminInviteCodeResponse;
import com.youthmemory.modules.auth.service.AdmissionRateLimiter;
import com.youthmemory.modules.invite.dto.InviteCodeGovernanceCreateResult;
import com.youthmemory.modules.invite.dto.InviteCodeGovernanceView;
import com.youthmemory.modules.invite.service.InviteCodeGovernanceService;
import java.util.Locale;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 后台邀请码治理服务，负责安全创建、分页查询和条件禁用邀请码。
 *
 * @author LJD
 */
@Service
public class AdminInviteCodeService {

    private static final int DEFAULT_PAGE = 1;
    private static final int DEFAULT_PAGE_SIZE = 20;
    private static final int MAX_PAGE_SIZE = 50;
    private static final String TARGET_TYPE = "INVITE_CODE";

    private final CurrentUserService currentUserService;
    private final InviteCodeGovernanceService inviteCodeGovernanceService;
    private final AdmissionRateLimiter admissionRateLimiter;
    private final AdminAuditService adminAuditService;

    /**
     * 创建生产环境后台邀请码治理服务。
     *
     * @param currentUserService 当前用户校验服务
     * @param inviteCodeGovernanceService 邀请码模块公开治理服务
     * @param admissionRateLimiter 准入限流服务
     * @param adminAuditService 后台审计服务
     * @author LJD
     */
    public AdminInviteCodeService(
            CurrentUserService currentUserService,
            InviteCodeGovernanceService inviteCodeGovernanceService,
            AdmissionRateLimiter admissionRateLimiter,
            AdminAuditService adminAuditService) {
        this.currentUserService = currentUserService;
        this.inviteCodeGovernanceService = inviteCodeGovernanceService;
        this.admissionRateLimiter = admissionRateLimiter;
        this.adminAuditService = adminAuditService;
    }

    /**
     * 分页查询邀请码，不向 DTO 映射明文或哈希。
     *
     * @param actorId 当前用户主键
     * @param disabled 禁用状态筛选
     * @param page 请求页码
     * @param pageSize 请求每页数量
     * @return 邀请码分页
     * @author LJD
     */
    @Transactional(readOnly = true)
    public PageResponse<AdminInviteCodeResponse> list(
            UUID actorId, Boolean disabled, int page, int pageSize) {
        currentUserService.requireAdmin(actorId);
        int normalizedPage = Math.max(DEFAULT_PAGE, page);
        int normalizedPageSize = pageSize <= 0 ? DEFAULT_PAGE_SIZE : Math.min(pageSize, MAX_PAGE_SIZE);
        PageResponse<InviteCodeGovernanceView> stored =
                inviteCodeGovernanceService.list(disabled, normalizedPage, normalizedPageSize);
        return PageResponse.of(
                stored.items().stream().map(this::toSafeResponse).toList(),
                normalizedPage,
                normalizedPageSize,
                stored.total());
    }

    /**
     * 创建邀请码，只在返回对象中携带一次随机明文。
     *
     * @param actorId 当前管理员主键
     * @param request 创建请求
     * @param actorIp 来源 IP
     * @return 创建结果
     * @author LJD
     */
    @Transactional
    public AdminInviteCodeCreateResponse create(
            UUID actorId, AdminInviteCodeCreateRequest request, String actorIp) {
        currentUserService.requireAdmin(actorId);
        admissionRateLimiter.checkAdminWrite(actorId);
        String safeNote = adminAuditService.sanitizeReasonSummary(request.note());
        InviteCodeGovernanceCreateResult created = inviteCodeGovernanceService.create(
                request.maxUses(), request.expiresAt(), safeNote, actorId);
        adminAuditService.append(actorId, actorIp, TARGET_TYPE, created.id(), "INVITE_CREATE", safeNote);
        return new AdminInviteCodeCreateResponse(
                created.id(), created.plaintext(), created.maxUses(), created.expiresAt(), created.createdAt());
    }

    /**
     * 禁用路径指定的邀请码。
     *
     * @param actorId 当前管理员主键
     * @param inviteId 邀请码主键
     * @param request 禁用请求
     * @param actorIp 来源 IP
     * @author LJD
     */
    @Transactional
    public void disable(
        UUID actorId, UUID inviteId, AdminInviteCodeDisableRequest request, String actorIp) {
        currentUserService.requireAdmin(actorId);
        requireDisableAction(request.action());
        String reason = AdminGovernanceReasonPolicy.require("DISABLE", request.reason());
        admissionRateLimiter.checkAdminWrite(actorId);
        if (!inviteCodeGovernanceService.disable(inviteId, actorId)) {
            throw new BusinessException(ApiResultCode.CONFLICT, "邀请码状态已变更，请刷新后重试");
        }
        adminAuditService.append(
                actorId, actorIp, TARGET_TYPE, inviteId, "INVITE_DISABLE", reason);
    }

    /**
     * 禁用请求体指定的邀请码，兼容需求表中的集合型 PATCH。
     *
     * @param actorId 当前管理员主键
     * @param request 禁用请求
     * @param actorIp 来源 IP
     * @author LJD
     */
    @Transactional
    public void disable(UUID actorId, AdminInviteCodeDisableRequest request, String actorIp) {
        UUID inviteId;
        try {
            inviteId = UUID.fromString(request.id());
        } catch (IllegalArgumentException | NullPointerException exception) {
            throw new BusinessException(ApiResultCode.BAD_REQUEST, "邀请码 ID 格式错误");
        }
        disable(actorId, inviteId, request, actorIp);
    }

    private AdminInviteCodeResponse toSafeResponse(InviteCodeGovernanceView view) {
        return new AdminInviteCodeResponse(
                view.id(),
                view.maxUses(),
                view.usedCount(),
                view.expiresAt(),
                view.disabled(),
                view.disabledAt(),
                adminAuditService.sanitizeReasonSummary(view.note()),
                view.createdAt());
    }

    private static void requireDisableAction(String action) {
        if (action == null || !"DISABLE".equals(action.trim().toUpperCase(Locale.ROOT))) {
            throw new BusinessException(ApiResultCode.BAD_REQUEST, "操作类型不支持");
        }
    }
}
