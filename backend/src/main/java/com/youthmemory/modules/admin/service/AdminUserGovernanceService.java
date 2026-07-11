package com.youthmemory.modules.admin.service;

import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.youthmemory.common.api.ApiResultCode;
import com.youthmemory.common.api.PageResponse;
import com.youthmemory.common.exception.BusinessException;
import com.youthmemory.common.security.CurrentUserService;
import com.youthmemory.modules.admin.dto.AdminAuditLogResponse;
import com.youthmemory.modules.admin.dto.AdminUserActionRequest;
import com.youthmemory.modules.admin.dto.AdminUserResponse;
import com.youthmemory.modules.admin.entity.AdminAuditLogEntity;
import com.youthmemory.modules.admin.repository.AdminAuditLogRepository;
import com.youthmemory.modules.user.service.UserGovernanceAction;
import com.youthmemory.modules.user.service.UserGovernanceService;
import java.net.Inet6Address;
import java.net.InetAddress;
import java.net.UnknownHostException;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.Arrays;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 后台用户治理服务，负责管理员校验、用户状态流转和审计日志追加。
 *
 * @author LJD
 */
@Service
public class AdminUserGovernanceService {

    private static final int DEFAULT_PAGE = 1;
    private static final int DEFAULT_PAGE_SIZE = 20;
    private static final int MAX_PAGE_SIZE = 50;
    private static final int REASON_SUMMARY_MAX_LENGTH = 200;
    private static final String USER_TARGET_TYPE = "USER";
    private static final Set<String> AUDIT_TARGET_TYPES = Set.of(
            USER_TARGET_TYPE,
            "FOOD_MAP_PROFILE",
            "INVITE_CODE",
            "MEDIA_ASSET");
    private static final Set<String> AUDIT_ACTIONS = Set.of(
            "APPROVE",
            "REJECT",
            "DISABLE",
            "ENABLE",
            "HIDE",
            "RESTORE",
            "INVITE_CREATE",
            "INVITE_DISABLE",
            "DELETE_REQUEST",
            "MEDIA_DELETE");
    private static final Pattern EMAIL_PATTERN =
            Pattern.compile("[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}");
    private static final Pattern URL_PATTERN = Pattern.compile(
            "(?:[A-Za-z][A-Za-z0-9+.-]*:)?//\\S+", Pattern.CASE_INSENSITIVE);
    private static final Pattern PHONE_PATTERN = Pattern.compile("(?<!\\d)1[3-9]\\d{9}(?!\\d)");
    private static final Pattern PASSWORD_HASH_PATTERN = Pattern.compile(
            "(?i)(?:\\{(?:bcrypt|argon2)})?(?:"
                    + "\\$2[aby]\\$\\d{2}\\$[./A-Za-z0-9]{53}"
                    + "|\\$argon2(?:id|i|d)\\$[^\\s，,;；。]+)");
    private static final Pattern LABELED_SENSITIVE_VALUE_PATTERN = Pattern.compile(
            "(?iu)(?:password|invite(?:\\s*code)?|token|verification\\s*code|wechat(?:\\s*id)?|qq|"
                    + "phone|email|contact|url|link|密码|邀请码|验证码|微信(?:号)?|联系方式|邮箱|手机号|电话|"
                    + "链接|抖音|微博|小红书)"
                    + "\\s*(?:[:=：]|是|为)?\\s*[^\\s，,;；。]{1,128}");

    private final CurrentUserService currentUserService;
    private final UserGovernanceService userGovernanceService;
    private final AdminAuditLogRepository adminAuditLogRepository;

    /**
     * 创建后台用户治理服务。
     *
     * @param currentUserService 当前用户校验服务
     * @param userGovernanceService 用户治理应用服务
     * @param adminAuditLogRepository 管理员审计日志仓储
     * @author LJD
     */
    public AdminUserGovernanceService(
            CurrentUserService currentUserService,
            UserGovernanceService userGovernanceService,
            AdminAuditLogRepository adminAuditLogRepository) {
        this.currentUserService = currentUserService;
        this.userGovernanceService = userGovernanceService;
        this.adminAuditLogRepository = adminAuditLogRepository;
    }

    /**
     * 查询后台用户治理分页列表。
     *
     * @param actorId 当前用户主键
     * @param status 账号状态筛选
     * @param page 请求页码
     * @param pageSize 请求每页数量
     * @return 后台用户分页
     * @author LJD
     */
    @Transactional(readOnly = true)
    public PageResponse<AdminUserResponse> listUsers(UUID actorId, String status, int page, int pageSize) {
        currentUserService.requireAdmin(actorId);
        PageResponse<AdminUserResponse> response = mapUsers(
                userGovernanceService.listUsers(status, page, pageSize));
        return PageResponse.of(response.items(), response.page(), response.pageSize(), response.total());
    }

    /**
     * 查询单个后台用户治理详情。
     *
     * @param actorId 当前用户主键
     * @param userId 目标用户主键
     * @return 后台用户详情
     * @author LJD
     */
    @Transactional(readOnly = true)
    public AdminUserResponse getUser(UUID actorId, UUID userId) {
        currentUserService.requireAdmin(actorId);
        return AdminUserResponse.from(userGovernanceService.getUser(userId));
    }

    /**
     * 执行路径型后台用户治理动作。
     *
     * @param actorId 当前管理员主键
     * @param userId 目标用户主键
     * @param request 动作请求
     * @param actorIp 来源 IP
     * @author LJD
     */
    @Transactional
    public void patchUser(UUID actorId, UUID userId, AdminUserActionRequest request, String actorIp) {
        transition(actorId, userId, request, actorIp);
    }

    /**
     * 执行集合兼容型后台用户治理动作。
     *
     * @param actorId 当前管理员主键
     * @param request 动作请求
     * @param actorIp 来源 IP
     * @author LJD
     */
    @Transactional
    public void patchUser(UUID actorId, AdminUserActionRequest request, String actorIp) {
        UUID userId = parseRequiredUserId(request.userId());
        transition(actorId, userId, request, actorIp);
    }

    /**
     * 查询后台审计日志。
     *
     * @param actorId 当前用户主键
     * @param targetType 目标类型筛选
     * @param targetId 目标主键筛选
     * @param action 操作动作筛选
     * @param page 请求页码
     * @param pageSize 请求每页数量
     * @return 审计日志分页
     * @author LJD
     */
    @Transactional(readOnly = true)
    public PageResponse<AdminAuditLogResponse> listAuditLogs(
            UUID actorId,
            String targetType,
            String targetId,
            String action,
            int page,
            int pageSize) {
        currentUserService.requireAdmin(actorId);
        String normalizedTargetType = normalizeTargetType(targetType);
        UUID parsedTargetId = parseOptionalUuid(targetId, "目标 ID 格式错误");
        String normalizedAction = normalizeAuditAction(action);
        int normalizedPage = normalizePage(page);
        int normalizedPageSize = normalizePageSize(pageSize);
        Page<AdminAuditLogEntity> auditLogs = adminAuditLogRepository.page(
                normalizedTargetType,
                parsedTargetId,
                normalizedAction,
                normalizedPage,
                normalizedPageSize);
        return PageResponse.of(
                auditLogs.getRecords().stream().map(AdminUserGovernanceService::toResponse).toList(),
                normalizedPage,
                normalizedPageSize,
                auditLogs.getTotal());
    }

    private void transition(UUID actorId, UUID userId, AdminUserActionRequest request, String actorIp) {
        currentUserService.requireAdmin(actorId);
        UserGovernanceAction action = parseAction(request.action());
        String reason = normalizeReason(request.reason());
        validateReason(action, reason);
        if (action == UserGovernanceAction.DISABLE && actorId.equals(userId)) {
            throw new BusinessException(ApiResultCode.BAD_REQUEST, "管理员不能禁用自己");
        }

        String reasonSummary = sanitizeReasonSummary(reason);
        boolean updated = userGovernanceService.transitionUser(userId, actorId, action, reasonSummary);
        if (!updated) {
            throw new BusinessException(ApiResultCode.CONFLICT, "用户状态已变更，请刷新后重试");
        }
        appendAuditLog(actorId, userId, action, reasonSummary, actorIp);
    }

    private void appendAuditLog(
            UUID actorId,
            UUID userId,
            UserGovernanceAction action,
            String reasonSummary,
            String actorIp) {
        AdminAuditLogEntity auditLog = new AdminAuditLogEntity();
        auditLog.setId(UUID.randomUUID());
        auditLog.setActorId(actorId);
        auditLog.setActorIp(normalizeIp(actorIp));
        auditLog.setTargetType(USER_TARGET_TYPE);
        auditLog.setTargetId(userId);
        auditLog.setAction(action.name());
        auditLog.setReasonSummary(reasonSummary);
        auditLog.setMetadata(null);
        auditLog.setCreatedAt(OffsetDateTime.now(ZoneOffset.UTC));
        adminAuditLogRepository.insert(auditLog);
    }

    private static UserGovernanceAction parseAction(String action) {
        return UserGovernanceAction.from(action)
                .orElseThrow(() -> new BusinessException(ApiResultCode.BAD_REQUEST, "操作类型不支持"));
    }

    private static UUID parseRequiredUserId(String userId) {
        if (userId == null || userId.isBlank()) {
            throw new BusinessException(ApiResultCode.BAD_REQUEST, "用户 ID 不能为空");
        }
        return parseUuid(userId, "用户 ID 格式错误");
    }

    private static UUID parseOptionalUuid(String value, String message) {
        if (value == null || value.isBlank()) {
            return null;
        }
        return parseUuid(value.trim(), message);
    }

    private static UUID parseUuid(String value, String message) {
        try {
            return UUID.fromString(value);
        } catch (IllegalArgumentException exception) {
            throw new BusinessException(ApiResultCode.BAD_REQUEST, message);
        }
    }

    private static String normalizeReason(String reason) {
        return reason == null ? "" : reason.trim();
    }

    private static void validateReason(UserGovernanceAction action, String reason) {
        if (action == UserGovernanceAction.REJECT && reason.isBlank()) {
            throw new BusinessException(ApiResultCode.BAD_REQUEST, "拒绝审核必须填写原因");
        }
    }

    private static String normalizeTargetType(String targetType) {
        if (targetType == null || targetType.isBlank()) {
            return null;
        }
        String normalized = targetType.trim().toUpperCase(Locale.ROOT);
        if (!AUDIT_TARGET_TYPES.contains(normalized)) {
            throw new BusinessException(ApiResultCode.BAD_REQUEST, "目标类型不支持");
        }
        return normalized;
    }

    private static String normalizeAuditAction(String action) {
        if (action == null || action.isBlank()) {
            return null;
        }
        String normalized = action.trim().toUpperCase(Locale.ROOT);
        if (!AUDIT_ACTIONS.contains(normalized)) {
            throw new BusinessException(ApiResultCode.BAD_REQUEST, "审计动作不支持");
        }
        return normalized;
    }

    private static String normalizeIp(String actorIp) {
        if (actorIp == null || actorIp.isBlank()) {
            return null;
        }
        String normalized = actorIp.trim();
        String ipv4Candidate = normalized.endsWith("/24")
                ? normalized.substring(0, normalized.length() - 3)
                : normalized;
        String[] octets = ipv4Candidate.split("\\.");
        if (octets.length == 4 && isIpv4(octets)) {
            return octets[0] + "." + octets[1] + "." + octets[2] + ".0/24";
        }
        if (normalized.contains(":")) {
            return maskIpv6(normalized);
        }
        return "unknown";
    }

    private static String maskIpv6(String value) {
        String addressText = value;
        int prefixIndex = value.indexOf('/');
        if (prefixIndex >= 0) {
            addressText = value.substring(0, prefixIndex);
        }
        try {
            InetAddress address = InetAddress.getByName(addressText);
            if (!(address instanceof Inet6Address)) {
                return "unknown";
            }
            byte[] network = address.getAddress();
            Arrays.fill(network, 8, network.length, (byte) 0);
            return InetAddress.getByAddress(network).getHostAddress() + "/64";
        } catch (UnknownHostException exception) {
            return "unknown";
        }
    }

    private static boolean isIpv4(String[] octets) {
        for (String octet : octets) {
            try {
                int value = Integer.parseInt(octet);
                if (value < 0 || value > 255) {
                    return false;
                }
            } catch (NumberFormatException exception) {
                return false;
            }
        }
        return true;
    }

    private static String sanitizeReasonSummary(String reason) {
        String normalized = normalizeReason(reason);
        if (normalized.isBlank()) {
            return null;
        }
        String sanitized = URL_PATTERN.matcher(normalized).replaceAll("[url]");
        sanitized = EMAIL_PATTERN.matcher(sanitized).replaceAll("[email]");
        sanitized = PHONE_PATTERN.matcher(sanitized).replaceAll("[contact]");
        sanitized = PASSWORD_HASH_PATTERN.matcher(sanitized).replaceAll("[password-hash]");
        sanitized = LABELED_SENSITIVE_VALUE_PATTERN.matcher(sanitized).replaceAll("[redacted]");
        if (sanitized.length() <= REASON_SUMMARY_MAX_LENGTH) {
            return sanitized;
        }
        return sanitized.substring(0, REASON_SUMMARY_MAX_LENGTH);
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

    private static PageResponse<AdminUserResponse> mapUsers(
            PageResponse<com.youthmemory.modules.user.service.UserGovernanceProfile> users) {
        return PageResponse.of(
                users.items().stream().map(AdminUserResponse::from).toList(),
                users.page(),
                users.pageSize(),
                users.total());
    }

    private static AdminAuditLogResponse toResponse(AdminAuditLogEntity auditLog) {
        return new AdminAuditLogResponse(
                auditLog.getId(),
                auditLog.getActorId(),
                normalizeIp(auditLog.getActorIp()),
                auditLog.getTargetType(),
                auditLog.getTargetId(),
                auditLog.getAction(),
                safeAuditActionSummary(auditLog.getAction()),
                auditLog.getCreatedAt());
    }

    private static String safeAuditActionSummary(String action) {
        if (action == null) {
            return null;
        }
        return switch (action) {
            case "APPROVE" -> "审核已通过";
            case "REJECT" -> "审核未通过";
            case "DISABLE" -> "账号已禁用";
            case "ENABLE" -> "账号已恢复";
            case "HIDE" -> "内容已隐藏";
            case "RESTORE" -> "内容已恢复";
            case "INVITE_CREATE" -> "邀请码已创建";
            case "INVITE_DISABLE" -> "邀请码已停用";
            case "DELETE_REQUEST" -> "删除请求已处理";
            case "MEDIA_DELETE" -> "媒体已删除";
            default -> null;
        };
    }
}
