package com.youthmemory.modules.user;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.youthmemory.common.api.ApiResultCode;
import com.youthmemory.common.exception.BusinessException;
import com.youthmemory.modules.user.entity.ContactViewLogEntity;
import com.youthmemory.modules.user.entity.UserContactEntity;
import com.youthmemory.modules.user.dto.UpdateMyContactsRequest;
import com.youthmemory.modules.user.dto.UserContactRequest;
import com.youthmemory.modules.user.repository.ContactViewLogRepository;
import com.youthmemory.modules.user.repository.ContactViewLogMapper;
import com.youthmemory.modules.user.repository.UserContactRepository;
import com.youthmemory.modules.user.repository.UserProfileUpdateCommand;
import com.youthmemory.modules.user.repository.UserRepository;
import com.youthmemory.modules.user.service.ContactRevealRateLimiter;
import com.youthmemory.modules.user.service.ContactType;
import com.youthmemory.modules.user.service.UserProfileService;
import com.youthmemory.support.PostgresTestContainerSupport;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.sql.Timestamp;
import java.util.Set;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.jdbc.Sql;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

@SpringBootTest(properties = {"debug=false", "app.admin.bootstrap.enabled=false"})
@Sql(scripts = "/db/testdata/user-contacts.sql")
@Transactional
@SuppressWarnings("null") // JDT cannot infer repository projection and transaction nullness.
class UserContactRepositoryIntegrationTest extends PostgresTestContainerSupport {

    private static final UUID VIEWER_ID = UUID.fromString("10000000-0000-0000-0000-000000000001");
    private static final UUID TARGET_ID = UUID.fromString("10000000-0000-0000-0000-000000000002");
    private static final UUID ACTOR_ID = UUID.fromString("10000000-0000-0000-0000-000000000003");

    @Autowired
    private UserContactRepository contactRepository;

    @Autowired
    private ContactViewLogRepository viewLogRepository;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private UserProfileService userProfileService;

    @Autowired
    private JdbcTemplate jdbcTemplate;

    @Autowired
    private PlatformTransactionManager transactionManager;

    @DynamicPropertySource
    static void postgresProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", POSTGRES::getJdbcUrl);
        registry.add("spring.datasource.username", POSTGRES::getUsername);
        registry.add("spring.datasource.password", POSTGRES::getPassword);
        registry.add("spring.datasource.driver-class-name", POSTGRES::getDriverClassName);
        registry.add("spring.flyway.enabled", () -> "true");
    }

    @Test
    void upsertUpdatesTheSingleActiveContactAndStoresOnlyCiphertext() {
        byte[] firstCiphertext = "cipher-one".getBytes(StandardCharsets.UTF_8);
        byte[] secondCiphertext = "cipher-two".getBytes(StandardCharsets.UTF_8);

        contactRepository.upsert(contact(TARGET_ID, ContactType.WECHAT, firstCiphertext, false));
        contactRepository.upsert(contact(TARGET_ID, ContactType.WECHAT, secondCiphertext, true));

        assertThat(jdbcTemplate.queryForObject(
                "SELECT count(*) FROM user_contacts WHERE user_id = ? AND contact_type = 'WECHAT' AND deleted_at IS NULL",
                Integer.class,
                TARGET_ID)).isEqualTo(1);
        UserContactEntity stored = contactRepository.findActiveByUserIdAndType(TARGET_ID, ContactType.WECHAT)
                .orElseThrow();
        assertThat(stored.getEncryptedValue()).containsExactly(secondCiphertext);
        assertThat(stored.getVisibleToActiveUsers()).isTrue();
        assertThat(jdbcTemplate.queryForObject(
                "SELECT encode(encrypted_value, 'escape') FROM user_contacts WHERE id = ?",
                String.class,
                stored.getId())).isEqualTo("cipher-two");
    }

    @Test
    void upsertAndSoftDeleteUseTheCallerProvidedTimestampWithoutOverwritingCreationMetadata() {
        OffsetDateTime createdAt = OffsetDateTime.parse("2026-07-11T10:00:00Z");
        OffsetDateTime updatedAt = OffsetDateTime.parse("2026-07-11T11:00:00Z");
        UserContactEntity original = contact(TARGET_ID, ContactType.DOUYIN, new byte[] {1}, false);
        original.setCreatedAt(createdAt);
        original.setUpdatedAt(createdAt);
        contactRepository.upsert(original);

        UserContactEntity replacement = contact(TARGET_ID, ContactType.DOUYIN, new byte[] {2}, true);
        replacement.setCreatedAt(updatedAt);
        replacement.setUpdatedAt(updatedAt);
        contactRepository.upsert(replacement);
        contactRepository.softDeleteTypesExcept(TARGET_ID, Set.of(), ACTOR_ID, updatedAt.plusHours(1));

        var stored = jdbcTemplate.queryForMap(
                "SELECT created_at, created_by, updated_at, updated_by, deleted_at FROM user_contacts WHERE id = ?",
                original.getId());
        assertThat(((Timestamp) stored.get("CREATED_AT")).toInstant()).isEqualTo(createdAt.toInstant());
        assertThat(stored.get("CREATED_BY")).isEqualTo(ACTOR_ID);
        assertThat(((Timestamp) stored.get("UPDATED_AT")).toInstant())
                .isEqualTo(updatedAt.plusHours(1).toInstant());
        assertThat(stored.get("UPDATED_BY")).isEqualTo(ACTOR_ID);
        assertThat(((Timestamp) stored.get("DELETED_AT")).toInstant())
                .isEqualTo(updatedAt.plusHours(1).toInstant());
    }

    @Test
    void contactViewLogMapperDoesNotExposeMutableBaseMapperOperations() {
        assertThat(BaseMapper.class.isAssignableFrom(ContactViewLogMapper.class)).isFalse();
    }

    @Test
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    void concurrentUpsertsKeepExactlyOneActiveContactWithoutUniqueConstraintFailures() throws Exception {
        UUID userId = insertCommittedUser();
        CountDownLatch firstUpserted = new CountDownLatch(1);
        CountDownLatch releaseFirstCommit = new CountDownLatch(1);
        CountDownLatch secondCallingUpsert = new CountDownLatch(1);
        ExecutorService executor = Executors.newFixedThreadPool(2);

        try {
            Future<?> first = executor.submit(() -> inTransaction(() -> {
                contactRepository.upsert(contact(userId, ContactType.WEIBO, new byte[] {41}, false));
                firstUpserted.countDown();
                awaitOrFail(releaseFirstCommit, "等待释放第一事务提交超时");
            }));
            assertThat(firstUpserted.await(10, TimeUnit.SECONDS)).isTrue();

            Future<?> second = executor.submit(() -> inTransaction(() -> {
                secondCallingUpsert.countDown();
                contactRepository.upsert(contact(userId, ContactType.WEIBO, new byte[] {42}, true));
            }));
            assertThat(secondCallingUpsert.await(10, TimeUnit.SECONDS)).isTrue();
            assertThatThrownBy(() -> second.get(300, TimeUnit.MILLISECONDS))
                    .isInstanceOf(TimeoutException.class);

            releaseFirstCommit.countDown();
            first.get(10, TimeUnit.SECONDS);
            second.get(10, TimeUnit.SECONDS);
        } finally {
            releaseFirstCommit.countDown();
            executor.shutdownNow();
        }

        assertThat(jdbcTemplate.queryForObject(
                "SELECT count(*) FROM user_contacts WHERE user_id = ? AND contact_type = 'WEIBO' AND deleted_at IS NULL",
                Integer.class,
                userId)).isEqualTo(1);
    }

    @Test
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    void userRowLockSerializesDisableUpdate() throws Exception {
        UUID userId = insertCommittedUser();
        CountDownLatch locked = new CountDownLatch(1);
        CountDownLatch release = new CountDownLatch(1);
        ExecutorService executor = Executors.newFixedThreadPool(2);
        try {
            Future<?> holder = executor.submit(() -> inTransaction(() -> {
                assertThat(userRepository.lockAccountStatusById(userId)).contains("ACTIVE");
                locked.countDown();
                awaitOrFail(release, "等待释放用户行锁超时");
            }));
            assertThat(locked.await(10, TimeUnit.SECONDS)).isTrue();
            Future<Boolean> disabling = executor.submit(() -> new TransactionTemplate(transactionManager).execute(
                    status -> userRepository.disableUsableUser(userId, ACTOR_ID, OffsetDateTime.now(ZoneOffset.UTC))));
            assertThatThrownBy(() -> disabling.get(300, TimeUnit.MILLISECONDS)).isInstanceOf(TimeoutException.class);
            release.countDown();
            holder.get(10, TimeUnit.SECONDS);
            assertThat(disabling.get(10, TimeUnit.SECONDS)).isTrue();
            java.util.Optional<String> finalStatus = new TransactionTemplate(transactionManager).execute(
                    status -> userRepository.lockAccountStatusById(userId));
            assertThat(finalStatus).contains("DISABLED");
        } finally {
            release.countDown();
            executor.shutdownNow();
        }
    }

    @Test
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    void concurrentFullReplacementsFinishWithOneCompleteRequestSet() throws Exception {
        UUID userId = insertCommittedUser();
        UpdateMyContactsRequest first = new UpdateMyContactsRequest(List.of(
                new UserContactRequest(ContactType.WECHAT, "wechat-one", true),
                new UserContactRequest(ContactType.QQ, "123456", true)));
        UpdateMyContactsRequest second = new UpdateMyContactsRequest(List.of(
                new UserContactRequest(ContactType.EMAIL, "public@example.net", true),
                new UserContactRequest(ContactType.PHONE, "13800138000", true)));
        ExecutorService executor = Executors.newFixedThreadPool(2);
        try {
            Future<?> firstFuture = executor.submit(() -> userProfileService.replaceContacts(userId, first));
            Future<?> secondFuture = executor.submit(() -> userProfileService.replaceContacts(userId, second));
            firstFuture.get(10, TimeUnit.SECONDS);
            secondFuture.get(10, TimeUnit.SECONDS);
        } finally {
            executor.shutdownNow();
        }
        Set<ContactType> finalTypes = Set.copyOf(contactRepository.findActiveByUserId(userId).stream()
                .map(UserContactEntity::getContactType).toList());
        assertThat(finalTypes).isIn(Set.of(ContactType.WECHAT, ContactType.QQ),
                Set.of(ContactType.EMAIL, ContactType.PHONE));
    }

    @Test
    void replacingTypesSoftDeletesOmittedContactsAndActiveQueriesIgnoreThem() {
        contactRepository.upsert(contact(TARGET_ID, ContactType.WECHAT, new byte[] {1}, true));
        contactRepository.upsert(contact(TARGET_ID, ContactType.QQ, new byte[] {2}, true));

        int deleted = contactRepository.softDeleteTypesExcept(
                TARGET_ID, Set.of(ContactType.WECHAT), ACTOR_ID, OffsetDateTime.parse("2026-07-11T12:00:00Z"));

        assertThat(deleted).isEqualTo(1);
        assertThat(contactRepository.findActiveByUserId(TARGET_ID))
                .extracting(UserContactEntity::getContactType)
                .containsExactly(ContactType.WECHAT);
        assertThat(contactRepository.findVisibleActiveByUserIdAndType(TARGET_ID, ContactType.QQ)).isEmpty();
        assertThat(jdbcTemplate.queryForObject(
                "SELECT count(*) FROM user_contacts WHERE user_id = ? AND contact_type = 'QQ' AND deleted_at IS NOT NULL",
                Integer.class,
                TARGET_ID)).isEqualTo(1);
    }

    @Test
    void batchVisibleContactQueryFiltersHiddenDeletedAndUnrequestedRows() {
        contactRepository.upsert(contact(TARGET_ID, ContactType.WECHAT, new byte[] {1}, true));
        contactRepository.upsert(contact(TARGET_ID, ContactType.PHONE, new byte[] {2}, false));
        contactRepository.upsert(contact(ACTOR_ID, ContactType.EMAIL, new byte[] {3}, true));
        contactRepository.upsert(contact(VIEWER_ID, ContactType.QQ, new byte[] {4}, true));
        contactRepository.softDeleteTypesExcept(ACTOR_ID, Set.of(), ACTOR_ID, OffsetDateTime.now(ZoneOffset.UTC));

        assertThat(contactRepository.findVisibleActiveByUserIds(List.of(TARGET_ID, ACTOR_ID)))
                .extracting(UserContactEntity::getUserId, UserContactEntity::getContactType)
                .containsExactly(org.assertj.core.groups.Tuple.tuple(TARGET_ID, ContactType.WECHAT));
    }

    @Test
    void upsertAfterSoftDeleteKeepsHistoryAndCreatesOneNewActiveRecord() {
        UserContactEntity original = contact(TARGET_ID, ContactType.EMAIL, new byte[] {51}, true);
        contactRepository.upsert(original);
        contactRepository.softDeleteTypesExcept(
                TARGET_ID, Set.of(), ACTOR_ID, OffsetDateTime.parse("2026-07-11T12:00:00Z"));

        contactRepository.upsert(contact(TARGET_ID, ContactType.EMAIL, new byte[] {52}, false));

        assertThat(jdbcTemplate.queryForObject(
                "SELECT count(*) FROM user_contacts WHERE user_id = ? AND contact_type = 'EMAIL'",
                Integer.class,
                TARGET_ID)).isEqualTo(2);
        assertThat(jdbcTemplate.queryForObject(
                "SELECT count(*) FROM user_contacts WHERE id = ? AND deleted_at IS NOT NULL",
                Integer.class,
                original.getId())).isEqualTo(1);
        assertThat(jdbcTemplate.queryForObject(
                "SELECT count(*) FROM user_contacts WHERE user_id = ? AND contact_type = 'EMAIL' AND deleted_at IS NULL",
                Integer.class,
                TARGET_ID)).isEqualTo(1);
    }

    @Test
    void auditInsertSupportsInetAndCountsExactTimeWindows() {
        Instant now = Instant.parse("2026-07-11T12:00:00Z");
        ContactViewLogEntity generatedIdLog = log(
                ContactType.WECHAT, "203.0.113.0/24", "client/1", now.minusSeconds(300));
        generatedIdLog.setId(null);
        viewLogRepository.insert(generatedIdLog);
        viewLogRepository.insert(log(ContactType.QQ, "2001:db8:1:2::/64", "client/2", now));

        assertThat(generatedIdLog.getId()).isNotNull();
        assertThat(viewLogRepository.countSince(VIEWER_ID, TARGET_ID, ContactType.WECHAT, now.minusSeconds(301)))
                .isEqualTo(1);
        assertThat(viewLogRepository.countSince(VIEWER_ID, TARGET_ID, ContactType.WECHAT, now.minusSeconds(300)))
                .isZero();
        assertThat(viewLogRepository.countForUtcDay(
                VIEWER_ID,
                Instant.parse("2026-07-11T00:00:00Z"),
                Instant.parse("2026-07-12T00:00:00Z"))).isEqualTo(2);
        assertThat(jdbcTemplate.queryForObject(
                "SELECT viewer_ip::text FROM contact_view_logs WHERE contact_type = 'WECHAT'",
                String.class)).isEqualTo("203.0.113.0/24");
    }

    @Test
    void limiterRejectsSecondRevealWithinFiveMinutesAndAllowsExactBoundary() {
        Instant now = Instant.parse("2026-07-11T12:00:00Z");
        viewLogRepository.insert(log(ContactType.WECHAT, null, null, now.minusSeconds(299)));

        ContactRevealRateLimiter limiter = limiterAt(now);
        assertThatThrownBy(() -> limiter.checkAllowed(VIEWER_ID, TARGET_ID, ContactType.WECHAT))
                .isInstanceOfSatisfying(BusinessException.class,
                        exception -> assertThat(exception.getResultCode()).isEqualTo(ApiResultCode.TOO_MANY_REQUESTS));

        viewLogRepository.insert(log(ContactType.QQ, null, null, now.minusSeconds(300)));
        limiter.checkAllowed(VIEWER_ID, TARGET_ID, ContactType.QQ);
    }

    @Test
    void limiterRejectsTwentyFirstRevealOfUtcDayAndResetsNextDay() {
        Instant endOfDay = Instant.parse("2026-07-11T23:59:59Z");
        for (int index = 0; index < 20; index++) {
            viewLogRepository.insert(log(ContactType.values()[index % ContactType.values().length], null, null,
                    Instant.parse("2026-07-11T00:00:00Z").plusSeconds(index)));
        }

        assertThatThrownBy(() -> limiterAt(endOfDay).checkAllowed(VIEWER_ID, TARGET_ID, ContactType.OTHER))
                .isInstanceOfSatisfying(BusinessException.class,
                        exception -> assertThat(exception.getResultCode()).isEqualTo(ApiResultCode.TOO_MANY_REQUESTS));

        limiterAt(Instant.parse("2026-07-12T00:00:00Z")).checkAllowed(VIEWER_ID, TARGET_ID, ContactType.OTHER);
    }

    @Test
    void entitiesDefensivelyCopyCiphertextAndSafeDescriptionsRevealNoSensitiveValues() {
        byte[] ciphertext = new byte[] {11, 22, 33};
        UserContactEntity contact = contact(TARGET_ID, ContactType.PHONE, ciphertext, true);
        ciphertext[0] = 99;
        byte[] returned = contact.getEncryptedValue();
        returned[1] = 99;

        ContactViewLogEntity log = log(ContactType.PHONE, "203.0.113.0/24", "short-agent".repeat(100), Instant.EPOCH);

        assertThat(contact.getEncryptedValue()).containsExactly(11, 22, 33);
        assertThat(contact.toString()).doesNotContain("[11, 22, 33]");
        assertThat(log.getUserAgent()).hasSize(512);
        assertThat(log.toString()).doesNotContain("203.0.113.0/24", "short-agent");
        BusinessException exception = new BusinessException(ApiResultCode.TOO_MANY_REQUESTS);
        assertThat(exception.toString()).doesNotContain("203.0.113", "short-agent");
    }

    @Test
    void profileUpdateChangesOnlyWhitelistedFieldsAndUpdateMetadata() {
        OffsetDateTime now = OffsetDateTime.parse("2026-07-11T12:00:00Z");
        UserProfileUpdateCommand command = new UserProfileUpdateCommand(
                "新昵称", "新姓名", "新班级", "新专业", (short) 2026,
                null, "POSTGRADUATE", "新简介", true, true, true);

        assertThat(userRepository.updateProfile(TARGET_ID, command, TARGET_ID, now)).isTrue();

        var stored = jdbcTemplate.queryForMap("""
                SELECT nickname, real_name, class_name, major, graduation_year, current_status, bio,
                       directory_visible, show_real_name, show_avatar, email_normalized, password_hash,
                       role, account_status, avatar_asset_id, approved_at, approved_by, created_at,
                       created_by, updated_at, updated_by
                FROM users WHERE id = ?
                """, TARGET_ID);
        assertThat(stored)
                .containsEntry("NICKNAME", "新昵称")
                .containsEntry("REAL_NAME", "新姓名")
                .containsEntry("CLASS_NAME", "新班级")
                .containsEntry("MAJOR", "新专业")
                .containsEntry("GRADUATION_YEAR", 2026)
                .containsEntry("CURRENT_STATUS", "POSTGRADUATE")
                .containsEntry("BIO", "新简介")
                .containsEntry("DIRECTORY_VISIBLE", true)
                .containsEntry("SHOW_REAL_NAME", true)
                .containsEntry("SHOW_AVATAR", true)
                .containsEntry("EMAIL_NORMALIZED", "target@example.test")
                .containsEntry("PASSWORD_HASH", "hash")
                .containsEntry("ROLE", "USER")
                .containsEntry("ACCOUNT_STATUS", "ACTIVE")
                .containsEntry("AVATAR_ASSET_ID", UUID.fromString("30000000-0000-0000-0000-000000000001"))
                .containsEntry("APPROVED_BY", ACTOR_ID)
                .containsEntry("CREATED_BY", ACTOR_ID)
                .containsEntry("UPDATED_BY", TARGET_ID);
        assertThat(((Timestamp) stored.get("APPROVED_AT")).toInstant())
                .isEqualTo(Instant.parse("2026-07-01T00:00:00Z"));
        assertThat(((Timestamp) stored.get("CREATED_AT")).toInstant())
                .isEqualTo(Instant.parse("2026-07-01T00:00:00Z"));
        assertThat(((Timestamp) stored.get("UPDATED_AT")).toInstant()).isEqualTo(now.toInstant());
    }

    @Test
    void profileUpdateAllowsSelfProfileStatusesAndRejectsRevokedStatuses() {
        UserProfileUpdateCommand initialCommand = new UserProfileUpdateCommand(
                "首次更新", "首次更新", null, null, null, null, null, null, false, false, false);

        assertThat(userRepository.updateProfile(
                VIEWER_ID, initialCommand, VIEWER_ID, OffsetDateTime.parse("2026-07-11T12:00:00Z"))).isTrue();
        jdbcTemplate.update("UPDATE users SET account_status = 'PENDING' WHERE id = ?", VIEWER_ID);
        UserProfileUpdateCommand allowedCommand = new UserProfileUpdateCommand(
                "允许更新", "允许更新", null, null, null, null, null, null, false, false, false);

        assertThat(userRepository.updateProfile(
                VIEWER_ID, allowedCommand, VIEWER_ID, OffsetDateTime.parse("2026-07-11T13:00:00Z"))).isTrue();
        jdbcTemplate.update(
                "UPDATE users SET account_status = 'REJECTED', rejection_reason = '资料需完善' WHERE id = ?",
                VIEWER_ID);
        assertThat(userRepository.updateProfile(
                VIEWER_ID, allowedCommand, VIEWER_ID, OffsetDateTime.parse("2026-07-11T14:00:00Z"))).isTrue();

        jdbcTemplate.update("""
                UPDATE users
                SET account_status = 'DISABLED', disabled_previous_status = 'REJECTED'
                WHERE id = ?
                """, VIEWER_ID);
        UserProfileUpdateCommand deniedCommand = new UserProfileUpdateCommand(
                "不应更新", "不应更新", null, null, null, null, null, null, true, true, true);
        assertThat(userRepository.updateProfile(
                VIEWER_ID, deniedCommand, VIEWER_ID, OffsetDateTime.parse("2026-07-11T15:00:00Z"))).isFalse();
        jdbcTemplate.update("""
                UPDATE users
                SET account_status = 'DELETED', disabled_previous_status = NULL,
                    deletion_requested_at = '2026-07-11T15:30:00Z'
                WHERE id = ?
                """, VIEWER_ID);
        assertThat(userRepository.updateProfile(
                VIEWER_ID, deniedCommand, VIEWER_ID, OffsetDateTime.parse("2026-07-11T16:00:00Z"))).isFalse();
        assertThat(jdbcTemplate.queryForObject(
                "SELECT nickname FROM users WHERE id = ?", String.class, VIEWER_ID)).isEqualTo("允许更新");
    }

    private UserContactEntity contact(UUID userId, ContactType type, byte[] ciphertext, boolean visible) {
        UserContactEntity contact = new UserContactEntity();
        contact.setId(UUID.randomUUID());
        contact.setUserId(userId);
        contact.setContactType(type);
        contact.setEncryptedValue(ciphertext);
        contact.setEncryptionKeyId("V1");
        contact.setVisibleToActiveUsers(visible);
        contact.setCreatedBy(ACTOR_ID);
        contact.setUpdatedBy(ACTOR_ID);
        contact.setCreatedAt(OffsetDateTime.parse("2026-07-11T09:00:00Z"));
        contact.setUpdatedAt(OffsetDateTime.parse("2026-07-11T09:00:00Z"));
        return contact;
    }

    private ContactViewLogEntity log(ContactType type, String maskedIp, String userAgent, Instant createdAt) {
        ContactViewLogEntity log = new ContactViewLogEntity();
        log.setId(UUID.randomUUID());
        log.setViewerId(VIEWER_ID);
        log.setTargetUserId(TARGET_ID);
        log.setContactType(type);
        log.setViewerIp(maskedIp);
        log.setUserAgent(userAgent);
        log.setCreatedAt(createdAt.atOffset(ZoneOffset.UTC));
        return log;
    }

    private ContactRevealRateLimiter limiterAt(Instant instant) {
        return new ContactRevealRateLimiter(viewLogRepository, Clock.fixed(instant, ZoneOffset.UTC));
    }

    private UUID insertCommittedUser() {
        UUID userId = UUID.randomUUID();
        jdbcTemplate.update(
                """
                INSERT INTO users (id, real_name, email_normalized, password_hash, role, account_status)
                VALUES (?, '并发测试', ?, 'hash', 'USER', 'ACTIVE')
                """,
                userId,
                userId + "@example.test");
        return userId;
    }

    private void inTransaction(Runnable operation) {
        new TransactionTemplate(transactionManager).executeWithoutResult(status -> operation.run());
    }

    private void awaitOrFail(CountDownLatch latch, String timeoutMessage) {
        try {
            if (!latch.await(10, TimeUnit.SECONDS)) {
                throw new AssertionError(timeoutMessage);
            }
        } catch (InterruptedException exception) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException("并发测试被中断", exception);
        }
    }
}
