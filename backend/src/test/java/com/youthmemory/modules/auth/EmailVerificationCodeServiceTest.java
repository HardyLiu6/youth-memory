package com.youthmemory.modules.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.youthmemory.common.api.ApiResultCode;
import com.youthmemory.common.exception.BusinessException;
import com.youthmemory.modules.auth.config.AdmissionProperties;
import com.youthmemory.modules.auth.service.EmailCodeSender;
import com.youthmemory.modules.auth.service.EmailVerificationCodeService;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.Test;

class EmailVerificationCodeServiceTest {

    @Test
    void requestCodeRejectsNullEmailWithoutSendingCode() {
        FakeEmailCodeSender sender = new FakeEmailCodeSender();
        EmailVerificationCodeService service = service(properties(), sender, new MutableClock());

        assertBadRequestWithMessage(() -> service.requestCode(null), "邮箱不能为空");
        assertThat(sender.sentCodes()).isEmpty();
    }

    @Test
    void requestCodeRejectsBlankEmailWithoutSendingCode() {
        FakeEmailCodeSender sender = new FakeEmailCodeSender();
        EmailVerificationCodeService service = service(properties(), sender, new MutableClock());

        assertBadRequestWithMessage(() -> service.requestCode("  "), "邮箱不能为空");
        assertThat(sender.sentCodes()).isEmpty();
    }

    @Test
    void consumeCodeRejectsNullCodeWithoutConsumingValidCode() {
        FakeEmailCodeSender sender = new FakeEmailCodeSender();
        EmailVerificationCodeService service = service(properties(), sender, new MutableClock());
        service.requestCode("user@example.com");
        String validCode = sender.lastCode();

        assertBadRequestWithMessage(() -> service.consumeCode("user@example.com", null), "邮箱验证码无效或已过期");
        assertThatCode(() -> service.consumeCode("user@example.com", validCode)).doesNotThrowAnyException();
    }

    @Test
    void consumeCodeRejectsBlankCodeWithoutConsumingValidCode() {
        FakeEmailCodeSender sender = new FakeEmailCodeSender();
        EmailVerificationCodeService service = service(properties(), sender, new MutableClock());
        service.requestCode("user@example.com");
        String validCode = sender.lastCode();

        assertBadRequestWithMessage(() -> service.consumeCode("user@example.com", "  "), "邮箱验证码无效或已过期");
        assertThatCode(() -> service.consumeCode("user@example.com", validCode)).doesNotThrowAnyException();
    }

    @Test
    void requestCodeGeneratesSixDigitCodeAndSendsToNormalizedEmail() {
        MutableClock clock = new MutableClock();
        FakeEmailCodeSender sender = new FakeEmailCodeSender();
        EmailVerificationCodeService service = service(properties(), sender, clock);

        service.requestCode(" User@Example.COM ");

        assertThat(sender.sentCodes()).singleElement().satisfies(sent -> {
            assertThat(sent.email()).isEqualTo("user@example.com");
            assertThat(sent.code()).matches("\\d{6}");
        });
    }

    @Test
    void requestCodeRejectsSameNormalizedEmailInsideResendWindow() {
        MutableClock clock = new MutableClock();
        FakeEmailCodeSender sender = new FakeEmailCodeSender();
        AdmissionProperties properties = properties();
        properties.setEmailCodeResendSeconds(60);
        EmailVerificationCodeService service = service(properties, sender, clock);

        service.requestCode(" User@Example.COM ");
        clock.advance(Duration.ofSeconds(30));

        assertThatThrownBy(() -> service.requestCode("user@example.com"))
                .isInstanceOfSatisfying(BusinessException.class, exception ->
                        assertThat(exception.getResultCode()).isEqualTo(ApiResultCode.TOO_MANY_REQUESTS));
        assertThat(sender.sentCodes()).hasSize(1);
    }

    @Test
    void requestCodeRejectsEmailAfterHourlyLimitIsExceeded() {
        MutableClock clock = new MutableClock();
        FakeEmailCodeSender sender = new FakeEmailCodeSender();
        AdmissionProperties properties = properties();
        properties.setEmailCodeHourlyLimit(2);
        properties.setEmailCodeResendSeconds(0);
        EmailVerificationCodeService service = service(properties, sender, clock);

        service.requestCode("user@example.com");
        clock.advance(Duration.ofSeconds(1));
        service.requestCode("user@example.com");
        clock.advance(Duration.ofSeconds(1));

        assertThatThrownBy(() -> service.requestCode("user@example.com"))
                .isInstanceOfSatisfying(BusinessException.class, exception ->
                        assertThat(exception.getResultCode()).isEqualTo(ApiResultCode.TOO_MANY_REQUESTS));
        assertThat(sender.sentCodes()).hasSize(2);
    }

    @Test
    void consumeCodeLocksVerificationAfterMaxWrongAttempts() {
        MutableClock clock = new MutableClock();
        FakeEmailCodeSender sender = new FakeEmailCodeSender();
        AdmissionProperties properties = properties();
        properties.setEmailCodeMaxAttempts(2);
        EmailVerificationCodeService service = service(properties, sender, clock);

        service.requestCode("user@example.com");
        String correctCode = sender.lastCode();
        String wrongCode = differentSixDigitCode(correctCode);

        assertThatThrownBy(() -> service.consumeCode("user@example.com", wrongCode))
                .isInstanceOfSatisfying(BusinessException.class, exception ->
                        assertThat(exception.getResultCode()).isEqualTo(ApiResultCode.BAD_REQUEST));
        assertThatThrownBy(() -> service.consumeCode("user@example.com", wrongCode))
                .isInstanceOfSatisfying(BusinessException.class, exception ->
                        assertThat(exception.getResultCode()).isEqualTo(ApiResultCode.TOO_MANY_REQUESTS));
        assertThatThrownBy(() -> service.consumeCode("user@example.com", correctCode))
                .isInstanceOfSatisfying(BusinessException.class, exception ->
                        assertThat(exception.getResultCode()).isEqualTo(ApiResultCode.TOO_MANY_REQUESTS));
    }

    @Test
    void consumeCodeRejectsExpiredCode() {
        MutableClock clock = new MutableClock();
        FakeEmailCodeSender sender = new FakeEmailCodeSender();
        AdmissionProperties properties = properties();
        properties.setEmailCodeTtlSeconds(30);
        EmailVerificationCodeService service = service(properties, sender, clock);

        service.requestCode("user@example.com");
        String code = sender.lastCode();
        clock.advance(Duration.ofSeconds(31));

        assertThatThrownBy(() -> service.consumeCode("user@example.com", code))
                .isInstanceOfSatisfying(BusinessException.class, exception ->
                        assertThat(exception.getResultCode()).isEqualTo(ApiResultCode.BAD_REQUEST));
    }

    @Test
    void consumeCodeCanOnlySucceedOnce() {
        MutableClock clock = new MutableClock();
        FakeEmailCodeSender sender = new FakeEmailCodeSender();
        EmailVerificationCodeService service = service(properties(), sender, clock);

        service.requestCode("user@example.com");
        String code = sender.lastCode();

        assertThatCode(() -> service.consumeCode("user@example.com", code)).doesNotThrowAnyException();
        assertThatThrownBy(() -> service.consumeCode("user@example.com", code))
                .isInstanceOfSatisfying(BusinessException.class, exception ->
                        assertThat(exception.getResultCode()).isEqualTo(ApiResultCode.BAD_REQUEST));
    }

    @Test
    void consumeCodeOnlySucceedsOnceWhenTwoConsumersRace() throws InterruptedException {
        BlockingClock clock = new BlockingClock();
        FakeEmailCodeSender sender = new FakeEmailCodeSender();
        EmailVerificationCodeService service = service(properties(), sender, clock);

        service.requestCode("user@example.com");
        String code = sender.lastCode();
        AtomicInteger successfulConsumes = new AtomicInteger();
        AtomicInteger rejectedConsumes = new AtomicInteger();
        AtomicReference<Throwable> unexpectedFailure = new AtomicReference<>();
        Runnable consume = () -> {
            try {
                service.consumeCode("user@example.com", code);
                successfulConsumes.incrementAndGet();
            } catch (BusinessException exception) {
                if (exception.getResultCode() == ApiResultCode.BAD_REQUEST) {
                    rejectedConsumes.incrementAndGet();
                } else {
                    unexpectedFailure.set(exception);
                }
            } catch (Throwable throwable) {
                unexpectedFailure.set(throwable);
            }
        };

        clock.blockNextInstantCall();
        Thread firstConsumer = new Thread(consume, "first-email-code-consumer");
        Thread secondConsumer = new Thread(consume, "second-email-code-consumer");
        firstConsumer.start();
        assertThat(clock.awaitBlockedInstant()).isTrue();
        secondConsumer.start();
        awaitThreadBlocked(secondConsumer);
        clock.releaseBlockedInstant();
        firstConsumer.join(TimeUnit.SECONDS.toMillis(5));
        secondConsumer.join(TimeUnit.SECONDS.toMillis(5));

        assertThat(unexpectedFailure.get()).isNull();
        assertThat(firstConsumer.isAlive()).isFalse();
        assertThat(secondConsumer.isAlive()).isFalse();
        assertThat(successfulConsumes.get()).isEqualTo(1);
        assertThat(rejectedConsumes.get()).isEqualTo(1);
    }

    @Test
    void maxWrongAttemptsLocksEmailUntilCurrentCodeExpires() {
        MutableClock clock = new MutableClock();
        FakeEmailCodeSender sender = new FakeEmailCodeSender();
        AdmissionProperties properties = properties();
        properties.setEmailCodeTtlSeconds(300);
        properties.setEmailCodeResendSeconds(30);
        properties.setEmailCodeMaxAttempts(2);
        EmailVerificationCodeService service = service(properties, sender, clock);

        service.requestCode("user@example.com");
        String correctCode = sender.lastCode();
        String wrongCode = differentSixDigitCode(correctCode);

        assertThatThrownBy(() -> service.consumeCode("user@example.com", wrongCode))
                .isInstanceOfSatisfying(BusinessException.class, exception ->
                        assertThat(exception.getResultCode()).isEqualTo(ApiResultCode.BAD_REQUEST));
        assertThatThrownBy(() -> service.consumeCode("user@example.com", wrongCode))
                .isInstanceOfSatisfying(BusinessException.class, exception ->
                        assertThat(exception.getResultCode()).isEqualTo(ApiResultCode.TOO_MANY_REQUESTS));
        clock.advance(Duration.ofSeconds(31));

        assertThatThrownBy(() -> service.requestCode("user@example.com"))
                .isInstanceOfSatisfying(BusinessException.class, exception ->
                        assertThat(exception.getResultCode()).isEqualTo(ApiResultCode.TOO_MANY_REQUESTS));
        assertThatThrownBy(() -> service.consumeCode("user@example.com", correctCode))
                .isInstanceOfSatisfying(BusinessException.class, exception ->
                        assertThat(exception.getResultCode()).isEqualTo(ApiResultCode.TOO_MANY_REQUESTS));
        assertThat(sender.sentCodes()).hasSize(1);
    }

    @Test
    void sendsAgainAfterHourlyHistoryHasBeenPruned() {
        MutableClock clock = new MutableClock();
        FakeEmailCodeSender sender = new FakeEmailCodeSender();
        AdmissionProperties properties = properties();
        properties.setEmailCodeHourlyLimit(1);
        properties.setEmailCodeResendSeconds(0);
        EmailVerificationCodeService service = service(properties, sender, clock);
        service.requestCode("user@example.com");

        clock.advance(Duration.ofHours(1).plusSeconds(1));

        assertThatCode(() -> service.requestCode("user@example.com")).doesNotThrowAnyException();
        assertThat(sender.sentCodes()).hasSize(2);
    }

    @Test
    void expiredVerificationLockIsClearedAndAllowsANewCode() {
        MutableClock clock = new MutableClock();
        FakeEmailCodeSender sender = new FakeEmailCodeSender();
        AdmissionProperties properties = properties();
        properties.setEmailCodeTtlSeconds(30);
        properties.setEmailCodeResendSeconds(0);
        properties.setEmailCodeMaxAttempts(1);
        EmailVerificationCodeService service = service(properties, sender, clock);
        service.requestCode("user@example.com");
        String wrongCode = differentSixDigitCode(sender.lastCode());
        assertTooManyRequests(() -> service.consumeCode("user@example.com", wrongCode));

        clock.advance(Duration.ofSeconds(31));

        assertThatCode(() -> service.requestCode("user@example.com")).doesNotThrowAnyException();
        assertThat(sender.sentCodes()).hasSize(2);
    }

    private static EmailVerificationCodeService service(
            AdmissionProperties properties,
            FakeEmailCodeSender sender,
            Clock clock) {
        return new EmailVerificationCodeService(properties, sender, clock, new SecureRandom());
    }

    private static AdmissionProperties properties() {
        AdmissionProperties properties = new AdmissionProperties();
        properties.setInviteCodePepper("test-pepper");
        properties.setEmailCodeTtlSeconds(300);
        properties.setEmailCodeResendSeconds(60);
        properties.setEmailCodeHourlyLimit(5);
        properties.setEmailCodeMaxAttempts(5);
        return properties;
    }

    private static String differentSixDigitCode(String code) {
        return "000000".equals(code) ? "111111" : "000000";
    }

    private static void assertBadRequestWithMessage(Runnable action, String message) {
        assertThatThrownBy(action::run)
                .isInstanceOfSatisfying(BusinessException.class, exception -> {
                    assertThat(exception.getResultCode()).isEqualTo(ApiResultCode.BAD_REQUEST);
                    assertThat(exception.getMessage()).isEqualTo(message);
                });
    }

    private static void assertTooManyRequests(Runnable action) {
        assertThatThrownBy(action::run)
                .isInstanceOfSatisfying(BusinessException.class, exception ->
                        assertThat(exception.getResultCode()).isEqualTo(ApiResultCode.TOO_MANY_REQUESTS));
    }

    private static void awaitThreadBlocked(Thread thread) throws InterruptedException {
        for (int attempt = 0; attempt < 500; attempt++) {
            if (thread.getState() == Thread.State.BLOCKED) {
                return;
            }
            Thread.sleep(10);
        }
        throw new AssertionError("second consumer did not block while the first consumer held the verification state");
    }

    private static final class FakeEmailCodeSender implements EmailCodeSender {

        private final List<SentCode> sentCodes = new ArrayList<>();

        @Override
        public void sendCode(String email, String code) {
            sentCodes.add(new SentCode(email, code));
        }

        private List<SentCode> sentCodes() {
            return sentCodes;
        }

        private String lastCode() {
            return sentCodes.get(sentCodes.size() - 1).code();
        }
    }

    private record SentCode(String email, String code) {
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

    private static final class BlockingClock extends Clock {

        private final CountDownLatch blockedInstantEntered = new CountDownLatch(1);
        private final CountDownLatch releaseBlockedInstant = new CountDownLatch(1);
        private final AtomicBoolean blockNextInstant = new AtomicBoolean();
        private final Instant instant = Instant.parse("2026-07-09T00:00:00Z");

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
            if (blockNextInstant.compareAndSet(true, false)) {
                blockedInstantEntered.countDown();
                try {
                    if (!releaseBlockedInstant.await(5, TimeUnit.SECONDS)) {
                        throw new IllegalStateException("Timed out while blocking the first consume");
                    }
                } catch (InterruptedException exception) {
                    Thread.currentThread().interrupt();
                    throw new IllegalStateException("Interrupted while blocking the first consume", exception);
                }
            }
            return instant;
        }

        private void blockNextInstantCall() {
            blockNextInstant.set(true);
        }

        private boolean awaitBlockedInstant() throws InterruptedException {
            return blockedInstantEntered.await(5, TimeUnit.SECONDS);
        }

        private void releaseBlockedInstant() {
            releaseBlockedInstant.countDown();
        }
    }
}
