package com.youthmemory;

import static org.assertj.core.api.Assertions.assertThat;

import java.net.URISyntaxException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Locale;
import java.util.Set;
import java.util.TreeSet;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.junit.jupiter.api.Test;

class DatabaseMigrationContractTest {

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

    @Test
    void initialMigrationOnlyContainsP0Tables() throws Exception {
        String sql = migrationSql();
        String normalizedSql = normalize(sql);

        assertThat(createdTables(sql)).containsExactlyInAnyOrderElementsOf(P0_TABLES);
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

        for (String tableName : P0_TABLES) {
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

    private static String migrationSql() throws Exception {
        var resource = DatabaseMigrationContractTest.class
                .getClassLoader()
                .getResource("db/migration/V1__init_schema.sql");
        assertThat(resource).as("V1 migration should be available on the test classpath").isNotNull();
        try {
            return Files.readString(Path.of(resource.toURI()));
        } catch (URISyntaxException exception) {
            throw new IllegalStateException("Unable to locate V1 migration", exception);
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
