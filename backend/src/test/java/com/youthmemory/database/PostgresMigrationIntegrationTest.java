package com.youthmemory.database;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.youthmemory.support.PostgresTestContainerSupport;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import javax.sql.DataSource;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.springframework.boot.jdbc.DataSourceBuilder;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;

/**
 * Runs the P0 Flyway migration against real PostgreSQL and verifies critical schema contracts.
 *
 * @author LJD
 */
class PostgresMigrationIntegrationTest extends PostgresTestContainerSupport {

    private static final Set<String> P0_TABLES = Set.of(
            "users",
            "user_contacts",
            "city_catalog",
            "food_map_profiles",
            "food_map_profile_tags",
            "media_assets",
            "invite_codes",
            "admin_audit_logs",
            "contact_view_logs");

    private static JdbcTemplate jdbcTemplate;

    @BeforeAll
    static void migrateSchema() {
        DataSource dataSource = DataSourceBuilder.create()
                .url(POSTGRES.getJdbcUrl())
                .username(POSTGRES.getUsername())
                .password(POSTGRES.getPassword())
                .driverClassName(POSTGRES.getDriverClassName())
                .build();

        Flyway.configure()
                .dataSource(dataSource)
                .locations("classpath:db/migration")
                .load()
                .migrate();

        jdbcTemplate = new JdbcTemplate(dataSource);
    }

    @Test
    void migrationCreatesExpectedP0Tables() {
        List<String> tableNames = jdbcTemplate.queryForList(
                """
                SELECT table_name
                FROM information_schema.tables
                WHERE table_schema = 'public'
                  AND table_type = 'BASE TABLE'
                  AND table_name <> 'flyway_schema_history'
                """,
                String.class);

        assertThat(tableNames).containsExactlyInAnyOrderElementsOf(P0_TABLES);
    }

    @Test
    void migrationCreatesSafeDirectoryView() {
        Integer viewCount = jdbcTemplate.queryForObject(
                """
                SELECT count(*)
                FROM information_schema.views
                WHERE table_schema = 'public'
                  AND table_name = 'v_directory_users'
                """,
                Integer.class);

        assertThat(viewCount).isEqualTo(1);
    }

    @Test
    void foodMapProfileTagsRejectsSixthActiveTag() {
        String cityCode = seedCity();
        UUID userId = seedUser(cityCode, "tag-limit-user@example.test");
        UUID profileId = seedFoodMapProfile(userId, cityCode);

        for (String tag : List.of("COFFEE", "MILK_TEA", "HOT_POT", "BBQ", "CANTEEN_MEMORY")) {
            jdbcTemplate.update(
                    "INSERT INTO food_map_profile_tags (profile_id, tag) VALUES (?, ?)",
                    profileId,
                    tag);
        }

        assertThatThrownBy(() -> jdbcTemplate.update(
                        "INSERT INTO food_map_profile_tags (profile_id, tag) VALUES (?, ?)",
                        profileId,
                        "CITY_WALK"))
                .isInstanceOf(DataAccessException.class)
                .hasMessageContaining("Each food map profile can have at most 5 active tags");
    }

    @Test
    void adminAuditLogsRejectsUpdates() {
        UUID actorId = seedUser(seedCity(), "audit-admin@example.test");
        UUID auditLogId = jdbcTemplate.queryForObject(
                """
                INSERT INTO admin_audit_logs (actor_id, target_type, target_id, action, reason_summary)
                VALUES (?, 'USER', ?, 'APPROVE', 'initial review')
                RETURNING id
                """,
                UUID.class,
                actorId,
                actorId);

        assertThatThrownBy(() -> jdbcTemplate.update(
                        "UPDATE admin_audit_logs SET reason_summary = ? WHERE id = ?",
                        "rewritten review",
                        auditLogId))
                .isInstanceOf(DataAccessException.class)
                .hasMessageContaining("UPDATE is not allowed on append-only log table admin_audit_logs");
    }

    @Test
    void directoryViewMetadataDoesNotExposeCredentials() {
        List<String> columnNames = jdbcTemplate.queryForList(
                """
                SELECT column_name
                FROM information_schema.columns
                WHERE table_schema = 'public'
                  AND table_name = 'v_directory_users'
                ORDER BY ordinal_position
                """,
                String.class);

        assertThat(columnNames)
                .contains("id", "nickname", "real_name")
                .doesNotContain("email_normalized", "password_hash");
    }

    private static String seedCity() {
        String cityCode = "110100";
        jdbcTemplate.update(
                """
                INSERT INTO city_catalog (
                    city_code, city_name, province_name, province_adcode, city_adcode, longitude, latitude
                )
                VALUES (?, '北京市', '北京市', '110000', ?, 116.407526, 39.904030)
                ON CONFLICT (city_code) DO NOTHING
                """,
                cityCode,
                cityCode);
        return cityCode;
    }

    private static UUID seedUser(String cityCode, String email) {
        return jdbcTemplate.queryForObject(
                """
                INSERT INTO users (
                    real_name, nickname, email_normalized, password_hash, account_status, current_city_code
                )
                VALUES ('测试同学', '测试昵称', ?, 'test-password-hash', 'ACTIVE', ?)
                RETURNING id
                """,
                UUID.class,
                email,
                cityCode);
    }

    private static UUID seedFoodMapProfile(UUID userId, String cityCode) {
        return jdbcTemplate.queryForObject(
                """
                INSERT INTO food_map_profiles (user_id, city_code, availability_status)
                VALUES (?, ?, 'OPEN_TO_MEET')
                RETURNING id
                """,
                UUID.class,
                userId,
                cityCode);
    }
}
