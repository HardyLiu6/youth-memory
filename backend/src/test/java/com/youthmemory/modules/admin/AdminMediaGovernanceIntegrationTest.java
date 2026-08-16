package com.youthmemory.modules.admin;

import static org.assertj.core.api.Assertions.assertThat;

import com.youthmemory.support.PostgresTestContainerSupport;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.jdbc.Sql;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = {"debug=false", "app.admin.bootstrap.enabled=false", "app.admission.login-minute-limit=100"})
@Sql("/db/testdata/admin-media-api.sql")
@SuppressWarnings({"rawtypes", "unchecked", "null"}) // RestTemplate Map.class JSON boundary.
class AdminMediaGovernanceIntegrationTest extends PostgresTestContainerSupport {
    private static final UUID ACTIVE_ASSET = UUID.fromString("92000000-0000-0000-0000-000000000001");
    private static final UUID CARD_BACKGROUND_ASSET =
            UUID.fromString("92000000-0000-0000-0000-000000000004");
    @LocalServerPort private int port;
    @Autowired private TestRestTemplate restTemplate;
    @Autowired private JdbcTemplate jdbcTemplate;

    @DynamicPropertySource
    static void postgresProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", POSTGRES::getJdbcUrl);
        registry.add("spring.datasource.username", POSTGRES::getUsername);
        registry.add("spring.datasource.password", POSTGRES::getPassword);
        registry.add("spring.datasource.driver-class-name", POSTGRES::getDriverClassName);
        registry.add("spring.flyway.enabled", () -> "true");
    }

    @Test
    void activeAdminListsStableFilteredExactWhitelist() {
        ResponseEntity<Map> response = exchange("/api/v1/admin/media-assets?status=active&purpose=avatar&page=1&pageSize=50",
                HttpMethod.GET, null, "media-admin@example.com");

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        Map page = (Map) response.getBody().get("data");
        assertThat(page).containsEntry("page", 1).containsEntry("pageSize", 50).containsEntry("total", 1);
        List<Map<String, Object>> items = (List<Map<String, Object>>) page.get("items");
        assertThat(items).singleElement().satisfies(item -> assertThat(item).containsOnlyKeys(
                "id", "ownerId", "purpose", "status", "contentType", "sizeBytes",
                "width", "height", "createdAt", "updatedAt"));
        assertThat(response.getBody().toString()).doesNotContain(
                "bucketName", "objectKey", "sha256", "private-avatar", "private-one", "media-user@example.com");
    }

    @Test
    void pathAndCollectionDeletePersistAndWriteOneSanitizedAudit() {
        String reason = "删除 bucketName=private-avatar objectKey=avatars/private-one.webp 联系 secret@example.com";
        ResponseEntity<Map> deleted = exchange("/api/v1/admin/media-assets/" + ACTIVE_ASSET,
                HttpMethod.PATCH, Map.of("action", "DELETE", "reason", reason), "media-admin@example.com");

        assertThat(deleted.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(status(ACTIVE_ASSET)).isEqualTo("PENDING_DELETE");
        Map<String, Object> audit = jdbcTemplate.queryForMap(
                "SELECT target_type, action, reason_summary, host(actor_ip) actor_ip FROM admin_audit_logs WHERE target_id = ?",
                ACTIVE_ASSET);
        assertThat(audit).containsEntry("target_type", "MEDIA_ASSET").containsEntry("action", "MEDIA_DELETE")
                .containsEntry("actor_ip", "127.0.0.0");
        assertThat(audit.get("reason_summary").toString()).doesNotContain(
                "private-avatar", "private-one", "secret@example.com");

        ResponseEntity<Map> repeated = exchange("/api/v1/admin/media-assets", HttpMethod.PATCH,
                Map.of("assetId", ACTIVE_ASSET.toString(), "action", "DELETE", "reason", reason),
                "media-admin@example.com");
        assertThat(repeated.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(repeated.getBody().toString()).doesNotContain(reason, "private-avatar", "private-one", "secret@example.com");
        assertThat(auditCount(ACTIVE_ASSET)).isEqualTo(1);
    }

    @Test
    void deletingCurrentCardBackgroundAtomicallyClearsItsBinding() {
        ResponseEntity<Map> deleted = exchange("/api/v1/admin/media-assets/" + CARD_BACKGROUND_ASSET,
                HttpMethod.PATCH, Map.of("action", "DELETE", "reason", "资源违规"),
                "media-admin@example.com");

        assertThat(deleted.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(status(CARD_BACKGROUND_ASSET)).isEqualTo("PENDING_DELETE");
        assertThat(jdbcTemplate.queryForMap(
                "SELECT background, background_asset_id FROM user_card_styles WHERE id = ?",
                UUID.fromString("93000000-0000-0000-0000-000000000001")))
                .containsEntry("background", "GRAIN")
                .containsEntry("background_asset_id", null);
    }

    @Test
    void failedCardBackgroundDeletionRollsBackBindingClear() {
        jdbcTemplate.update(
                "UPDATE media_assets SET status = 'PENDING_DELETE' WHERE id = ?", CARD_BACKGROUND_ASSET);

        ResponseEntity<Map> failed = exchange("/api/v1/admin/media-assets/" + CARD_BACKGROUND_ASSET,
                HttpMethod.PATCH, Map.of("action", "DELETE", "reason", "重复删除"),
                "media-admin@example.com");

        assertThat(failed.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(auditCount(CARD_BACKGROUND_ASSET)).isZero();
        assertThat(jdbcTemplate.queryForMap(
                "SELECT background, background_asset_id FROM user_card_styles WHERE id = ?",
                UUID.fromString("93000000-0000-0000-0000-000000000001")))
                .containsEntry("background", "CUSTOM")
                .containsEntry("background_asset_id", CARD_BACKGROUND_ASSET);
    }

    @Test
    void ordinaryUserAndInactiveAdminAreForbidden() {
        assertThat(exchange("/api/v1/admin/media-assets", HttpMethod.GET, null, "media-user@example.com")
                .getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
        HttpHeaders staleAdminHeaders = bearerHeaders("media-disabled-admin@example.com");
        jdbcTemplate.update("UPDATE users SET account_status = 'DISABLED', disabled_previous_status = 'ACTIVE' "
                + "WHERE email_normalized = ?", "media-disabled-admin@example.com");
        ResponseEntity<Map> inactive = restTemplate.exchange(
                "http://localhost:" + port + "/api/v1/admin/media-assets", HttpMethod.GET,
                new HttpEntity<>(staleAdminHeaders), Map.class);
        assertThat(inactive.getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
    }

    @Test
    void invalidActionUuidFiltersAndPaginationAreRejectedWithoutWrites() {
        assertThat(exchange("/api/v1/admin/media-assets/" + ACTIVE_ASSET, HttpMethod.PATCH,
                Map.of("action", "HIDE"), "media-admin@example.com").getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(exchange("/api/v1/admin/media-assets", HttpMethod.PATCH,
                Map.of("assetId", "not-a-uuid", "action", "DELETE"), "media-admin@example.com")
                .getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(exchange("/api/v1/admin/media-assets?status=UNKNOWN", HttpMethod.GET, null,
                "media-admin@example.com").getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(exchange("/api/v1/admin/media-assets?purpose=MEMORY_IMAGE", HttpMethod.GET, null,
                "media-admin@example.com").getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(exchange("/api/v1/admin/media-assets?page=0", HttpMethod.GET, null,
                "media-admin@example.com").getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(exchange("/api/v1/admin/media-assets?pageSize=51", HttpMethod.GET, null,
                "media-admin@example.com").getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(status(ACTIVE_ASSET)).isEqualTo("ACTIVE");
        assertThat(auditCount(ACTIVE_ASSET)).isZero();
    }

    private ResponseEntity<Map> exchange(String path, HttpMethod method, Object body, String email) {
        return restTemplate.exchange("http://localhost:" + port + path, method,
                new HttpEntity<>(body, bearerHeaders(email)), Map.class);
    }

    private HttpHeaders bearerHeaders(String email) {
        ResponseEntity<Map> login = restTemplate.postForEntity("http://localhost:" + port + "/api/v1/auth/login",
                Map.of("email", email, "password", "password123456"), Map.class);
        String token = (String) ((Map) login.getBody().get("data")).get("accessToken");
        HttpHeaders headers = new HttpHeaders();
        headers.setBearerAuth(token);
        return headers;
    }

    private String status(UUID assetId) {
        return jdbcTemplate.queryForObject("SELECT status FROM media_assets WHERE id = ?", String.class, assetId);
    }

    private int auditCount(UUID assetId) {
        return jdbcTemplate.queryForObject("SELECT count(*) FROM admin_audit_logs WHERE target_id = ?",
                Integer.class, assetId);
    }
}
