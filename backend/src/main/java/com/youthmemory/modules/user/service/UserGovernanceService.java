package com.youthmemory.modules.user.service;

import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.youthmemory.common.api.ApiResultCode;
import com.youthmemory.common.api.PageResponse;
import com.youthmemory.common.exception.BusinessException;
import com.youthmemory.modules.activity.service.MemberActivityService;
import com.youthmemory.modules.user.entity.UserEntity;
import com.youthmemory.modules.user.repository.UserRepository;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 用户治理应用服务，供后台模块执行账号列表查询和状态流转。
 *
 * @author LJD
 */
@Service
public class UserGovernanceService {

    private static final int DEFAULT_PAGE = 1;
    private static final int DEFAULT_PAGE_SIZE = 20;
    private static final int MAX_PAGE_SIZE = 50;
    private static final Set<String> ACCOUNT_STATUSES = Set.of("PENDING", "ACTIVE", "REJECTED", "DISABLED", "DELETED");

    private final UserRepository userRepository;
    private final MemberActivityService activityService;

    /**
     * 创建用户治理应用服务。
     *
     * @param userRepository 用户仓储
     * @param activityService 成员动态服务
     * @author LJD
     */
    public UserGovernanceService(UserRepository userRepository, MemberActivityService activityService) {
        this.userRepository = userRepository;
        this.activityService = activityService;
    }

    /**
     * 查询后台用户治理分页列表。
     *
     * @param status 账号状态筛选
     * @param page 请求页码
     * @param pageSize 请求每页数量
     * @return 用户治理投影分页
     * @author LJD
     */
    @Transactional(readOnly = true)
    public PageResponse<UserGovernanceProfile> listUsers(String status, int page, int pageSize) {
        String normalizedStatus = normalizeStatus(status);
        int normalizedPage = normalizePage(page);
        int normalizedPageSize = normalizePageSize(pageSize);
        Page<UserEntity> users = userRepository.pageForAdmin(normalizedStatus, normalizedPage, normalizedPageSize);
        return PageResponse.of(
                users.getRecords().stream().map(UserGovernanceService::toProfile).toList(),
                normalizedPage,
                normalizedPageSize,
                users.getTotal());
    }

    /**
     * 查询单个后台用户治理投影。
     *
     * @param userId 用户主键
     * @return 用户治理投影
     * @author LJD
     */
    @Transactional(readOnly = true)
    public UserGovernanceProfile getUser(UUID userId) {
        return userRepository.findById(userId)
                .map(UserGovernanceService::toProfile)
                .orElseThrow(() -> new BusinessException(ApiResultCode.NOT_FOUND));
    }

    /**
     * 执行后台账号状态流转，调用方负责校验动作原因和自禁用限制。
     *
     * @param userId 目标用户主键
     * @param adminId 管理员主键
     * @param action 治理动作
     * @param reason 已脱敏且长度受控的操作原因摘要
     * @return 成功更新一行时返回 true
     * @author LJD
     */
    public boolean transitionUser(UUID userId, UUID adminId, UserGovernanceAction action, String reason) {
        OffsetDateTime now = OffsetDateTime.now(ZoneOffset.UTC);
        boolean updated = switch (action) {
            case APPROVE -> userRepository.approvePendingUser(userId, adminId, now);
            case REJECT -> userRepository.rejectPendingUser(userId, adminId, reason, now);
            case DISABLE -> userRepository.disableUsableUser(userId, adminId, now);
            case ENABLE -> userRepository.enableDisabledUser(userId, adminId, now);
        };
        if (updated && action == UserGovernanceAction.DISABLE) {
            activityService.suppressAllEvents(userId);
        }
        return updated;
    }

    private static String normalizeStatus(String status) {
        if (status == null || status.isBlank()) {
            return null;
        }
        String normalized = status.trim().toUpperCase(Locale.ROOT);
        if (!ACCOUNT_STATUSES.contains(normalized)) {
            throw new BusinessException(ApiResultCode.BAD_REQUEST, "账号状态不支持");
        }
        return normalized;
    }

    private static int normalizePage(int page) {
        return Math.max(DEFAULT_PAGE, page);
    }

    private static int normalizePageSize(int pageSize) {
        if (pageSize <= 0) {
            return DEFAULT_PAGE_SIZE;
        }
        return Math.min(pageSize, MAX_PAGE_SIZE);
    }

    private static UserGovernanceProfile toProfile(UserEntity user) {
        return new UserGovernanceProfile(
                user.getId(),
                user.getRealName(),
                user.getNickname(),
                maskEmail(user.getEmailNormalized()),
                user.getRole(),
                user.getAccountStatus(),
                user.getGraduationYear(),
                user.getClassName(),
                user.getMajor(),
                user.getRejectionReason(),
                user.getCreatedAt(),
                user.getUpdatedAt());
    }

    private static String maskEmail(String email) {
        if (email == null || email.isBlank()) {
            return "";
        }
        int at = email.indexOf('@');
        if (at <= 0) {
            return "***";
        }
        String local = email.substring(0, at);
        String domain = email.substring(at + 1);
        String visibleLocal = local.length() <= 1 ? local : local.substring(0, 1);
        String domainSuffix = "";
        int lastDot = domain.lastIndexOf('.');
        if (lastDot >= 0 && lastDot < domain.length() - 1) {
            domainSuffix = domain.substring(lastDot);
        }
        return visibleLocal + "***@***" + domainSuffix;
    }
}
