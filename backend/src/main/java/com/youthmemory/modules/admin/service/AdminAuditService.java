package com.youthmemory.modules.admin.service;

import com.youthmemory.modules.admin.entity.AdminAuditLogEntity;
import com.youthmemory.modules.admin.repository.AdminAuditLogRepository;
import java.net.Inet6Address;
import java.net.InetAddress;
import java.net.UnknownHostException;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.Arrays;
import java.util.UUID;
import java.util.regex.Pattern;
import org.springframework.stereotype.Service;

/**
 * 共享后台审计服务，负责敏感信息清洗和审计日志追加。
 *
 * @author LJD
 */
@Service
public class AdminAuditService {

    private static final int REASON_SUMMARY_MAX_LENGTH = 200;
    private static final Pattern EMAIL_PATTERN =
            Pattern.compile("[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}");
    private static final Pattern URL_PATTERN = Pattern.compile(
            "(?:[A-Za-z][A-Za-z0-9+.-]*:)?//\\S+", Pattern.CASE_INSENSITIVE);
    private static final Pattern PHONE_PATTERN = Pattern.compile("(?<!\\d)1[3-9]\\d{9}(?!\\d)");
    private static final Pattern PASSWORD_HASH_PATTERN = Pattern.compile(
            "(?i)(?:\\{(?:bcrypt|argon2)})?(?:"
                    + "\\$2[aby]\\$\\d{2}\\$[./A-Za-z0-9]{53}"
                    + "|\\$argon2(?:id|i|d)\\$[^\\s，,;；。]+)");
    private static final Pattern HEX_HMAC_PATTERN =
            Pattern.compile("(?i)(?<![0-9a-f])[0-9a-f]{64}(?![0-9a-f])");
    private static final Pattern URL_SAFE_TOKEN_PATTERN = Pattern.compile(
            "(?<![A-Za-z0-9_-])[A-Za-z0-9_-]{22}(?![A-Za-z0-9_-])");
    private static final Pattern LABELED_SENSITIVE_VALUE_PATTERN = Pattern.compile(
            "(?iu)(?:password|invite(?:\\s*code)?|token|verification\\s*code|bucket(?:\\s*name)?|"
                    + "object(?:\\s*key)?|sha256|wechat(?:\\s*id)?|qq|"
                    + "phone|email|contact|url|link|密码|邀请码|验证码|微信(?:号)?|联系方式|邮箱|手机号|电话|"
                    + "链接|抖音|微博|小红书)"
                    + "\\s*(?:[:=：]|是|为)?\\s*[^\\s，,;；。]{1,128}");

    private final AdminAuditLogRepository adminAuditLogRepository;

    /**
     * 创建共享后台审计服务。
     *
     * @param adminAuditLogRepository 管理员审计日志仓储
     * @author LJD
     */
    public AdminAuditService(AdminAuditLogRepository adminAuditLogRepository) {
        this.adminAuditLogRepository = adminAuditLogRepository;
    }

    /**
     * 清洗操作原因和来源 IP 后追加一条后台审计日志。
     *
     * @param actorId 操作管理员主键
     * @param actorIp 来源 IP
     * @param targetType 目标类型
     * @param targetId 目标主键
     * @param action 操作动作
     * @param reason 操作原因原文
     * @author LJD
     */
    public void append(
            UUID actorId,
            String actorIp,
            String targetType,
            UUID targetId,
            String action,
            String reason) {
        AdminAuditLogEntity auditLog = new AdminAuditLogEntity();
        auditLog.setId(UUID.randomUUID());
        auditLog.setActorId(actorId);
        auditLog.setActorIp(sanitizeIp(actorIp));
        auditLog.setTargetType(targetType);
        auditLog.setTargetId(targetId);
        auditLog.setAction(action);
        auditLog.setReasonSummary(sanitizeReasonSummary(reason));
        auditLog.setMetadata(null);
        auditLog.setCreatedAt(OffsetDateTime.now(ZoneOffset.UTC));
        adminAuditLogRepository.insert(auditLog);
    }

    /**
     * 将自由文本原因清洗为长度受控的安全摘要。
     *
     * @param reason 操作原因原文
     * @return 安全原因摘要，空原因返回 {@code null}
     * @author LJD
     */
    public String sanitizeReasonSummary(String reason) {
        String normalized = reason == null ? "" : reason.trim();
        if (normalized.isBlank()) {
            return null;
        }
        String sanitized = URL_PATTERN.matcher(normalized).replaceAll("[url]");
        sanitized = EMAIL_PATTERN.matcher(sanitized).replaceAll("[email]");
        sanitized = PHONE_PATTERN.matcher(sanitized).replaceAll("[contact]");
        sanitized = PASSWORD_HASH_PATTERN.matcher(sanitized).replaceAll("[password-hash]");
        sanitized = LABELED_SENSITIVE_VALUE_PATTERN.matcher(sanitized).replaceAll("[redacted]");
        sanitized = HEX_HMAC_PATTERN.matcher(sanitized).replaceAll("[hmac]");
        sanitized = URL_SAFE_TOKEN_PATTERN.matcher(sanitized).replaceAll("[token]");
        if (sanitized.length() <= REASON_SUMMARY_MAX_LENGTH) {
            return sanitized;
        }
        return sanitized.substring(0, REASON_SUMMARY_MAX_LENGTH);
    }

    /**
     * 将来源 IP 清洗为不包含主机标识的网段。
     *
     * @param actorIp 来源 IP
     * @return IPv4 /24、IPv6 /64、{@code unknown} 或 {@code null}
     * @author LJD
     */
    public String sanitizeIp(String actorIp) {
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
}
