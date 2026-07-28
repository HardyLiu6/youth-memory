package com.youthmemory.modules.admin;

import static org.assertj.core.api.Assertions.assertThat;

import com.youthmemory.common.api.ApiResultCode;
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
import org.springframework.test.context.jdbc.Sql;

@SpringBootTest(
        webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = {"debug=false", "app.admission.login-minute-limit=100", "app.admission.admin-write-minute-limit=100"})
@Sql(scripts = "/db/testdata/admin-invite-api.sql")
@SuppressWarnings({"rawtypes", "unchecked", "null"}) // RestTemplate Map.class JSON boundary.
class AdminInviteCodeIntegrationTest {

    private static final UUID ACTIVE_INVITE_ID = UUID.fromString("00000000-0000-0000-0000-000000000511");
    private static final String RAW_INVITE_CODE = "AbCdEfGhIjKlMnOpQrSt-_";
    private static final String INVITE_CODE_HMAC =
            "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

    @LocalServerPort
    private int port;
    @Autowired
    private TestRestTemplate restTemplate;
    @Autowired
    private JdbcTemplate jdbcTemplate;

    @Test
    void listUsesStableNewestFirstOrderFiltersDisabledAndNeverLeaksHashOrPlaintext() {
        ResponseEntity<String> response = exchange(
                "/api/v1/admin/invite-codes?disabled=false&page=1&pageSize=99",
                HttpMethod.GET,
                null,
                "invite-admin@example.com",
                String.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(response.getBody())
                .contains("\"pageSize\":50")
                .doesNotContain("codeHash", "plaintext", "1111111111111111", "2222222222222222");
        ResponseEntity<Map> mapped = exchange(
                "/api/v1/admin/invite-codes?disabled=false&page=1&pageSize=99",
                HttpMethod.GET,
                null,
                "invite-admin@example.com",
                Map.class);
        List<Map<String, Object>> items = (List<Map<String, Object>>) data(mapped.getBody()).get("items");
        assertThat(items).extracting(item -> item.get("id")).containsExactly(
                "00000000-0000-0000-0000-000000000512",
                "00000000-0000-0000-0000-000000000511");
        assertThat(items).allSatisfy(item -> assertThat(item.get("disabled")).isEqualTo(false));
    }

    @Test
    void activeUserCannotListOrCreateInviteCodes() {
        ResponseEntity<Map> list = exchange(
                "/api/v1/admin/invite-codes", HttpMethod.GET, null, "invite-user@example.com", Map.class);
        ResponseEntity<Map> create = exchange(
                "/api/v1/admin/invite-codes",
                HttpMethod.POST,
                Map.of("maxUses", 1),
                "invite-user@example.com",
                Map.class);

        assertThat(list.getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
        assertThat(create.getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
        assertThat(jdbcTemplate.queryForObject("SELECT count(*) FROM invite_codes", Integer.class)).isEqualTo(3);
    }

    @Test
    void createReturnsPlaintextOnceAndPersistsOnlyHmac() {
        ResponseEntity<Map> response = exchange(
                "/api/v1/admin/invite-codes",
                HttpMethod.POST,
                Map.of("maxUses", 4, "note", "毕业季 " + RAW_INVITE_CODE + " " + INVITE_CODE_HMAC),
                "invite-admin@example.com",
                Map.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        Map created = data(response.getBody());
        String plaintext = String.valueOf(created.get("plaintext"));
        assertThat(plaintext).hasSizeGreaterThanOrEqualTo(22);
        Map<String, Object> row = jdbcTemplate.queryForMap(
                "SELECT * FROM invite_codes WHERE id = ?", created.get("id"));
        assertThat(row.get("CODE_HASH").toString()).matches("^[0-9a-f]{64}$").isNotEqualTo(plaintext);
        assertThat(row.values())
                .filteredOn(value -> value != null)
                .noneSatisfy(value -> assertThat(String.valueOf(value)).contains(plaintext));
        assertThat(auditCount(UUID.fromString(created.get("id").toString()), "INVITE_CREATE")).isEqualTo(1);
        String auditReason = jdbcTemplate.queryForObject(
                "SELECT reason_summary FROM admin_audit_logs WHERE target_id = ? AND action = ?",
                String.class,
                UUID.fromString(created.get("id").toString()),
                "INVITE_CREATE");
        assertThat(auditReason).doesNotContain(RAW_INVITE_CODE, INVITE_CODE_HMAC).contains("毕业季");

        ResponseEntity<String> list = exchange(
                "/api/v1/admin/invite-codes", HttpMethod.GET, null, "invite-admin@example.com", String.class);
        assertThat(list.getBody()).doesNotContain(plaintext, "codeHash", "plaintext");
    }

    @Test
    void pathAndCollectionPatchDisableOnceAndStaleCallsConflictWithoutDuplicateAudit() {
        ResponseEntity<Map> path = exchange(
                "/api/v1/admin/invite-codes/" + ACTIVE_INVITE_ID,
                HttpMethod.PATCH,
                Map.of("action", "DISABLE", "reason", "批次结束"),
                "invite-admin@example.com",
                Map.class);
        ResponseEntity<Map> repeated = exchange(
                "/api/v1/admin/invite-codes/" + ACTIVE_INVITE_ID,
                HttpMethod.PATCH,
                Map.of("action", "DISABLE", "reason", "重复"),
                "invite-admin@example.com",
                Map.class);
        ResponseEntity<Map> collection = exchange(
                "/api/v1/admin/invite-codes",
                HttpMethod.PATCH,
                Map.of("id", "00000000-0000-0000-0000-000000000512", "action", "DISABLE", "reason", "重复"),
                "invite-admin@example.com",
                Map.class);

        assertThat(path.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(repeated.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(dataCode(repeated.getBody())).isEqualTo(ApiResultCode.CONFLICT.getCode());
        assertThat(collection.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(auditCount(ACTIVE_INVITE_ID, "INVITE_DISABLE")).isEqualTo(1);
    }

    private int auditCount(UUID targetId, String action) {
        return jdbcTemplate.queryForObject(
                "SELECT count(*) FROM admin_audit_logs WHERE target_id = ? AND action = ?",
                Integer.class,
                targetId,
                action);
    }

    private <T> ResponseEntity<T> exchange(
            String path, HttpMethod method, Object body, String email, Class<T> responseType) {
        HttpHeaders headers = bearerHeaders(email);
        return restTemplate.exchange(url(path), method, new HttpEntity<>(body, headers), responseType);
    }

    private HttpHeaders bearerHeaders(String email) {
        ResponseEntity<Map> login = restTemplate.postForEntity(
                url("/api/v1/auth/login"), Map.of("email", email, "password", "password123456"), Map.class);
        assertThat(login.getStatusCode()).as("login response: %s", login.getBody()).isEqualTo(HttpStatus.OK);
        assertThat(login.getBody()).containsKey("data");
        assertThat(data(login.getBody())).isNotNull();
        HttpHeaders headers = new HttpHeaders();
        headers.setBearerAuth(String.valueOf(data(login.getBody()).get("accessToken")));
        return headers;
    }

    private String url(String path) {
        return "http://localhost:" + port + path;
    }

    private static Map data(Map body) {
        return (Map) body.get("data");
    }

    private static int dataCode(Map body) {
        return ((Number) body.get("code")).intValue();
    }
}
