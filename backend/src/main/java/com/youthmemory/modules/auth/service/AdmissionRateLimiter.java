package com.youthmemory.modules.auth.service;

import com.github.benmanes.caffeine.cache.Cache;
import com.github.benmanes.caffeine.cache.Caffeine;
import com.youthmemory.common.api.ApiResultCode;
import com.youthmemory.common.exception.BusinessException;
import com.youthmemory.modules.auth.config.AdmissionProperties;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Locale;
import java.util.Objects;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

/**
 * 成员准入限流服务，按准入场景和稳定主体键限制短时间内的重复写入尝试。
 *
 * @author LJD
 */
@Service
public class AdmissionRateLimiter {

    private static final int CACHE_MAXIMUM_SIZE = 100_000;
    private static final Duration WINDOW = Duration.ofMinutes(1);
    private static final String UNKNOWN_REMOTE_ADDRESS = "unknown";

    private final AdmissionProperties properties;
    private final Clock clock;
    private final Cache<String, WindowCounter> counters;

    /**
     * 创建生产准入限流服务。
     *
     * @param properties 准入配置
     * @author LJD
     */
    @Autowired
    public AdmissionRateLimiter(AdmissionProperties properties) {
        this(properties, Clock.systemUTC());
    }

    /**
     * 创建可注入时间来源的准入限流服务。
     *
     * @param properties 准入配置
     * @param clock 当前时间来源
     * @author LJD
     */
    public AdmissionRateLimiter(AdmissionProperties properties, Clock clock) {
        this.properties = Objects.requireNonNull(properties, "properties must not be null");
        this.clock = Objects.requireNonNull(clock, "clock must not be null");
        this.counters = Caffeine.newBuilder()
                .maximumSize(CACHE_MAXIMUM_SIZE)
                .build();
    }

    /**
     * 校验注册尝试是否超过每分钟限制。
     *
     * @param email 用户输入邮箱
     * @param remoteAddress 客户端地址，可为空
     * @author LJD
     */
    public void checkRegister(String email, String remoteAddress) {
        check("register", emailRemoteKey(email, remoteAddress), effectiveLimit(properties.getRegisterMinuteLimit()));
    }

    /**
     * 校验登录尝试是否超过每分钟限制。
     *
     * @param email 用户输入邮箱
     * @param remoteAddress 客户端地址，可为空
     * @author LJD
     */
    public void checkLogin(String email, String remoteAddress) {
        check("login", emailRemoteKey(email, remoteAddress), effectiveLimit(properties.getLoginMinuteLimit()));
    }

    /**
     * 校验被拒账号重新提交尝试是否超过每分钟限制。
     *
     * @param userId 当前用户主键
     * @author LJD
     */
    public void checkReapply(UUID userId) {
        check("reapply", normalizeUserId(userId), effectiveLimit(properties.getReapplyMinuteLimit()));
    }

    /**
     * 校验后台准入写操作是否超过每分钟限制。
     *
     * @param adminId 管理员主键
     * @author LJD
     */
    public void checkAdminWrite(UUID adminId) {
        check("admin-write", normalizeUserId(adminId), effectiveLimit(properties.getAdminWriteMinuteLimit()));
    }

    private void check(String scope, String subjectKey, int limit) {
        Instant now = clock.instant();
        String cacheKey = scope + ":" + subjectKey;
        WindowCounter counter = counters.get(cacheKey, ignored -> new WindowCounter(now));
        synchronized (counter) {
            counter.register(now, limit);
        }
    }

    private static String emailRemoteKey(String email, String remoteAddress) {
        return normalizeEmail(email) + "|" + normalizeRemoteAddress(remoteAddress);
    }

    private static String normalizeEmail(String email) {
        if (email == null || email.trim().isEmpty()) {
            throw new BusinessException(ApiResultCode.BAD_REQUEST, "邮箱不能为空");
        }
        return email.trim().toLowerCase(Locale.ROOT);
    }

    private static String normalizeRemoteAddress(String remoteAddress) {
        if (remoteAddress == null || remoteAddress.trim().isEmpty()) {
            return UNKNOWN_REMOTE_ADDRESS;
        }
        return remoteAddress.trim().toLowerCase(Locale.ROOT);
    }

    private static String normalizeUserId(UUID userId) {
        if (userId == null) {
            throw new BusinessException(ApiResultCode.BAD_REQUEST, "用户不能为空");
        }
        return userId.toString();
    }

    private static int effectiveLimit(int configuredLimit) {
        return Math.max(1, configuredLimit);
    }

    private static final class WindowCounter {

        private Instant windowStartedAt;
        private int count;

        private WindowCounter(Instant windowStartedAt) {
            this.windowStartedAt = windowStartedAt;
        }

        private void register(Instant now, int limit) {
            if (now.isBefore(windowStartedAt) || !now.isBefore(windowStartedAt.plus(WINDOW))) {
                windowStartedAt = now;
                count = 0;
            }
            if (count >= limit) {
                throw new BusinessException(ApiResultCode.TOO_MANY_REQUESTS);
            }
            count += 1;
        }
    }
}
