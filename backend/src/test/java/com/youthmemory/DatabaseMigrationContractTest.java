package com.youthmemory;

import static org.assertj.core.api.Assertions.assertThat;

import java.net.URISyntaxException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.junit.jupiter.api.Test;

class DatabaseMigrationContractTest {

    private static final Set<String> V1_TABLES = Set.of(
            "users",
            "user_contacts",
            "city_catalog",
            "food_map_profiles",
            "food_map_profile_tags",
            "media_assets",
            "invite_codes",
            "admin_audit_logs",
            "contact_view_logs");
    private static final Set<String> CURRENT_TABLES = Set.of(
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
    private static final Map<String, Integer> V6_DISTRICT_COUNTS_BY_CITY = Map.of(
            "110100", 16,
            "310100", 16,
            "440100", 11,
            "440300", 9,
            "330100", 13,
            "320100", 11,
            "510100", 20,
            "420100", 13,
            "610100", 13,
            "500100", 26);

    private static final Map<String, Set<String>> V1_TABLE_COLUMNS = Map.ofEntries(
            Map.entry("city_catalog", Set.of(
                    "id",
                    "city_code",
                    "city_name",
                    "province_name",
                    "province_adcode",
                    "city_adcode",
                    "longitude",
                    "latitude",
                    "enabled",
                    "catalog_version",
                    "created_at",
                    "updated_at",
                    "created_by",
                    "updated_by",
                    "deleted_at",
                    "version")),
            Map.entry("users", Set.of(
                    "id",
                    "real_name",
                    "nickname",
                    "email_normalized",
                    "password_hash",
                    "role",
                    "account_status",
                    "class_name",
                    "major",
                    "graduation_year",
                    "current_city_code",
                    "current_status",
                    "bio",
                    "avatar_asset_id",
                    "directory_visible",
                    "show_real_name",
                    "show_avatar",
                    "rejection_reason",
                    "approved_at",
                    "approved_by",
                    "disabled_at",
                    "disabled_by",
                    "deletion_requested_at",
                    "reapply_count",
                    "created_at",
                    "updated_at",
                    "created_by",
                    "updated_by",
                    "deleted_at",
                    "version")),
            Map.entry("user_contacts", Set.of(
                    "id",
                    "user_id",
                    "contact_type",
                    "encrypted_value",
                    "encryption_key_id",
                    "visible_to_active_users",
                    "created_at",
                    "updated_at",
                    "created_by",
                    "updated_by",
                    "deleted_at",
                    "version")),
            Map.entry("food_map_profiles", Set.of(
                    "id",
                    "user_id",
                    "city_code",
                    "location_precision",
                    "location_lat",
                    "location_lng",
                    "location_text",
                    "availability_status",
                    "message",
                    "visible",
                    "moderation_status",
                    "hidden_at",
                    "hidden_by",
                    "privacy_policy_version",
                    "privacy_confirmed_at",
                    "created_at",
                    "updated_at",
                    "created_by",
                    "updated_by",
                    "deleted_at",
                    "version")),
            Map.entry("food_map_profile_tags", Set.of(
                    "id",
                    "profile_id",
                    "tag",
                    "created_at",
                    "updated_at",
                    "created_by",
                    "updated_by",
                    "deleted_at",
                    "version")),
            Map.entry("media_assets", Set.of(
                    "id",
                    "owner_id",
                    "bucket_name",
                    "object_key",
                    "content_type",
                    "size_bytes",
                    "width",
                    "height",
                    "sha256",
                    "purpose",
                    "status",
                    "created_at",
                    "updated_at",
                    "created_by",
                    "updated_by",
                    "deleted_at",
                    "version")),
            Map.entry("invite_codes", Set.of(
                    "id",
                    "code_hash",
                    "hash_algorithm",
                    "max_uses",
                    "used_count",
                    "expires_at",
                    "disabled",
                    "disabled_at",
                    "disabled_by",
                    "note",
                    "created_at",
                    "updated_at",
                    "created_by",
                    "updated_by",
                    "deleted_at",
                    "version")),
            Map.entry("admin_audit_logs", Set.of(
                    "id",
                    "actor_id",
                    "actor_ip",
                    "target_type",
                    "target_id",
                    "action",
                    "reason_summary",
                    "metadata",
                    "created_at")),
            Map.entry("contact_view_logs", Set.of(
                    "id",
                    "viewer_id",
                    "target_user_id",
                    "contact_type",
                    "viewer_ip",
                    "user_agent",
                    "created_at")));

    @Test
    void initialMigrationOnlyContainsP0Tables() throws Exception {
        String sql = migrationSql();
        String normalizedSql = normalize(sql);

        assertThat(createdTables(sql)).containsExactlyInAnyOrderElementsOf(V1_TABLES);
        assertThat(normalizedSql)
                .doesNotContain("CREATE TYPE")
                .doesNotContain("CREATE TABLE MEMORIES")
                .doesNotContain("MEMORY_IMAGE")
                .doesNotContain("MEMORY_TAG")
                .doesNotContain("MEMORY_STATUS");
    }

    @Test
    void p0TablesUseUuidPrimaryKeysAndRequiredFrontendFields() throws Exception {
        String normalizedSql = normalize(migrationSql());

        for (String tableName : V1_TABLES) {
            assertThat(tableBlock(normalizedSql, tableName))
                    .as("%s should use the project UUID primary key convention", tableName)
                    .contains("ID UUID PRIMARY KEY DEFAULT GEN_RANDOM_UUID()");
        }

        assertThat(normalizedSql)
                .contains("PROVINCE_ADCODE VARCHAR(12)")
                .contains("CITY_ADCODE VARCHAR(12)")
                .contains("GRADUATION_YEAR SMALLINT")
                .contains("CURRENT_STATUS VARCHAR(32)")
                .contains("ENCRYPTION_KEY_ID VARCHAR(64)")
                .contains("PRIVACY_POLICY_VERSION VARCHAR(32)")
                .contains("PROFILE_ID UUID NOT NULL")
                .contains("CONSTRAINT CK_LOCATION_PRECISION")
                .contains("CONSTRAINT CK_MEDIA_PURPOSE")
                .contains("CONSTRAINT CK_CONTACT_TYPE");
    }

    @Test
    void initialMigrationIncludesPrivacyAndSafetyGuards() throws Exception {
        String normalizedSql = normalize(migrationSql());
        String directoryView = viewBlock(normalizedSql, "v_directory_users");
        String foodMapProfiles = tableBlock(normalizedSql, "food_map_profiles");
        String foodMapProfileTags = tableBlock(normalizedSql, "food_map_profile_tags");

        assertThat(normalizedSql)
                .contains("CREATE OR REPLACE FUNCTION TRG_LIMIT_FOOD_MAP_PROFILE_TAGS()")
                .contains("CREATE TRIGGER TRG_FOOD_MAP_PROFILE_TAGS_LIMIT")
                .contains("CREATE TRIGGER TRG_FOOD_MAP_PROFILE_TAGS_UPDATED_AT")
                .contains("CREATE OR REPLACE FUNCTION TRG_BLOCK_PHYSICAL_DELETE()")
                .contains("CREATE TRIGGER TRG_USERS_BLOCK_DELETE")
                .contains("CREATE VIEW V_DIRECTORY_USERS AS");

        assertThat(foodMapProfiles)
                .contains("LOCATION_PRECISION = 'CITY' AND LOCATION_LAT IS NULL AND LOCATION_LNG IS NULL")
                .contains("LOCATION_PRECISION IN ('DISTRICT', 'PRECISE')")
                .contains("LOCATION_LAT IS NOT NULL AND LOCATION_LNG IS NOT NULL");
        assertThat(foodMapProfileTags)
                .contains("UPDATED_AT TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP")
                .contains("VERSION INTEGER NOT NULL DEFAULT 0");
        assertThat(directoryView)
                .doesNotContain("EMAIL_NORMALIZED")
                .doesNotContain("PASSWORD_HASH")
                .doesNotContain("ENCRYPTED_VALUE");
    }

    @Test
    void initialMigrationDocumentsP0TablesAndColumns() throws Exception {
        String normalizedSql = normalize(migrationSql());

        for (String tableName : V1_TABLES) {
            assertThat(normalizedSql)
                    .as("%s should have a Chinese table comment", tableName)
                    .contains("COMMENT ON TABLE " + tableName.toUpperCase(Locale.ROOT) + " IS");
        }

        V1_TABLE_COLUMNS.forEach((tableName, columnNames) -> columnNames.forEach(columnName -> assertThat(normalizedSql)
                .as("%s.%s should have a Chinese column comment", tableName, columnName)
                .contains("COMMENT ON COLUMN "
                        + tableName.toUpperCase(Locale.ROOT)
                        + "."
                        + columnName.toUpperCase(Locale.ROOT)
                        + " IS")));
    }

    @Test
    void currentMigrationsContainCardStylesAndV5OnlyAddsSafeActivityFacts() throws Exception {
        String v1 = migrationSql("db/migration/V1__init_schema.sql");
        String v5 = migrationSql("db/migration/V5__create_member_activity_events.sql");
        String v6 = migrationSql("db/migration/V6__create_district_catalog.sql");
        String v7 = migrationSql("db/migration/V7__create_user_card_styles.sql");
        Set<String> current = new TreeSet<>(createdTables(v1));
        current.addAll(createdTables(v5));
        current.addAll(createdTables(v6));
        current.addAll(createdTables(v7));
        String normalized = normalize(v5);

        assertThat(current).containsExactlyInAnyOrderElementsOf(CURRENT_TABLES);
        assertThat(createdTables(v5)).containsExactly("member_activity_events");
        assertThat(tableBlock(normalized, "member_activity_events"))
                .contains("ID UUID PRIMARY KEY DEFAULT GEN_RANDOM_UUID()")
                .contains("ACTOR_USER_ID UUID NOT NULL")
                .contains("ACTIVITY_TYPE VARCHAR(48) NOT NULL")
                .contains("VISIBILITY_SCOPE VARCHAR(24) NOT NULL")
                .contains("CREATED_AT TIMESTAMPTZ NOT NULL")
                .contains("SUPPRESSED_AT TIMESTAMPTZ")
                .contains("CONSTRAINT CK_MEMBER_ACTIVITY_EVENTS_TYPE CHECK")
                .contains("CONSTRAINT CK_MEMBER_ACTIVITY_EVENTS_SCOPE CHECK")
                .contains("CONSTRAINT CK_MEMBER_ACTIVITY_EVENTS_SUPPRESSED CHECK");
        assertThat(normalized)
                .contains("CREATE INDEX IDX_MEMBER_ACTIVITY_EVENTS_VISIBLE")
                .contains("CREATE INDEX IDX_MEMBER_ACTIVITY_EVENTS_ACTOR_SCOPE")
                .contains("CREATE TRIGGER TRG_MEMBER_ACTIVITY_EVENTS_BLOCK_DELETE")
                .contains("COMMENT ON TABLE MEMBER_ACTIVITY_EVENTS IS");
        for (String column : Set.of(
                "id", "actor_user_id", "activity_type", "visibility_scope", "created_at", "suppressed_at")) {
            assertThat(normalized).contains(
                    "COMMENT ON COLUMN MEMBER_ACTIVITY_EVENTS." + column.toUpperCase(Locale.ROOT) + " IS");
        }
        assertThat(normalized)
                .doesNotContain("INSERT INTO")
                .doesNotContain("EMAIL_NORMALIZED")
                .doesNotContain("ENCRYPTED_VALUE")
                .doesNotContain("MESSAGE VARCHAR")
                .doesNotContain("LOCATION_LAT")
                .doesNotContain("LOCATION_LNG")
                .doesNotContain("LOCATION_TEXT");
    }

    @Test
    void v6CreatesControlledDistrictCatalogAndProtectsLegacyDistrictProfiles() throws Exception {
        String v6 = migrationSql("db/migration/V6__create_district_catalog.sql");
        String normalized = normalize(v6);
        String districtCatalog = tableBlock(normalized, "district_catalog");

        assertThat(createdTables(v6)).containsExactly("district_catalog");
        assertThat(districtCatalog)
                .contains("DISTRICT_CODE VARCHAR(6) NOT NULL")
                .contains("CITY_CODE VARCHAR(12) NOT NULL")
                .contains("DISTRICT_NAME VARCHAR(64) NOT NULL")
                .contains("ENABLED BOOLEAN NOT NULL DEFAULT TRUE")
                .contains("CREATED_AT TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP")
                .contains("UPDATED_AT TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP")
                .contains("CONSTRAINT UK_DISTRICT_CATALOG_DISTRICT_CODE UNIQUE (DISTRICT_CODE)")
                .contains("CHECK (DISTRICT_CODE ~ '^[0-9]{6}$')")
                .contains("FOREIGN KEY (CITY_CODE) REFERENCES CITY_CATALOG(CITY_CODE)");
        assertThat(normalized)
                .contains("CREATE FUNCTION TRG_SET_DISTRICT_CATALOG_UPDATED_AT()")
                .contains("IF NEW.UPDATED_AT IS NOT DISTINCT FROM OLD.UPDATED_AT THEN")
                .contains("NEW.UPDATED_AT = CURRENT_TIMESTAMP")
                .contains("EXECUTE FUNCTION TRG_SET_DISTRICT_CATALOG_UPDATED_AT()")
                .contains("CREATE INDEX IDX_DISTRICT_CATALOG_CITY_CODE ON DISTRICT_CATALOG(CITY_CODE, DISTRICT_CODE)")
                .contains("ALTER TABLE FOOD_MAP_PROFILES ADD COLUMN DISTRICT_CODE VARCHAR(6)")
                .contains("CONSTRAINT FK_FOOD_MAP_PROFILES_DISTRICT FOREIGN KEY (DISTRICT_CODE) REFERENCES DISTRICT_CATALOG(DISTRICT_CODE)")
                .contains("CHECK (DISTRICT_CODE IS NULL OR DISTRICT_CODE ~ '^[0-9]{6}$')")
                .contains("CREATE INDEX IDX_FOOD_MAP_PROFILES_DISTRICT_CODE ON FOOD_MAP_PROFILES(DISTRICT_CODE)")
                .contains("UPDATE FOOD_MAP_PROFILES")
                .contains("LOCATION_PRECISION <> 'CITY'")
                .contains("DISTRICT_CODE IS NULL")
                .contains("VISIBLE = FALSE")
                .contains("'110101', '东城区', '110100'")
                .contains("'310101', '黄浦区', '310100'")
                .contains("'440103', '荔湾区', '440100'")
                .contains("'440303', '罗湖区', '440300'")
                .contains("'330102', '上城区', '330100'")
                .contains("'320102', '玄武区', '320100'")
                .contains("'510104', '锦江区', '510100'")
                .contains("'420102', '江岸区', '420100'")
                .contains("'610102', '新城区', '610100'")
                .contains("'500101', '万州区', '500100'");
    }

    @Test
    void v6SeedsEveryDistrictExactlyOnceForTheTenEnabledCities() throws Exception {
        String v6 = migrationSql("db/migration/V6__create_district_catalog.sql");
        Matcher matcher = Pattern.compile("\\('([0-9]{6})',\\s*'[^']+',\\s*'([0-9]{6})'\\)").matcher(v6);
        Set<String> districtCodes = new TreeSet<>();
        Map<String, Integer> countsByCity = new HashMap<>();
        int tupleCount = 0;

        while (matcher.find()) {
            tupleCount++;
            districtCodes.add(matcher.group(1));
            countsByCity.merge(matcher.group(2), 1, Integer::sum);
        }

        assertThat(tupleCount).isEqualTo(148);
        assertThat(districtCodes).hasSize(148);
        assertThat(countsByCity).containsExactlyInAnyOrderEntriesOf(V6_DISTRICT_COUNTS_BY_CITY);
    }

    @Test
    void v7CreatesOneAuditedCardStylePerUserAndExtendsMediaPurpose() throws Exception {
        String v7 = migrationSql("db/migration/V7__create_user_card_styles.sql");
        String normalized = normalize(v7);
        String cardStyles = tableBlock(normalized, "user_card_styles");

        assertThat(createdTables(v7)).containsExactly("user_card_styles");
        assertThat(cardStyles)
                .contains("USER_ID UUID NOT NULL UNIQUE")
                .contains("BACKGROUND VARCHAR(16) NOT NULL")
                .contains("BACKGROUND_ASSET_ID UUID")
                .contains("ACCENT VARCHAR(16) NOT NULL")
                .contains("AVATAR_SHAPE VARCHAR(16) NOT NULL")
                .contains("SHOW_AVATAR BOOLEAN NOT NULL")
                .contains("SHOW_REAL_NAME_BADGE BOOLEAN NOT NULL")
                .contains("SHOW_BIO BOOLEAN NOT NULL")
                .contains("SHOW_CITY BOOLEAN NOT NULL")
                .contains("SHOW_GRADUATION_YEAR BOOLEAN NOT NULL")
                .contains("SHOW_CLASS_NAME BOOLEAN NOT NULL")
                .contains("SHOW_CURRENT_STATUS BOOLEAN NOT NULL")
                .contains("CREATED_AT TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP")
                .contains("UPDATED_AT TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP")
                .contains("CREATED_BY UUID")
                .contains("UPDATED_BY UUID")
                .contains("DELETED_AT TIMESTAMPTZ")
                .contains("VERSION INTEGER NOT NULL DEFAULT 0")
                .contains("BACKGROUND = 'CUSTOM' AND BACKGROUND_ASSET_ID IS NOT NULL")
                .contains("BACKGROUND <> 'CUSTOM' AND BACKGROUND_ASSET_ID IS NULL")
                .contains("BACKGROUND IN ('GRAIN', 'FILMSTRIP', 'CONTOUR', 'BLUEPRINT', 'CAMPUS', 'WARM', 'CUSTOM')")
                .contains("ACCENT IN ('DEFAULT', 'FILM', 'BLUE', 'GREEN')")
                .contains("AVATAR_SHAPE IN ('CIRCLE', 'SQUIRCLE')");
        assertThat(normalized)
                .contains("ALTER TABLE MEDIA_ASSETS DROP CONSTRAINT CK_MEDIA_PURPOSE")
                .contains("CONSTRAINT CK_MEDIA_PURPOSE CHECK")
                .contains("PURPOSE IN ('AVATAR', 'SITE_IMAGE', 'PROFILE_CARD_BACKGROUND')");
    }

    private static String migrationSql() throws Exception {
        return migrationSql("db/migration/V1__init_schema.sql");
    }

    private static String migrationSql(String resourcePath) throws Exception {
        var resource = DatabaseMigrationContractTest.class
                .getClassLoader()
                .getResource(resourcePath);
        assertThat(resource).as("%s should be available on the test classpath", resourcePath).isNotNull();
        try {
            return Files.readString(Path.of(resource.toURI()));
        } catch (URISyntaxException exception) {
            throw new IllegalStateException("Unable to locate migration " + resourcePath, exception);
        }
    }

    private static Set<String> createdTables(String sql) {
        Matcher matcher = Pattern
                .compile(
                        "\\bCREATE\\s+TABLE\\s+(?:(?:[a-z_][a-z0-9_]*)\\.)?([a-z_][a-z0-9_]*)\\s*\\(",
                        Pattern.CASE_INSENSITIVE)
                .matcher(sql);
        Set<String> tableNames = new TreeSet<>();
        while (matcher.find()) {
            tableNames.add(matcher.group(1));
        }
        return tableNames;
    }

    private static String tableBlock(String normalizedSql, String tableName) {
        return requiredBlock(
                normalizedSql,
                "CREATE TABLE " + tableName.toUpperCase(Locale.ROOT) + " \\(",
                "\\);",
                tableName);
    }

    private static String viewBlock(String normalizedSql, String viewName) {
        return requiredBlock(
                normalizedSql,
                "CREATE VIEW " + viewName.toUpperCase(Locale.ROOT) + " AS",
                ";",
                viewName);
    }

    private static String requiredBlock(String text, String startPattern, String endPattern, String name) {
        Matcher matcher = Pattern.compile(startPattern + "(.*?)" + endPattern).matcher(text);
        assertThat(matcher.find()).as("%s block should exist", name).isTrue();
        return matcher.group(1);
    }

    private static String normalize(String sql) {
        return sql.replaceAll("\\s+", " ").toUpperCase(Locale.ROOT);
    }
}
