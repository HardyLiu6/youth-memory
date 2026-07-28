package com.youthmemory.modules.user.repository;

import static org.assertj.core.api.Assertions.assertThat;

import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.youthmemory.modules.user.entity.UserEntity;
import com.youthmemory.modules.user.service.UserAccountService;
import java.time.OffsetDateTime;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.jdbc.Sql;
import org.springframework.transaction.annotation.Transactional;

@SpringBootTest
@Sql(scripts = "/db/testdata/user-repository.sql")
@SuppressWarnings("null") // JDT cannot infer MyBatis-Plus method-reference receiver nullness.
class UserRepositoryIntegrationTest {

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private UserMapper userMapper;

    @Autowired
    private JdbcTemplate jdbcTemplate;

    @Autowired
    private UserAccountService userAccountService;

    @Test
    @Transactional
    void profileReadAccountLockExecutesAgainstH2AndReturnsCurrentStatus() {
        UUID userId = UUID.fromString("00000000-0000-0000-0000-000000000001");

        assertThat(userRepository.lockAccountStatusForProfileRead(userId)).contains("ACTIVE");
        assertThat(userRepository.lockAccountStatusForProfileRead(UUID.randomUUID())).isEmpty();
    }

    @Test
    void replaceAvatarRequiresActiveUserAndExpectedPreviousAsset() {
        UUID userId = UUID.fromString("00000000-0000-0000-0000-000000000001");
        UUID first = UUID.randomUUID();
        UUID second = UUID.randomUUID();
        OffsetDateTime now = OffsetDateTime.parse("2026-07-13T08:00:00Z");

        assertThat(userRepository.replaceAvatar(userId, null, first, userId, now)).isTrue();
        assertThat(userRepository.replaceAvatar(userId, null, second, userId, now.plusSeconds(1))).isFalse();
        assertThat(userRepository.replaceAvatar(userId, first, second, userId, now.plusSeconds(2))).isTrue();
        assertThat(jdbcTemplate.queryForObject("SELECT avatar_asset_id FROM users WHERE id = ?",
                UUID.class, userId)).isEqualTo(second);
    }

    @Test
    void requestDeletionClearsVisibilityAndDisabledStateAndIsIdempotent() {
        UUID userId = UUID.fromString("00000000-0000-0000-0000-000000000001");
        OffsetDateTime now = OffsetDateTime.parse("2026-07-13T08:00:00Z");

        assertThat(userRepository.requestDeletion(userId, userId, now)).isTrue();
        assertThat(userRepository.requestDeletion(userId, userId, now.plusMinutes(1))).isFalse();
        Map<String, Object> stored = jdbcTemplate.queryForMap("""
                SELECT account_status, deletion_requested_at, directory_visible, show_real_name,
                       show_avatar, disabled_previous_status, disabled_at, disabled_by
                FROM users WHERE id = ?
                """, userId);
        assertThat(stored).containsEntry("ACCOUNT_STATUS", "DELETED")
                .containsEntry("DIRECTORY_VISIBLE", false)
                .containsEntry("SHOW_REAL_NAME", false)
                .containsEntry("SHOW_AVATAR", false);
        assertThat(stored.get("DELETION_REQUESTED_AT")).isNotNull();
        assertThat(stored.get("DISABLED_PREVIOUS_STATUS")).isNull();
        assertThat(stored.get("DISABLED_AT")).isNull();
        assertThat(stored.get("DISABLED_BY")).isNull();
    }

    @Test
    void requestDeletionCannotReactivateDisabledAccountThroughOldToken() {
        UUID userId = UUID.fromString("00000000-0000-0000-0000-000000000001");
        OffsetDateTime now = OffsetDateTime.parse("2026-07-13T08:00:00Z");
        jdbcTemplate.update("""
                UPDATE users
                SET account_status = 'DISABLED',
                    disabled_previous_status = 'ACTIVE',
                    disabled_at = ?
                WHERE id = ?
                """, now.minusMinutes(1), userId);

        assertThat(userRepository.requestDeletion(userId, userId, now)).isFalse();
        assertThat(jdbcTemplate.queryForMap("""
                SELECT account_status, deletion_requested_at, disabled_previous_status, disabled_at
                FROM users
                WHERE id = ?
                """, userId))
                .containsEntry("ACCOUNT_STATUS", "DISABLED")
                .containsEntry("DELETION_REQUESTED_AT", null)
                .containsEntry("DISABLED_PREVIOUS_STATUS", "ACTIVE");
    }

    @Test
    void createInitialAdminReturnsFalseWhenEmailBelongsToOrdinaryUserAndKeepsAccountUnchanged() {
        UserEntity candidate = new UserEntity();
        candidate.setId(UUID.randomUUID());
        candidate.setRealName("系统管理员");
        candidate.setEmailNormalized("occupied-admin@example.com");
        candidate.setPasswordHash("new-admin-hash");
        candidate.setRole("ADMIN");
        candidate.setAccountStatus("ACTIVE");

        boolean created = userAccountService.bootstrapInitialAdmin(
                candidate.getEmailNormalized(), candidate.getPasswordHash());

        assertThat(created).isFalse();
        assertThat(jdbcTemplate.queryForMap(
                "SELECT role, account_status, password_hash FROM users WHERE email_normalized = ?",
                "occupied-admin@example.com"))
                .containsEntry("ROLE", "USER")
                .containsEntry("ACCOUNT_STATUS", "ACTIVE")
                .containsEntry("PASSWORD_HASH", "original-hash");
    }

    @Test
    void findByEmailNormalizedReturnsNonDeletedUser() {
        Optional<UserEntity> user = userRepository.findByEmailNormalized("student@example.com");

        assertThat(user).isPresent();
        assertThat(user.get().getRealName()).isEqualTo("张三");
        assertThat(user.get().getAccountStatus()).isEqualTo("ACTIVE");
        assertThat(user.get().getGraduationYear()).isEqualTo((short) 2024);
    }

    @Test
    void findByEmailNormalizedIgnoresSoftDeletedUser() {
        Optional<UserEntity> user = userRepository.findByEmailNormalized("deleted@example.com");

        assertThat(user).isEmpty();
    }

    @Test
    void mapperSupportsPagination() {
        Page<UserEntity> page = userMapper.selectPage(
                Page.of(1, 1),
                Wrappers.lambdaQuery(UserEntity.class)
                        .isNull(UserEntity::getDeletedAt)
                        .orderByAsc(UserEntity::getEmailNormalized));

        assertThat(page.getTotal()).isEqualTo(4);
        assertThat(page.getRecords()).hasSize(1);
        assertThat(page.getRecords().getFirst().getEmailNormalized()).isEqualTo("another@example.com");
    }

    @Test
    void updateRejectedAuditProfileForReapplyOnlyUpdatesRejectedUserAndClearsReviewFields() {
        UUID userId = UUID.fromString("00000000-0000-0000-0000-000000000004");

        boolean updated = userRepository.updateRejectedAuditProfileForReapply(
                userId,
                "重新提交",
                "再试",
                (short) 2026,
                "软工二班",
                "软件工程",
                OffsetDateTime.parse("2026-07-10T00:00:00Z"));

        assertThat(updated).isTrue();
        Map<String, Object> stored = jdbcTemplate.queryForMap(
                """
                SELECT real_name, nickname, graduation_year, class_name, major, account_status,
                       reapply_count, rejection_reason, approved_at, approved_by, disabled_at, disabled_by
                FROM users
                WHERE id = ?
                """,
                userId.toString());
        assertThat(stored)
                .containsEntry("REAL_NAME", "重新提交")
                .containsEntry("NICKNAME", "再试")
                .containsEntry("GRADUATION_YEAR", 2026)
                .containsEntry("CLASS_NAME", "软工二班")
                .containsEntry("MAJOR", "软件工程")
                .containsEntry("ACCOUNT_STATUS", "PENDING")
                .containsEntry("REAPPLY_COUNT", 2);
        assertThat(stored.get("REJECTION_REASON")).isNull();
        assertThat(stored.get("APPROVED_AT")).isNull();
        assertThat(stored.get("APPROVED_BY")).isNull();
        assertThat(stored.get("DISABLED_AT")).isNull();
        assertThat(stored.get("DISABLED_BY")).isNull();
    }

    @Test
    void updateRejectedAuditProfileForReapplyDoesNotOverwriteNonRejectedUser() {
        UUID userId = UUID.fromString("00000000-0000-0000-0000-000000000001");

        boolean updated = userRepository.updateRejectedAuditProfileForReapply(
                userId,
                "不应写入",
                null,
                null,
                null,
                null,
                OffsetDateTime.parse("2026-07-10T00:00:00Z"));

        assertThat(updated).isFalse();
        Map<String, Object> stored = jdbcTemplate.queryForMap(
                "SELECT real_name, account_status, reapply_count FROM users WHERE id = ?",
                userId.toString());
        assertThat(stored)
                .containsEntry("REAL_NAME", "张三")
                .containsEntry("ACCOUNT_STATUS", "ACTIVE")
                .containsEntry("REAPPLY_COUNT", 0);
    }

    @Test
    void approvePendingUserOnlyTransitionsPendingAccounts() {
        UUID adminId = UUID.fromString("00000000-0000-0000-0000-000000000001");
        UUID pendingUserId = UUID.fromString("00000000-0000-0000-0000-000000000002");

        boolean approved = userRepository.approvePendingUser(
                pendingUserId,
                adminId,
                OffsetDateTime.parse("2026-07-10T00:00:00Z"));
        boolean secondApprove = userRepository.approvePendingUser(
                pendingUserId,
                adminId,
                OffsetDateTime.parse("2026-07-10T00:01:00Z"));

        assertThat(approved).isTrue();
        assertThat(secondApprove).isFalse();
        Map<String, Object> stored = jdbcTemplate.queryForMap(
                "SELECT account_status, approved_by, rejection_reason, disabled_at, disabled_by FROM users WHERE id = ?",
                pendingUserId.toString());
        assertThat(stored)
                .containsEntry("ACCOUNT_STATUS", "ACTIVE")
                .containsEntry("APPROVED_BY", adminId.toString());
        assertThat(stored.get("REJECTION_REASON")).isNull();
        assertThat(stored.get("DISABLED_AT")).isNull();
        assertThat(stored.get("DISABLED_BY")).isNull();
    }

    @Test
    void rejectPendingUserOnlyTransitionsPendingAccounts() {
        UUID adminId = UUID.fromString("00000000-0000-0000-0000-000000000001");
        UUID pendingUserId = UUID.fromString("00000000-0000-0000-0000-000000000002");
        UUID activeUserId = UUID.fromString("00000000-0000-0000-0000-000000000001");

        boolean rejected = userRepository.rejectPendingUser(
                pendingUserId,
                adminId,
                "资料不完整",
                OffsetDateTime.parse("2026-07-10T00:00:00Z"));
        boolean activeRejected = userRepository.rejectPendingUser(
                activeUserId,
                adminId,
                "不应写入",
                OffsetDateTime.parse("2026-07-10T00:00:00Z"));

        assertThat(rejected).isTrue();
        assertThat(activeRejected).isFalse();
        assertThat(jdbcTemplate.queryForMap(
                "SELECT account_status, rejection_reason, approved_at, approved_by FROM users WHERE id = ?",
                pendingUserId.toString()))
                .containsEntry("ACCOUNT_STATUS", "REJECTED")
                .containsEntry("REJECTION_REASON", "资料不完整");
        assertThat(jdbcTemplate.queryForObject(
                "SELECT account_status FROM users WHERE id = ?",
                String.class,
                activeUserId.toString()))
                .isEqualTo("ACTIVE");
    }

    @Test
    void disableAndEnableUseStateConstrainedUpdates() {
        UUID adminId = UUID.fromString("00000000-0000-0000-0000-000000000001");
        UUID activeUserId = UUID.fromString("00000000-0000-0000-0000-000000000001");
        OffsetDateTime now = OffsetDateTime.parse("2026-07-10T00:00:00Z");

        boolean disabled = userRepository.disableUsableUser(activeUserId, adminId, now);
        boolean disabledAgain = userRepository.disableUsableUser(activeUserId, adminId, now.plusMinutes(1));
        boolean enabled = userRepository.enableDisabledUser(activeUserId, adminId, now.plusMinutes(2));

        assertThat(disabled).isTrue();
        assertThat(disabledAgain).isFalse();
        assertThat(enabled).isTrue();
        Map<String, Object> stored = jdbcTemplate.queryForMap(
                "SELECT account_status, approved_by, disabled_at, disabled_by FROM users WHERE id = ?",
                activeUserId.toString());
        assertThat(stored)
                .containsEntry("ACCOUNT_STATUS", "ACTIVE");
        assertThat(stored.get("APPROVED_BY")).isNull();
        assertThat(stored.get("DISABLED_AT")).isNull();
        assertThat(stored.get("DISABLED_BY")).isNull();
    }

    @Test
    void enableRestoresTheStateThatExistedBeforeAnAccountWasDisabled() {
        UUID adminId = UUID.fromString("00000000-0000-0000-0000-000000000001");
        UUID pendingUserId = UUID.fromString("00000000-0000-0000-0000-000000000002");
        UUID rejectedUserId = UUID.fromString("00000000-0000-0000-0000-000000000004");
        OffsetDateTime now = OffsetDateTime.parse("2026-07-10T00:00:00Z");

        assertThat(userRepository.disableUsableUser(pendingUserId, adminId, now)).isTrue();
        assertThat(userRepository.disableUsableUser(rejectedUserId, adminId, now)).isTrue();
        assertThat(userRepository.enableDisabledUser(pendingUserId, adminId, now.plusMinutes(1))).isTrue();
        assertThat(userRepository.enableDisabledUser(rejectedUserId, adminId, now.plusMinutes(1))).isTrue();

        assertThat(jdbcTemplate.queryForObject(
                "SELECT account_status FROM users WHERE id = ?", String.class, pendingUserId.toString()))
                .isEqualTo("PENDING");
        assertThat(jdbcTemplate.queryForObject(
                "SELECT account_status FROM users WHERE id = ?", String.class, rejectedUserId.toString()))
                .isEqualTo("REJECTED");
    }
}
