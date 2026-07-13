package com.youthmemory.modules.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.youthmemory.common.api.ApiResultCode;
import com.youthmemory.common.exception.BusinessException;
import com.youthmemory.modules.auth.config.AdmissionProperties;
import com.youthmemory.modules.auth.service.AdmissionRateLimiter;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class AdmissionRateLimiterTest {

    @Test
    void registerAttemptsAreLimitedPerNormalizedEmailAndRemoteAddress() {
        AdmissionProperties properties = properties();
        properties.setRegisterMinuteLimit(2);
        MutableClock clock = new MutableClock();
        AdmissionRateLimiter limiter = new AdmissionRateLimiter(properties, clock);

        limiter.checkRegister(" User@Example.COM ", " 203.0.113.10 ");
        limiter.checkRegister("user@example.com", "203.0.113.10");

        assertTooManyRequests(() -> limiter.checkRegister("USER@example.com", "203.0.113.10"));
        assertThatCode(() -> limiter.checkRegister("user@example.com", "203.0.113.11"))
                .doesNotThrowAnyException();
    }

    @Test
    void loginAttemptsAreLimitedPerNormalizedEmailAndRemoteAddress() {
        AdmissionProperties properties = properties();
        properties.setLoginMinuteLimit(1);
        MutableClock clock = new MutableClock();
        AdmissionRateLimiter limiter = new AdmissionRateLimiter(properties, clock);

        limiter.checkLogin(" User@Example.COM ", " ");

        assertTooManyRequests(() -> limiter.checkLogin("user@example.com", null));
        assertThatCode(() -> limiter.checkLogin("user@example.com", "203.0.113.20"))
                .doesNotThrowAnyException();
    }

    @Test
    void reapplyAttemptsAreLimitedPerUserId() {
        AdmissionProperties properties = properties();
        properties.setReapplyMinuteLimit(1);
        MutableClock clock = new MutableClock();
        AdmissionRateLimiter limiter = new AdmissionRateLimiter(properties, clock);
        UUID userId = UUID.fromString("00000000-0000-0000-0000-000000000201");

        limiter.checkReapply(userId);

        assertTooManyRequests(() -> limiter.checkReapply(userId));
        assertThatCode(() -> limiter.checkReapply(UUID.fromString("00000000-0000-0000-0000-000000000202")))
                .doesNotThrowAnyException();
    }

    @Test
    void adminAdmissionWritesAreLimitedPerAdminId() {
        AdmissionProperties properties = properties();
        properties.setAdminWriteMinuteLimit(2);
        MutableClock clock = new MutableClock();
        AdmissionRateLimiter limiter = new AdmissionRateLimiter(properties, clock);
        UUID adminId = UUID.fromString("00000000-0000-0000-0000-000000000301");

        limiter.checkAdminWrite(adminId);
        limiter.checkAdminWrite(adminId);

        assertTooManyRequests(() -> limiter.checkAdminWrite(adminId));
        assertThatCode(() -> limiter.checkAdminWrite(UUID.fromString("00000000-0000-0000-0000-000000000302")))
                .doesNotThrowAnyException();
    }

    @Test
    void limitsResetAfterOneMinuteUsingInjectedClock() {
        AdmissionProperties properties = properties();
        properties.setRegisterMinuteLimit(1);
        MutableClock clock = new MutableClock();
        AdmissionRateLimiter limiter = new AdmissionRateLimiter(properties, clock);

        limiter.checkRegister("user@example.com", "203.0.113.10");
        assertTooManyRequests(() -> limiter.checkRegister("user@example.com", "203.0.113.10"));

        clock.advance(Duration.ofSeconds(61));

        assertThatCode(() -> limiter.checkRegister("user@example.com", "203.0.113.10"))
                .doesNotThrowAnyException();
    }

    @Test
    void nullEmailIsRejectedBeforeCreatingRateLimitState() {
        AdmissionRateLimiter limiter = new AdmissionRateLimiter(properties(), new MutableClock());

        assertBadRequest(() -> limiter.checkRegister(null, "203.0.113.10"), "邮箱不能为空");
    }

    @Test
    void blankEmailIsRejectedBeforeCreatingRateLimitState() {
        AdmissionRateLimiter limiter = new AdmissionRateLimiter(properties(), new MutableClock());

        assertBadRequest(() -> limiter.checkLogin("  ", "203.0.113.10"), "邮箱不能为空");
    }

    @Test
    void nullUserIdIsRejectedForUserAndAdminScopes() {
        AdmissionRateLimiter limiter = new AdmissionRateLimiter(properties(), new MutableClock());

        assertBadRequest(() -> limiter.checkReapply(null), "用户不能为空");
        assertBadRequest(() -> limiter.checkAdminWrite(null), "用户不能为空");
    }

    @Test
    void clockRollbackStartsANewWindowInsteadOfPermanentlyBlockingSubject() {
        AdmissionProperties properties = properties();
        properties.setLoginMinuteLimit(1);
        MutableClock clock = new MutableClock();
        AdmissionRateLimiter limiter = new AdmissionRateLimiter(properties, clock);
        limiter.checkLogin("user@example.com", null);

        clock.advance(Duration.ofSeconds(-1));

        assertThatCode(() -> limiter.checkLogin("user@example.com", null)).doesNotThrowAnyException();
        assertTooManyRequests(() -> limiter.checkLogin("user@example.com", null));
    }

    private static AdmissionProperties properties() {
        AdmissionProperties properties = new AdmissionProperties();
        properties.setInviteCodePepper("test-pepper");
        properties.setRegisterMinuteLimit(5);
        properties.setLoginMinuteLimit(10);
        properties.setReapplyMinuteLimit(3);
        properties.setAdminWriteMinuteLimit(60);
        return properties;
    }

    private static void assertTooManyRequests(Runnable action) {
        assertThatThrownBy(action::run)
                .isInstanceOfSatisfying(BusinessException.class, exception ->
                        assertThat(exception.getResultCode()).isEqualTo(ApiResultCode.TOO_MANY_REQUESTS));
    }

    private static void assertBadRequest(Runnable action, String message) {
        assertThatThrownBy(action::run)
                .isInstanceOfSatisfying(BusinessException.class, exception -> {
                    assertThat(exception.getResultCode()).isEqualTo(ApiResultCode.BAD_REQUEST);
                    assertThat(exception.getMessage()).isEqualTo(message);
                });
    }

    private static final class MutableClock extends Clock {

        private Instant instant = Instant.parse("2026-07-09T00:00:00Z");

        @Override
        public ZoneId getZone() {
            return ZoneId.of("UTC");
        }

        @Override
        public Clock withZone(ZoneId zone) {
            return this;
        }

        @Override
        public Instant instant() {
            return instant;
        }

        private void advance(Duration duration) {
            instant = instant.plus(duration);
        }
    }
}
