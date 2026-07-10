package com.youthmemory.modules.user.repository;

import static org.assertj.core.api.Assertions.assertThat;

import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.youthmemory.modules.user.entity.UserEntity;
import java.time.OffsetDateTime;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.jdbc.Sql;

@SpringBootTest
@Sql(scripts = "/db/testdata/user-repository.sql")
class UserRepositoryIntegrationTest {

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private UserMapper userMapper;

    @Autowired
    private JdbcTemplate jdbcTemplate;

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

        assertThat(page.getTotal()).isEqualTo(3);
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
}
