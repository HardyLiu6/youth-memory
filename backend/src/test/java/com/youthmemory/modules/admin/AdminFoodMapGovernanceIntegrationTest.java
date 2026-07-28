package com.youthmemory.modules.admin;

import static org.assertj.core.api.Assertions.assertThat;

import com.youthmemory.common.api.ApiResultCode;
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
@Sql(scripts = {"/db/testdata/food-map-api.sql", "/db/testdata/admin-food-map-api.sql"})
@SuppressWarnings({"rawtypes", "unchecked", "null"}) // RestTemplate Map.class JSON boundary.
class AdminFoodMapGovernanceIntegrationTest extends PostgresTestContainerSupport {
    private static final UUID PROFILE_ID = UUID.fromString("83000000-0000-0000-0000-000000000002");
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
    void adminListsFilteredWhitelistWithoutPrivateLocationOrContactData() {
        ResponseEntity<Map> response = exchange("/api/v1/admin/food-map-profiles?moderationStatus=normal&page=1&pageSize=2",
                HttpMethod.GET, null, "map-admin@example.com");
        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        Map page = (Map) response.getBody().get("data");
        assertThat(page).containsEntry("page", 1).containsEntry("pageSize", 2).containsEntry("total", 3);
        List<Map<String, Object>> items = (List<Map<String, Object>>) page.get("items");
        assertThat(items).hasSize(2).allSatisfy(item -> {
            assertThat(item).containsOnlyKeys("profileId", "userId", "nickname", "cityCode", "cityName",
                    "availabilityStatus", "message", "visible", "moderationStatus", "hiddenAt", "updatedAt");
        });
    }

    @Test
    void pathAndCollectionPatchWriteSanitizedAuditAndConflictDoesNotWriteAgain() {
        String secret = "联系 secret@example.com 或 13800138000";
        ResponseEntity<Map> hide = exchange("/api/v1/admin/food-map-profiles/" + PROFILE_ID,
                HttpMethod.PATCH, Map.of("action", "hide", "reason", secret), "map-admin@example.com");
        assertThat(hide.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(status()).isEqualTo("HIDDEN");
        Map<String, Object> audit = jdbcTemplate.queryForMap(
                "SELECT target_type, action, reason_summary FROM admin_audit_logs WHERE target_id = ?", PROFILE_ID);
        assertThat(audit).containsEntry("target_type", "FOOD_MAP_PROFILE").containsEntry("action", "HIDE");
        assertThat(audit.get("reason_summary").toString()).doesNotContain("secret@example.com", "13800138000");

        ResponseEntity<Map> stale = exchange("/api/v1/admin/food-map-profiles/" + PROFILE_ID,
                HttpMethod.PATCH, Map.of("action", "HIDE", "reason", secret), "map-admin@example.com");
        assertThat(stale.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(stale.getBody().toString()).doesNotContain(secret, "secret@example.com", "13800138000");
        assertThat(auditCount()).isEqualTo(1);

        ResponseEntity<Map> restore = exchange("/api/v1/admin/food-map-profiles", HttpMethod.PATCH,
                Map.of("profileId", PROFILE_ID.toString(), "action", "RESTORE", "reason", "复核通过"),
                "map-admin@example.com");
        assertThat(restore.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(status()).isEqualTo("NORMAL");
        assertThat(auditCount()).isEqualTo(2);
    }

    @Test
    void nonAdminAndInactiveAdminAreRejected() {
        assertThat(exchange("/api/v1/admin/food-map-profiles", HttpMethod.GET, null,
                "map-viewer@example.com").getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
        HttpHeaders staleAdminHeaders = bearerHeaders("map-admin-disabled@example.com");
        jdbcTemplate.update(
                "UPDATE users SET account_status = 'DISABLED', disabled_previous_status = 'ACTIVE' WHERE email_normalized = ?",
                "map-admin-disabled@example.com");
        ResponseEntity<Map> inactive = restTemplate.exchange(
                "http://localhost:" + port + "/api/v1/admin/food-map-profiles",
                HttpMethod.GET,
                new HttpEntity<>(staleAdminHeaders),
                Map.class);
        assertThat(inactive.getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
        assertThat(inactive.getBody().get("code")).isEqualTo(ApiResultCode.ACCOUNT_NOT_ACTIVE.getCode());
    }

    @Test
    void invalidRequestsAreSafeAndDoNotChangeProfile() {
        ResponseEntity<Map> badAction = exchange("/api/v1/admin/food-map-profiles/" + PROFILE_ID,
                HttpMethod.PATCH, Map.of("action", "DELETE", "reason", "secret@example.com"),
                "map-admin@example.com");
        ResponseEntity<Map> missingId = exchange("/api/v1/admin/food-map-profiles", HttpMethod.PATCH,
                Map.of("action", "HIDE", "reason", "secret@example.com"), "map-admin@example.com");
        assertThat(badAction.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(missingId.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(badAction.getBody().toString()).doesNotContain("secret@example.com");
        assertThat(missingId.getBody().toString()).doesNotContain("secret@example.com");
        assertThat(status()).isEqualTo("NORMAL");
        assertThat(auditCount()).isZero();
    }

    @Test
    void overlongReasonIsRejectedWithoutChangingProfileOrWritingAudit() {
        ResponseEntity<Map> response = exchange("/api/v1/admin/food-map-profiles/" + PROFILE_ID,
                HttpMethod.PATCH, Map.of("action", "HIDE", "reason", "a".repeat(201)),
                "map-admin@example.com");

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(status()).isEqualTo("NORMAL");
        assertThat(auditCount()).isZero();
    }

    private ResponseEntity<Map> exchange(String path, HttpMethod method, Object body, String email) {
        HttpHeaders headers = bearerHeaders(email);
        return restTemplate.exchange("http://localhost:" + port + path, method,
                new HttpEntity<>(body, headers), Map.class);
    }

    private HttpHeaders bearerHeaders(String email) {
        ResponseEntity<Map> login = restTemplate.postForEntity("http://localhost:" + port + "/api/v1/auth/login",
                Map.of("email", email, "password", "password123456"), Map.class);
        String token = (String) ((Map) login.getBody().get("data")).get("accessToken");
        HttpHeaders headers = new HttpHeaders();
        headers.setBearerAuth(token);
        return headers;
    }

    private String status() {
        return jdbcTemplate.queryForObject("SELECT moderation_status FROM food_map_profiles WHERE id = ?",
                String.class, PROFILE_ID);
    }

    private int auditCount() {
        return jdbcTemplate.queryForObject("SELECT count(*) FROM admin_audit_logs WHERE target_id = ?",
                Integer.class, PROFILE_ID);
    }
}
