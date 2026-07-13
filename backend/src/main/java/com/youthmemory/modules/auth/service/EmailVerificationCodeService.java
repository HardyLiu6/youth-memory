package com.youthmemory.modules.auth.service;

import com.github.benmanes.caffeine.cache.Cache;
import com.github.benmanes.caffeine.cache.Caffeine;
import com.youthmemory.common.api.ApiResultCode;
import com.youthmemory.common.exception.BusinessException;
import com.youthmemory.modules.auth.config.AdmissionProperties;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.HexFormat;
import java.util.Locale;
import java.util.Objects;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

/**
 * 邮箱验证码服务，负责生成、发送、限流和一次性消费邮箱验证码。
 *
 * @author LJD
 */
@Service
public class EmailVerificationCodeService {

    private static final int CODE_UPPER_BOUND = 1_000_000;
    private static final int CACHE_MAXIMUM_SIZE = 100_000;
    private static final Duration SEND_HISTORY_RETENTION = Duration.ofHours(1);
    private static final String DIGEST_ALGORITHM = "SHA-256";

    private final AdmissionProperties properties;
    private final EmailCodeSender emailCodeSender;
    private final Clock clock;
    private final SecureRandom secureRandom;
    private final Cache<String, VerificationRecord> codeCache;
    private final Cache<String, SendHistory> sendHistoryCache;

    /**
     * 创建生产邮箱验证码服务。
     *
     * @param properties 准入配置
     * @param emailCodeSender 邮箱验证码发送端口
     * @author LJD
     */
    @Autowired
    public EmailVerificationCodeService(AdmissionProperties properties, EmailCodeSender emailCodeSender) {
        this(properties, emailCodeSender, Clock.systemUTC(), new SecureRandom());
    }

    /**
     * 创建可注入时间与随机源的邮箱验证码服务。
     *
     * @param properties 准入配置
     * @param emailCodeSender 邮箱验证码发送端口
     * @param clock 当前时间来源
     * @param secureRandom 安全随机数来源
     * @author LJD
     */
    public EmailVerificationCodeService(
            AdmissionProperties properties,
            EmailCodeSender emailCodeSender,
            Clock clock,
            SecureRandom secureRandom) {
        this.properties = Objects.requireNonNull(properties, "properties must not be null");
        this.emailCodeSender = Objects.requireNonNull(emailCodeSender, "emailCodeSender must not be null");
        this.clock = Objects.requireNonNull(clock, "clock must not be null");
        this.secureRandom = Objects.requireNonNull(secureRandom, "secureRandom must not be null");
        this.codeCache = Caffeine.newBuilder()
                .maximumSize(CACHE_MAXIMUM_SIZE)
                .expireAfterWrite(Duration.ofSeconds(emailCodeTtlSeconds()))
                .build();
        this.sendHistoryCache = Caffeine.newBuilder()
                .maximumSize(CACHE_MAXIMUM_SIZE)
                .expireAfterAccess(SEND_HISTORY_RETENTION)
                .build();
    }

    /**
     * 为指定邮箱生成并发送验证码。
     *
     * @param email 用户输入邮箱
     * @author LJD
     */
    public void requestCode(String email) {
        String normalizedEmail = normalizeEmail(email);
        Instant now = clock.instant();
        SendHistory sendHistory = sendHistoryCache.get(normalizedEmail, ignored -> new SendHistory());

        synchronized (sendHistory) {
            sendHistory.pruneBefore(now.minus(SEND_HISTORY_RETENTION));
            if (sendHistory.isLockedAt(now)) {
                throw new BusinessException(ApiResultCode.TOO_MANY_REQUESTS);
            }
            if (sendHistory.isWithinResendWindow(now, emailCodeResendSeconds())) {
                throw new BusinessException(ApiResultCode.TOO_MANY_REQUESTS);
            }
            if (sendHistory.count() >= emailCodeHourlyLimit()) {
                throw new BusinessException(ApiResultCode.TOO_MANY_REQUESTS);
            }

            String code = generateCode();
            VerificationRecord record = new VerificationRecord(
                    hashCode(normalizedEmail, code),
                    now.plusSeconds(emailCodeTtlSeconds()));
            emailCodeSender.sendCode(normalizedEmail, code);
            sendHistory.record(now);
            codeCache.put(normalizedEmail, record);
        }
    }

    /**
     * 校验并消费指定邮箱的验证码，成功后验证码立即失效。
     *
     * @param email 用户输入邮箱
     * @param code 用户输入验证码
     * @author LJD
     */
    public void consumeCode(String email, String code) {
        String normalizedEmail = normalizeEmail(email);
        String trimmedCode = normalizeCode(code);
        SendHistory sendHistory = sendHistoryCache.get(normalizedEmail, ignored -> new SendHistory());

        synchronized (sendHistory) {
            Instant now = clock.instant();
            if (sendHistory.isLockedAt(now)) {
                throw new BusinessException(ApiResultCode.TOO_MANY_REQUESTS);
            }
            VerificationRecord record = codeCache.getIfPresent(normalizedEmail);
            if (record == null) {
                throw invalidCodeException();
            }

            if (record.isExpired(now)) {
                codeCache.invalidate(normalizedEmail);
                throw invalidCodeException();
            }
            if (!hashMatches(record.codeHash(), hashCode(normalizedEmail, trimmedCode))) {
                if (record.registerFailure(emailCodeMaxAttempts())) {
                    sendHistory.lockUntil(record.expiresAt());
                    throw new BusinessException(ApiResultCode.TOO_MANY_REQUESTS);
                }
                throw invalidCodeException();
            }
            codeCache.invalidate(normalizedEmail);
        }
    }

    private String generateCode() {
        return String.format(Locale.ROOT, "%06d", secureRandom.nextInt(CODE_UPPER_BOUND));
    }

    private int emailCodeTtlSeconds() {
        return Math.max(1, properties.getEmailCodeTtlSeconds());
    }

    private int emailCodeResendSeconds() {
        return Math.max(0, properties.getEmailCodeResendSeconds());
    }

    private int emailCodeHourlyLimit() {
        return Math.max(1, properties.getEmailCodeHourlyLimit());
    }

    private int emailCodeMaxAttempts() {
        return Math.max(1, properties.getEmailCodeMaxAttempts());
    }

    private static String normalizeEmail(String email) {
        if (email == null || email.trim().isEmpty()) {
            throw new BusinessException(ApiResultCode.BAD_REQUEST, "邮箱不能为空");
        }
        return email.trim().toLowerCase(Locale.ROOT);
    }

    private static String normalizeCode(String code) {
        if (code == null || code.trim().isEmpty()) {
            throw invalidCodeException();
        }
        return code.trim();
    }

    private static String hashCode(String normalizedEmail, String code) {
        try {
            MessageDigest digest = MessageDigest.getInstance(DIGEST_ALGORITHM);
            byte[] hash = digest.digest((normalizedEmail + ":" + code).getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(hash);
        } catch (NoSuchAlgorithmException exception) {
            throw new IllegalStateException("Unable to initialize email-code hash service", exception);
        }
    }

    private static boolean hashMatches(String expectedHash, String actualHash) {
        return MessageDigest.isEqual(
                expectedHash.getBytes(StandardCharsets.UTF_8),
                actualHash.getBytes(StandardCharsets.UTF_8));
    }

    private static BusinessException invalidCodeException() {
        return new BusinessException(ApiResultCode.BAD_REQUEST, "邮箱验证码无效或已过期");
    }

    private static final class VerificationRecord {

        private final String codeHash;
        private final Instant expiresAt;
        private int failedAttempts;

        private VerificationRecord(String codeHash, Instant expiresAt) {
            this.codeHash = codeHash;
            this.expiresAt = expiresAt;
        }

        private String codeHash() {
            return codeHash;
        }

        private boolean isExpired(Instant now) {
            return !now.isBefore(expiresAt);
        }

        private Instant expiresAt() {
            return expiresAt;
        }

        private boolean registerFailure(int maxAttempts) {
            failedAttempts += 1;
            return failedAttempts >= maxAttempts;
        }
    }

    private static final class SendHistory {

        private final Deque<Instant> sentAt = new ArrayDeque<>();
        private Instant lockedUntil;

        private void pruneBefore(Instant cutoff) {
            while (!sentAt.isEmpty() && !sentAt.peekFirst().isAfter(cutoff)) {
                sentAt.removeFirst();
            }
        }

        private boolean isLockedAt(Instant now) {
            if (lockedUntil == null) {
                return false;
            }
            if (now.isBefore(lockedUntil)) {
                return true;
            }
            lockedUntil = null;
            return false;
        }

        private void lockUntil(Instant lockedUntil) {
            this.lockedUntil = lockedUntil;
        }

        private boolean isWithinResendWindow(Instant now, int resendSeconds) {
            Instant lastSentAt = sentAt.peekLast();
            return lastSentAt != null && lastSentAt.plusSeconds(resendSeconds).isAfter(now);
        }

        private int count() {
            return sentAt.size();
        }

        private void record(Instant now) {
            sentAt.addLast(now);
        }
    }
}
