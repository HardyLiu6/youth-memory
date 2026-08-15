package com.youthmemory.database;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.youthmemory.support.PostgresTestContainerSupport;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import javax.sql.DataSource;
import org.flywaydb.core.Flyway;
import org.flywaydb.core.api.MigrationVersion;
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
@SuppressWarnings("null") // JDT cannot infer injected DataSource nullness.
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
            "contact_view_logs",
            "member_activity_events",
            "district_catalog",
            "user_card_styles");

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
    void cardStyleMigrationRegistersTheTableAndEnforcesItsOwnershipAndBackgroundGuards() {
        String cityCode = seedCity();
        UUID defaultStyleUserId = seedUser(cityCode, "card-style-default@example.test");
        UUID defaultStyleId = insertCardStyle(defaultStyleUserId, "GRAIN", null);

        assertThat(jdbcTemplate.queryForMap(
                "SELECT background, background_asset_id, accent, avatar_shape, show_avatar, version "
                        + "FROM user_card_styles WHERE id = ?", defaultStyleId))
                .containsEntry("background", "GRAIN")
                .containsEntry("background_asset_id", null)
                .containsEntry("accent", "DEFAULT")
                .containsEntry("avatar_shape", "CIRCLE")
                .containsEntry("show_avatar", true)
                .containsEntry("version", 0);
        assertThat(jdbcTemplate.update(
                "UPDATE user_card_styles SET accent = 'BLUE' WHERE id = ?", defaultStyleId)).isEqualTo(1);
        assertThat(jdbcTemplate.queryForObject(
                "SELECT version FROM user_card_styles WHERE id = ?", Integer.class, defaultStyleId)).isEqualTo(1);

        assertThatThrownBy(() -> insertCardStyle(defaultStyleUserId, "GRAIN", null))
                .isInstanceOf(DataAccessException.class);
        assertThatThrownBy(() -> jdbcTemplate.update(
                        "INSERT INTO user_card_styles (id, user_id, background, accent, avatar_shape, "
                                + "show_avatar, show_real_name_badge, show_bio, show_city, show_graduation_year, "
                                + "show_class_name, show_current_status) "
                                + "VALUES (?, ?, 'CUSTOM', 'DEFAULT', 'CIRCLE', true, true, true, true, true, true, true)",
                        UUID.randomUUID(),
                        seedUser(cityCode, "card-style-missing-asset@example.test")))
                .isInstanceOf(DataAccessException.class);

        UUID customStyleUserId = seedUser(cityCode, "card-style-custom@example.test");
        UUID backgroundAssetId = seedCardBackgroundAsset(customStyleUserId);
        UUID customStyleId = insertCardStyle(customStyleUserId, "CUSTOM", backgroundAssetId);
        assertThat(jdbcTemplate.queryForObject(
                "SELECT background_asset_id FROM user_card_styles WHERE id = ?", UUID.class, customStyleId))
                .isEqualTo(backgroundAssetId);
        assertThatThrownBy(() -> jdbcTemplate.update(
                        "UPDATE user_card_styles SET background = 'GRAIN' WHERE id = ?", customStyleId))
                .isInstanceOf(DataAccessException.class);
        assertThatThrownBy(() -> jdbcTemplate.update(
                        "DELETE FROM user_card_styles WHERE id = ?", defaultStyleId))
                .isInstanceOf(DataAccessException.class)
                .hasMessageContaining("Physical DELETE is not allowed");
    }

    @Test
    void districtCatalogSupportsUpdatesAndRejectsUncontrolledDistrictCodes() {
        assertThat(jdbcTemplate.update(
                "UPDATE district_catalog SET enabled = false, district_name = '东城更新' WHERE district_code = '110101'"))
                .isEqualTo(1);
        assertThat(jdbcTemplate.queryForMap(
                "SELECT enabled, district_name FROM district_catalog WHERE district_code = '110101'"))
                .containsEntry("enabled", false)
                .containsEntry("district_name", "东城更新");

        assertThatThrownBy(() -> jdbcTemplate.update(
                        "INSERT INTO district_catalog (district_code, district_name, city_code) "
                                + "VALUES ('11010A', '非法区县', '110100')"))
                .isInstanceOf(DataAccessException.class);

        UUID userId = seedUser(seedCity(), "district-foreign-key@example.test");
        assertThatThrownBy(() -> jdbcTemplate.update(
                        "INSERT INTO food_map_profiles (user_id, city_code, district_code, availability_status) "
                                + "VALUES (?, '110100', '999999', 'OPEN_TO_MEET')",
                        userId))
                .isInstanceOf(DataAccessException.class);
    }

    @Test
    void activityMigrationCreatesConstrainedDocumentedAppendOnlyEventFacts() {
        List<String> columns = jdbcTemplate.queryForList("""
                SELECT column_name
                FROM information_schema.columns
                WHERE table_schema = 'public' AND table_name = 'member_activity_events'
                ORDER BY ordinal_position
                """, String.class);
        List<String> constraints = jdbcTemplate.queryForList("""
                SELECT constraint_name
                FROM information_schema.table_constraints
                WHERE table_schema = 'public' AND table_name = 'member_activity_events'
                """, String.class);
        List<String> indexes = jdbcTemplate.queryForList("""
                SELECT indexname FROM pg_indexes
                WHERE schemaname = 'public' AND tablename = 'member_activity_events'
                """, String.class);
        List<String> comments = jdbcTemplate.queryForList("""
                SELECT col_description('member_activity_events'::regclass, ordinal_position)
                FROM information_schema.columns
                WHERE table_schema = 'public' AND table_name = 'member_activity_events'
                ORDER BY ordinal_position
                """, String.class);

        assertThat(columns).containsExactly(
                "id", "actor_user_id", "activity_type", "visibility_scope", "created_at", "suppressed_at");
        assertThat(constraints).contains(
                "member_activity_events_pkey",
                "fk_member_activity_events_actor",
                "ck_member_activity_events_type",
                "ck_member_activity_events_scope",
                "ck_member_activity_events_suppressed");
        assertThat(indexes).contains(
                "idx_member_activity_events_visible",
                "idx_member_activity_events_actor_scope");
        assertThat(comments).hasSize(6).allMatch(comment -> comment != null && !comment.isBlank());
    }

    @Test
    void activityMigrationRejectsUncontrolledFactsAndPhysicalDeletion() {
        UUID actorId = seedUser(seedCity(), "activity-migration@example.test");
        UUID eventId = jdbcTemplate.queryForObject("""
                INSERT INTO member_activity_events (
                    actor_user_id, activity_type, visibility_scope
                ) VALUES (?, 'PROFILE_UPDATED', 'ANY_MEMBER_SURFACE')
                RETURNING id
                """, UUID.class, actorId);

        assertThatThrownBy(() -> jdbcTemplate.update("""
                INSERT INTO member_activity_events (
                    actor_user_id, activity_type, visibility_scope
                ) VALUES (?, 'FREE_TEXT_EVENT', 'DIRECTORY')
                """, actorId)).isInstanceOf(DataAccessException.class);
        assertThatThrownBy(() -> jdbcTemplate.update(
                "DELETE FROM member_activity_events WHERE id = ?", eventId))
                .isInstanceOf(DataAccessException.class)
                .hasMessageContaining("DELETE is not allowed");
    }

    @Test
    void activityMigrationAllowsOnlyTheFirstPermanentSuppressionUpdate() {
        String cityCode = seedCity();
        UUID actorId = seedUser(cityCode, "activity-immutable@example.test");
        UUID otherActorId = seedUser(cityCode, "activity-other@example.test");
        UUID eventId = jdbcTemplate.queryForObject("""
                INSERT INTO member_activity_events (
                    actor_user_id, activity_type, visibility_scope
                ) VALUES (?, 'PROFILE_UPDATED', 'DIRECTORY')
                RETURNING id
                """, UUID.class, actorId);

        assertThat(jdbcTemplate.update("""
                UPDATE member_activity_events
                SET suppressed_at = current_timestamp
                WHERE id = ?
                """, eventId)).isEqualTo(1);
        java.time.OffsetDateTime suppressedAt = jdbcTemplate.queryForObject("""
                SELECT suppressed_at FROM member_activity_events WHERE id = ?
                """, java.time.OffsetDateTime.class, eventId);
        assertThat(suppressedAt).isNotNull();

        assertThatThrownBy(() -> jdbcTemplate.update("""
                UPDATE member_activity_events SET suppressed_at = NULL WHERE id = ?
                """, eventId)).isInstanceOf(DataAccessException.class);
        assertThatThrownBy(() -> jdbcTemplate.update("""
                UPDATE member_activity_events SET suppressed_at = suppressed_at + interval '1 second'
                WHERE id = ?
                """, eventId)).isInstanceOf(DataAccessException.class);
        assertThatThrownBy(() -> jdbcTemplate.update("""
                UPDATE member_activity_events SET suppressed_at = suppressed_at WHERE id = ?
                """, eventId)).isInstanceOf(DataAccessException.class);
        assertThatThrownBy(() -> jdbcTemplate.update("""
                UPDATE member_activity_events SET actor_user_id = ? WHERE id = ?
                """, otherActorId, eventId)).isInstanceOf(DataAccessException.class);
        assertThatThrownBy(() -> jdbcTemplate.update("""
                UPDATE member_activity_events SET activity_type = 'PROFILE_PUBLISHED' WHERE id = ?
                """, eventId)).isInstanceOf(DataAccessException.class);
        assertThatThrownBy(() -> jdbcTemplate.update("""
                UPDATE member_activity_events SET visibility_scope = 'FOOD_MAP' WHERE id = ?
                """, eventId)).isInstanceOf(DataAccessException.class);
        assertThatThrownBy(() -> jdbcTemplate.update("""
                UPDATE member_activity_events SET created_at = created_at + interval '1 second'
                WHERE id = ?
                """, eventId)).isInstanceOf(DataAccessException.class);
        assertThatThrownBy(() -> jdbcTemplate.update("""
                UPDATE member_activity_events SET id = ? WHERE id = ?
                """, UUID.randomUUID(), eventId)).isInstanceOf(DataAccessException.class);

        assertThat(jdbcTemplate.queryForObject("""
                SELECT suppressed_at FROM member_activity_events WHERE id = ?
                """, java.time.OffsetDateTime.class, eventId)).isEqualTo(suppressedAt);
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
    void migrationAddsDisabledPreviousStatusForReviewSafeAccountReenable() {
        List<String> columnNames = jdbcTemplate.queryForList(
                """
                SELECT column_name
                FROM information_schema.columns
                WHERE table_schema = 'public'
                  AND table_name = 'users'
                """,
                String.class);

        assertThat(columnNames).contains("disabled_previous_status");
    }

    @Test
    void disabledStatusMigrationBackfillsPriorStateAndRejectsInvalidValues() {
        String schema = "backfill_" + UUID.randomUUID().toString().replace("-", "");
        jdbcTemplate.execute("CREATE SCHEMA " + schema);
        String separator = POSTGRES.getJdbcUrl().contains("?") ? "&" : "?";
        DataSource dataSource = DataSourceBuilder.create()
                .url(POSTGRES.getJdbcUrl() + separator + "currentSchema=" + schema)
                .username(POSTGRES.getUsername())
                .password(POSTGRES.getPassword())
                .driverClassName(POSTGRES.getDriverClassName())
                .build();
        Flyway v1 = Flyway.configure()
                .dataSource(dataSource)
                .schemas(schema)
                .defaultSchema(schema)
                .locations("classpath:db/migration")
                .target(MigrationVersion.fromVersion("1"))
                .load();
        v1.migrate();
        JdbcTemplate v1Jdbc = new JdbcTemplate(dataSource);
        insertDisabledUser(v1Jdbc, "pending-disabled@example.test", null, null);
        insertDisabledUser(v1Jdbc, "active-disabled@example.test", "2026-01-01T00:00:00Z", null);
        insertDisabledUser(v1Jdbc, "rejected-disabled@example.test", null, "资料不匹配");

        Flyway.configure()
                .dataSource(dataSource)
                .schemas(schema)
                .defaultSchema(schema)
                .locations("classpath:db/migration")
                .load()
                .migrate();

        assertThat(v1Jdbc.queryForMap(
                """
                SELECT
                    max(disabled_previous_status) FILTER (WHERE email_normalized = 'pending-disabled@example.test')
                        AS pending_status,
                    max(disabled_previous_status) FILTER (WHERE email_normalized = 'active-disabled@example.test')
                        AS active_status,
                    max(disabled_previous_status) FILTER (WHERE email_normalized = 'rejected-disabled@example.test')
                        AS rejected_status
                FROM users
                """))
                .containsEntry("pending_status", "PENDING")
                .containsEntry("active_status", "ACTIVE")
                .containsEntry("rejected_status", "REJECTED");
        assertThatThrownBy(() -> v1Jdbc.update(
                        "UPDATE users SET disabled_previous_status = 'DELETED' "
                                + "WHERE email_normalized = 'pending-disabled@example.test'"))
                .isInstanceOf(DataAccessException.class);
        assertThatThrownBy(() -> v1Jdbc.update(
                        "UPDATE users SET disabled_previous_status = NULL "
                                + "WHERE email_normalized = 'active-disabled@example.test'"))
                .isInstanceOf(DataAccessException.class);
        assertThatThrownBy(() -> v1Jdbc.update(
                        "UPDATE users SET account_status = 'ACTIVE' "
                                + "WHERE email_normalized = 'rejected-disabled@example.test'"))
                .isInstanceOf(DataAccessException.class);
    }

    @Test
    void v6DisablesVisibleLegacyNonCityProfilesWithoutChangingLocationFields() {
        String schema = "district_upgrade_" + UUID.randomUUID().toString().replace("-", "");
        jdbcTemplate.execute("CREATE SCHEMA " + schema);
        String separator = POSTGRES.getJdbcUrl().contains("?") ? "&" : "?";
        DataSource dataSource = DataSourceBuilder.create()
                .url(POSTGRES.getJdbcUrl() + separator + "currentSchema=" + schema)
                .username(POSTGRES.getUsername())
                .password(POSTGRES.getPassword())
                .driverClassName(POSTGRES.getDriverClassName())
                .build();
        Flyway.configure()
                .dataSource(dataSource)
                .schemas(schema)
                .defaultSchema(schema)
                .locations("classpath:db/migration")
                .target(MigrationVersion.fromVersion("5"))
                .load()
                .migrate();
        JdbcTemplate v5Jdbc = new JdbcTemplate(dataSource);
        UUID cityProfileId = insertLegacyVisibleFoodMapProfile(
                v5Jdbc, "legacy-city@example.test", "CITY", null, null, "北京市");
        UUID districtProfileId = insertLegacyVisibleFoodMapProfile(
                v5Jdbc, "legacy-district@example.test", "DISTRICT", 39.90403, 116.407526, "东城区");
        UUID preciseProfileId = insertLegacyVisibleFoodMapProfile(
                v5Jdbc, "legacy-precise@example.test", "PRECISE", 39.91403, 116.417526, "校园门口");
        List<Map<String, Object>> locationBefore = v5Jdbc.queryForList(
                "SELECT id, location_precision, location_lat, location_lng, location_text "
                        + "FROM food_map_profiles ORDER BY location_precision");

        Flyway.configure()
                .dataSource(dataSource)
                .schemas(schema)
                .defaultSchema(schema)
                .locations("classpath:db/migration")
                .load()
                .migrate();

        assertThat(v5Jdbc.queryForObject(
                "SELECT visible FROM food_map_profiles WHERE id = ?", Boolean.class, cityProfileId)).isTrue();
        assertThat(v5Jdbc.queryForObject(
                "SELECT visible FROM food_map_profiles WHERE id = ?", Boolean.class, districtProfileId)).isFalse();
        assertThat(v5Jdbc.queryForObject(
                "SELECT visible FROM food_map_profiles WHERE id = ?", Boolean.class, preciseProfileId)).isFalse();
        assertThat(v5Jdbc.queryForList(
                "SELECT id, location_precision, location_lat, location_lng, location_text "
                        + "FROM food_map_profiles ORDER BY location_precision"))
                .containsExactlyElementsOf(locationBefore);
        assertThat(v5Jdbc.queryForList(
                "SELECT district_code FROM food_map_profiles WHERE id IN (?, ?, ?)",
                String.class,
                cityProfileId,
                districtProfileId,
                preciseProfileId)).containsOnlyNulls();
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

    private static UUID insertCardStyle(UUID userId, String background, UUID backgroundAssetId) {
        UUID cardStyleId = UUID.randomUUID();
        return jdbcTemplate.queryForObject(
                """
                INSERT INTO user_card_styles (
                    id, user_id, background, background_asset_id, accent, avatar_shape,
                    show_avatar, show_real_name_badge, show_bio, show_city,
                    show_graduation_year, show_class_name, show_current_status
                ) VALUES (?, ?, ?, ?, 'DEFAULT', 'CIRCLE', true, true, true, true, true, true, true)
                RETURNING id
                """,
                UUID.class,
                cardStyleId,
                userId,
                background,
                backgroundAssetId);
    }

    private static UUID seedCardBackgroundAsset(UUID ownerId) {
        return jdbcTemplate.queryForObject(
                """
                INSERT INTO media_assets (
                    owner_id, bucket_name, object_key, content_type, size_bytes, sha256, purpose
                ) VALUES (?, 'test-bucket', ?, 'image/png', 1, repeat('a', 64), 'PROFILE_CARD_BACKGROUND')
                RETURNING id
                """,
                UUID.class,
                ownerId,
                "card-background/" + UUID.randomUUID());
    }

    private static UUID insertLegacyVisibleFoodMapProfile(
            JdbcTemplate targetJdbc,
            String email,
            String locationPrecision,
            Double locationLat,
            Double locationLng,
            String locationText) {
        UUID userId = targetJdbc.queryForObject(
                "INSERT INTO users (real_name, email_normalized, password_hash, account_status, current_city_code) "
                        + "VALUES ('迁移资料', ?, 'test-password-hash', 'ACTIVE', '110100') RETURNING id",
                UUID.class,
                email);
        return targetJdbc.queryForObject(
                "INSERT INTO food_map_profiles (user_id, city_code, location_precision, location_lat, location_lng, "
                        + "location_text, availability_status, visible, privacy_policy_version, privacy_confirmed_at) "
                        + "VALUES (?, '110100', ?, ?, ?, ?, 'OPEN_TO_MEET', true, 'v5-privacy', current_timestamp) "
                        + "RETURNING id",
                UUID.class,
                userId,
                locationPrecision,
                locationLat,
                locationLng,
                locationText);
    }

    private static void insertDisabledUser(
            JdbcTemplate targetJdbc,
            String email,
            String approvedAt,
            String rejectionReason) {
        targetJdbc.update(
                """
                INSERT INTO users (
                    real_name, email_normalized, password_hash, account_status, approved_at, rejection_reason
                ) VALUES ('迁移测试', ?, 'test-password-hash', 'DISABLED', ?::timestamptz, ?)
                """,
                email,
                approvedAt,
                rejectionReason);
    }
}
