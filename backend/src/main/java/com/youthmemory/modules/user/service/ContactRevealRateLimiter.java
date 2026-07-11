package com.youthmemory.modules.user.service;

import com.youthmemory.common.api.ApiResultCode;
import com.youthmemory.common.exception.BusinessException;
import com.youthmemory.modules.user.repository.ContactViewLogRepository;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

/**
 * 联系方式明文查看频率限制器。
 *
 * @author LJD
 */
@Service
public class ContactRevealRateLimiter {

    private static final Duration REVEAL_INTERVAL = Duration.ofMinutes(5);
    private static final long DAILY_LIMIT = 20;

    private final ContactViewLogRepository viewLogRepository;
    private final Clock clock;

    /**
     * 使用系统 UTC 时钟创建限流器。
     *
     * @param viewLogRepository 查看日志仓储
     * @author LJD
     */
    @Autowired
    public ContactRevealRateLimiter(ContactViewLogRepository viewLogRepository) {
        this(viewLogRepository, Clock.systemUTC());
    }

    /**
     * 使用指定时钟创建限流器，便于验证时间边界。
     *
     * @param viewLogRepository 查看日志仓储
     * @param clock 时钟
     * @author LJD
     */
    public ContactRevealRateLimiter(ContactViewLogRepository viewLogRepository, Clock clock) {
        this.viewLogRepository = viewLogRepository;
        this.clock = clock;
    }

    /**
     * 校验一次联系方式查看是否满足五分钟间隔和 UTC 每日上限。
     *
     * @param viewerId 查看者主键
     * @param targetUserId 目标用户主键
     * @param contactType 联系方式类型
     * @throws BusinessException 超出任一频率限制时抛出
     * @author LJD
     */
    public void checkAllowed(UUID viewerId, UUID targetUserId, ContactType contactType) {
        Instant now = clock.instant();
        if (viewLogRepository.countSince(viewerId, targetUserId, contactType, now.minus(REVEAL_INTERVAL)) >= 1) {
            throw new BusinessException(ApiResultCode.TOO_MANY_REQUESTS);
        }

        LocalDate utcDate = now.atZone(ZoneOffset.UTC).toLocalDate();
        Instant dayStart = utcDate.atStartOfDay(ZoneOffset.UTC).toInstant();
        Instant dayEnd = utcDate.plusDays(1).atStartOfDay(ZoneOffset.UTC).toInstant();
        if (viewLogRepository.countForUtcDay(viewerId, dayStart, dayEnd) >= DAILY_LIMIT) {
            throw new BusinessException(ApiResultCode.TOO_MANY_REQUESTS);
        }
    }
}
