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
        properties = {"debug=false", "app.admission.login-minute-limit=100"})
@Sql(scripts = "/db/testdata/admin-api.sql")
class AdminUserGovernanceIntegrationTest {

    private static final UUID ADMIN_ID = UUID.fromString("00000000-0000-0000-0000-000000000102");
    private static final UUID ACTIVE_USER_ID = UUID.fromString("00000000-0000-0000-0000-000000000101");
    private static final UUID PENDING_USER_ID = UUID.fromString("00000000-0000-0000-0000-000000000103");
    private static final UUID DISABLED_USER_ID = UUID.fromString("00000000-0000-0000-0000-000000000104");
    private static final UUID SECOND_PENDING_USER_ID = UUID.fromString("00000000-0000-0000-0000-000000000105");
    private static final UUID REJECTED_USER_ID = UUID.fromString("00000000-0000-0000-0000-000000000106");
    private static final String HISTORICAL_REJECTION_SECRET =
            "联系 old.student@example.com 或 13800138000，邀请码 INVITE-SECRET，"
                    + "对象键 private/users/106/id-card.jpg，URL https://cdn.example.com/private/id-card.jpg";

    @LocalServerPort
    private int port;

    @Autowired
    private TestRestTemplate restTemplate;

    @Autowired
    private JdbcTemplate jdbcTemplate;

    @Test
    void activeNonAdminCannotAccessAdminUsers() {
        HttpHeaders headers = bearerHeaders("student@example.com");

        ResponseEntity<Map> response = restTemplate.exchange(
                url("/api/v1/admin/users"),
                HttpMethod.GET,
                new HttpEntity<>(headers),
                Map.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
        assertApiResponse(response.getBody(), ApiResultCode.FORBIDDEN.getCode(), ApiResultCode.FORBIDDEN.getMessage());
    }

    @Test
    void activeNonAdminReceivesForbiddenBeforeInvalidAdminRequestBinding() {
        HttpHeaders headers = bearerHeaders("student@example.com");

        ResponseEntity<Map> response = restTemplate.exchange(
                url("/api/v1/admin/users/not-a-uuid"),
                HttpMethod.PATCH,
                new HttpEntity<>(Map.of("action", "APPROVE"), headers),
                Map.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
        assertApiResponse(response.getBody(), ApiResultCode.FORBIDDEN.getCode(), ApiResultCode.FORBIDDEN.getMessage());
    }

    @Test
    void adminListsPendingUsersWithoutLeakingEmailOrPasswordHash() {
        HttpHeaders headers = bearerHeaders("admin@example.com");

        ResponseEntity<Map> response = restTemplate.exchange(
                url("/api/v1/admin/users?status=PENDING&page=1&pageSize=10"),
                HttpMethod.GET,
                new HttpEntity<>(headers),
                Map.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        Map body = response.getBody();
        assertApiResponse(body, ApiResultCode.SUCCESS.getCode(), ApiResultCode.SUCCESS.getMessage());
        Map page = data(body);
        assertThat(page).containsEntry("page", 1).containsEntry("pageSize", 10).containsEntry("total", 2);
        List<Map<String, Object>> items = (List<Map<String, Object>>) page.get("items");
        assertThat(items).extracting(item -> item.get("userId")).contains(PENDING_USER_ID.toString());
        assertThat(items).allSatisfy(item -> {
            assertThat(item).containsKeys("realName", "emailMasked", "accountStatus", "createdAt", "updatedAt");
            assertThat(item).doesNotContainKeys("email", "emailNormalized", "passwordHash");
            assertThat(String.valueOf(item.get("emailMasked"))).doesNotContain("@example.com");
            assertThat(item.toString()).doesNotContain("pending@example.com").doesNotContain("passwordHash");
        });
    }

    @Test
    void adminListAndDetailUseSafeRejectionSummaryInsteadOfHistoricalFreeText() {
        HttpHeaders headers = bearerHeaders("admin@example.com");

        ResponseEntity<String> listResponse = restTemplate.exchange(
                url("/api/v1/admin/users?status=REJECTED"),
                HttpMethod.GET,
                new HttpEntity<>(headers),
                String.class);
        ResponseEntity<String> detailResponse = restTemplate.exchange(
                url("/api/v1/admin/users/" + REJECTED_USER_ID),
                HttpMethod.GET,
                new HttpEntity<>(headers),
                String.class);

        assertThat(listResponse.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(detailResponse.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(listResponse.getBody())
                .contains("\"rejectionReason\":\"审核未通过\"")
                .doesNotContain(HISTORICAL_REJECTION_SECRET)
                .doesNotContain("old.student@example.com", "13800138000", "INVITE-SECRET", "private/users/106/id-card.jpg");
        assertThat(detailResponse.getBody())
                .contains("\"rejectionReason\":\"审核未通过\"")
                .doesNotContain(HISTORICAL_REJECTION_SECRET)
                .doesNotContain("old.student@example.com", "13800138000", "INVITE-SECRET", "private/users/106/id-card.jpg");
    }

    @Test
    void adminApprovesPendingUserRecordsAuditAndUnlocksCapabilities() {
        HttpHeaders adminHeaders = bearerHeaders("admin@example.com");

        ResponseEntity<Map> response = patchUser(
                PENDING_USER_ID,
                Map.of("action", "APPROVE", "reason", "身份信息匹配"),
                adminHeaders);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertApiResponse(response.getBody(), ApiResultCode.SUCCESS.getCode(), ApiResultCode.SUCCESS.getMessage());
        Map<String, Object> stored = userRow(PENDING_USER_ID);
        assertThat(stored)
                .containsEntry("ACCOUNT_STATUS", "ACTIVE")
                .containsEntry("APPROVED_BY", ADMIN_ID.toString());
        assertThat(stored.get("APPROVED_AT")).isNotNull();
        assertThat(stored.get("REJECTION_REASON")).isNull();
        assertThat(stored.get("DISABLED_AT")).isNull();
        assertAudit("APPROVE", PENDING_USER_ID, "身份信息匹配");

        HttpHeaders approvedUserHeaders = bearerHeaders("pending@example.com");
        ResponseEntity<Map> meResponse = restTemplate.exchange(
                url("/api/v1/auth/me"),
                HttpMethod.GET,
                new HttpEntity<>(approvedUserHeaders),
                Map.class);

        assertThat(meResponse.getStatusCode()).isEqualTo(HttpStatus.OK);
        Map meData = data(meResponse.getBody());
        assertThat(meData).containsEntry("accountStatus", "ACTIVE");
        assertThat(meData.get("capabilities")).isEqualTo(List.of("food-map", "classmates", "profile"));
    }

    @Test
    void adminRejectsPendingUserOnlyWithReasonAndAuditLogIsReadable() {
        HttpHeaders adminHeaders = bearerHeaders("admin@example.com");

        ResponseEntity<Map> missingReasonResponse = patchUser(
                SECOND_PENDING_USER_ID,
                Map.of("action", "REJECT"),
                adminHeaders);

        assertThat(missingReasonResponse.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertApiResponse(
                missingReasonResponse.getBody(),
                ApiResultCode.BAD_REQUEST.getCode(),
                "拒绝审核必须填写原因");

        ResponseEntity<Map> response = restTemplate.exchange(
                url("/api/v1/admin/users"),
                HttpMethod.PATCH,
                new HttpEntity<>(
                        Map.of(
                                "userId", SECOND_PENDING_USER_ID.toString(),
                                "action", "REJECT",
                                "reason", "请补充同班证明"),
                        adminHeaders),
                Map.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        Map<String, Object> stored = userRow(SECOND_PENDING_USER_ID);
        assertThat(stored)
                .containsEntry("ACCOUNT_STATUS", "REJECTED")
                .containsEntry("REJECTION_REASON", "请补充同班证明");
        assertAudit("REJECT", SECOND_PENDING_USER_ID, "请补充同班证明");

        ResponseEntity<Map> auditResponse = restTemplate.exchange(
                url("/api/v1/admin/audit-logs?targetType=USER&targetId=" + SECOND_PENDING_USER_ID),
                HttpMethod.GET,
                new HttpEntity<>(adminHeaders),
                Map.class);

        assertThat(auditResponse.getStatusCode()).isEqualTo(HttpStatus.OK);
        Map auditPage = data(auditResponse.getBody());
        List<Map<String, Object>> items = (List<Map<String, Object>>) auditPage.get("items");
        assertThat(items).hasSize(1);
        assertThat(items.getFirst())
                .containsEntry("actorId", ADMIN_ID.toString())
                .containsEntry("targetType", "USER")
                .containsEntry("targetId", SECOND_PENDING_USER_ID.toString())
                .containsEntry("action", "REJECT")
                .containsEntry("reasonSummary", "审核未通过");
        assertThat(items.getFirst().toString())
                .doesNotContain("请补充同班证明", "pending2@example.com", "password");
    }

    @Test
    void adminDisablesActiveUserInvalidatesExistingJwtAndCanEnableAgain() {
        HttpHeaders studentHeaders = bearerHeaders("student@example.com");
        HttpHeaders adminHeaders = bearerHeaders("admin@example.com");

        ResponseEntity<Map> disableResponse = patchUser(
                ACTIVE_USER_ID,
                Map.of("action", "DISABLE", "reason", "异常联系行为"),
                adminHeaders);

        assertThat(disableResponse.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(userRow(ACTIVE_USER_ID))
                .containsEntry("ACCOUNT_STATUS", "DISABLED")
                .containsEntry("DISABLED_BY", ADMIN_ID.toString());
        assertAudit("DISABLE", ACTIVE_USER_ID, "异常联系行为");

        ResponseEntity<Map> disabledMeResponse = restTemplate.exchange(
                url("/api/v1/auth/me"),
                HttpMethod.GET,
                new HttpEntity<>(studentHeaders),
                Map.class);

        assertThat(disabledMeResponse.getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
        assertApiResponse(
                disabledMeResponse.getBody(),
                ApiResultCode.ACCOUNT_NOT_ACTIVE.getCode(),
                ApiResultCode.ACCOUNT_NOT_ACTIVE.getMessage());

        ResponseEntity<Map> enableResponse = patchUser(
                ACTIVE_USER_ID,
                Map.of("action", "ENABLE", "reason", "核验恢复"),
                adminHeaders);

        assertThat(enableResponse.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(userRow(ACTIVE_USER_ID)).containsEntry("ACCOUNT_STATUS", "ACTIVE");
        assertAudit("ENABLE", ACTIVE_USER_ID, "核验恢复");

        ResponseEntity<Map> enabledMeResponse = restTemplate.exchange(
                url("/api/v1/auth/me"),
                HttpMethod.GET,
                new HttpEntity<>(studentHeaders),
                Map.class);

        assertThat(enabledMeResponse.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(data(enabledMeResponse.getBody())).containsEntry("accountStatus", "ACTIVE");
    }

    @Test
    void adminEnablesAnAccountThatWasAlreadyDisabledBeforeStartup() {
        HttpHeaders adminHeaders = bearerHeaders("admin@example.com");

        ResponseEntity<Map> response = patchUser(
                DISABLED_USER_ID,
                Map.of("action", "ENABLE", "reason", "复核后恢复"),
                adminHeaders);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(userRow(DISABLED_USER_ID)).containsEntry("ACCOUNT_STATUS", "ACTIVE");
        assertAudit("ENABLE", DISABLED_USER_ID, "复核后恢复");
    }

    @Test
    void disableReasonIsOptionalAndSuccessfulTransitionWritesExactlyOneAuditRecord() {
        HttpHeaders adminHeaders = bearerHeaders("admin@example.com");

        ResponseEntity<Map> response = patchUser(
                ACTIVE_USER_ID,
                Map.of("action", "DISABLE"),
                adminHeaders);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(userRow(ACTIVE_USER_ID)).containsEntry("ACCOUNT_STATUS", "DISABLED");
        Map<String, Object> audit = jdbcTemplate.queryForMap(
                """
                SELECT actor_ip, reason_summary
                FROM admin_audit_logs
                WHERE target_type = 'USER' AND target_id = ? AND action = 'DISABLE'
                """,
                ACTIVE_USER_ID.toString());
        assertThat(audit.get("ACTOR_IP")).isNotNull();
        assertThat(audit.get("ACTOR_IP")).isEqualTo("127.0.0.0/24");
        assertThat(audit.get("REASON_SUMMARY")).isNull();
        assertThat(auditCount(ACTIVE_USER_ID)).isEqualTo(1);
    }

    @Test
    void staleTransitionReturnsConflictWithoutAdditionalAuditRecord() {
        HttpHeaders adminHeaders = bearerHeaders("admin@example.com");

        ResponseEntity<Map> firstResponse = patchUser(
                PENDING_USER_ID,
                Map.of("action", "APPROVE"),
                adminHeaders);
        ResponseEntity<Map> staleResponse = patchUser(
                PENDING_USER_ID,
                Map.of("action", "APPROVE"),
                adminHeaders);

        assertThat(firstResponse.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(staleResponse.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertApiResponse(
                staleResponse.getBody(),
                ApiResultCode.CONFLICT.getCode(),
                "用户状态已变更，请刷新后重试");
        assertThat(auditCount(PENDING_USER_ID)).isEqualTo(1);
    }

    @Test
    void adminCannotDisableSelfAndNoAuditIsWritten() {
        HttpHeaders adminHeaders = bearerHeaders("admin@example.com");

        ResponseEntity<Map> response = patchUser(
                ADMIN_ID,
                Map.of("action", "DISABLE", "reason", "误操作"),
                adminHeaders);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(userRow(ADMIN_ID)).containsEntry("ACCOUNT_STATUS", "ACTIVE");
        assertThat(auditCount(ADMIN_ID)).isZero();
    }

    @Test
    void auditLogsSupportActionFilterAndPagination() {
        HttpHeaders adminHeaders = bearerHeaders("admin@example.com");
        assertThat(patchUser(PENDING_USER_ID, Map.of("action", "APPROVE"), adminHeaders).getStatusCode())
                .isEqualTo(HttpStatus.OK);
        assertThat(patchUser(
                        SECOND_PENDING_USER_ID,
                        Map.of("action", "REJECT", "reason", "请补充资料"),
                        adminHeaders)
                .getStatusCode()).isEqualTo(HttpStatus.OK);

        ResponseEntity<Map> response = restTemplate.exchange(
                url("/api/v1/admin/audit-logs?targetType=USER&action=reject&page=1&pageSize=1"),
                HttpMethod.GET,
                new HttpEntity<>(adminHeaders),
                Map.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        Map page = data(response.getBody());
        assertThat(page).containsEntry("page", 1).containsEntry("pageSize", 1).containsEntry("total", 1);
        List<Map<String, Object>> items = (List<Map<String, Object>>) page.get("items");
        assertThat(items).singleElement().satisfies(item ->
                assertThat(item)
                        .containsEntry("action", "REJECT")
                        .containsEntry("targetId", SECOND_PENDING_USER_ID.toString()));
    }

    @Test
    void auditLogsCanFilterOtherSupportedTargetTypes() {
        UUID inviteId = UUID.fromString("00000000-0000-0000-0000-000000000201");
        String historicalReason = "人工复核 INVITE2026 839201 203.0.113.42 "
                + "private/invites/2026/source.json https://private.example.com/invites/2026";
        jdbcTemplate.update(
                """
                INSERT INTO admin_audit_logs (
                    id, actor_id, actor_ip, target_type, target_id, action, reason_summary
                ) VALUES (?, ?, ?, 'INVITE_CODE', ?, 'INVITE_DISABLE', ?)
                """,
                UUID.fromString("00000000-0000-0000-0000-000000000202").toString(),
                ADMIN_ID.toString(),
                "127.0.0.1",
                inviteId.toString(),
                historicalReason);
        HttpHeaders adminHeaders = bearerHeaders("admin@example.com");

        ResponseEntity<Map> response = restTemplate.exchange(
                url("/api/v1/admin/audit-logs?targetType=invite_code&targetId=" + inviteId
                        + "&action=invite_disable"),
                HttpMethod.GET,
                new HttpEntity<>(adminHeaders),
                Map.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        Map page = data(response.getBody());
        assertThat(page).containsEntry("total", 1);
        List<Map<String, Object>> items = (List<Map<String, Object>>) page.get("items");
        assertThat(items).singleElement().satisfies(item ->
                assertThat(item)
                        .containsEntry("actorIp", "127.0.0.0/24")
                        .containsEntry("targetType", "INVITE_CODE")
                        .containsEntry("targetId", inviteId.toString())
                        .containsEntry("action", "INVITE_DISABLE")
                        .containsEntry("reasonSummary", "邀请码已停用")
                        .doesNotContainValue(historicalReason));
        assertThat(items.getFirst().toString()).doesNotContain(
                "人工复核",
                "INVITE2026",
                "839201",
                "203.0.113.42",
                "private/invites/2026/source.json",
                "https://private.example.com/invites/2026");
    }

    @Test
    void rejectionReasonAndAuditSummaryAreBoundedAndDoNotStoreSecrets() {
        HttpHeaders adminHeaders = bearerHeaders("admin@example.com");
        String reason = "请核对 pending2@example.com password=super-secret 微信号 lin_memory_2026 "
                + "QQ: 12345678 邀请码是 INVITE-SECRET 密码为 another-secret "
                + "URL: ftp://private.example.com/asset 链接为 //cdn.example.com/token "
                + "请查看 ftp://raw.example.com/private " + "资料".repeat(120);

        ResponseEntity<Map> response = patchUser(
                SECOND_PENDING_USER_ID,
                Map.of("action", "REJECT", "reason", reason),
                adminHeaders);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        Map<String, Object> stored = jdbcTemplate.queryForMap(
                """
                SELECT u.rejection_reason, a.reason_summary
                FROM users u
                JOIN admin_audit_logs a ON a.target_id = u.id
                WHERE u.id = ? AND a.action = 'REJECT'
                """,
                SECOND_PENDING_USER_ID.toString());
        assertThat((String) stored.get("REJECTION_REASON"))
                .hasSizeLessThanOrEqualTo(200)
                .doesNotContain(
                        "pending2@example.com",
                        "super-secret",
                        "lin_memory_2026",
                        "12345678",
                        "INVITE-SECRET",
                        "another-secret",
                        "ftp://private.example.com/asset",
                        "//cdn.example.com/token",
                        "ftp://raw.example.com/private");
        assertThat((String) stored.get("REASON_SUMMARY"))
                .hasSizeLessThanOrEqualTo(200)
                .doesNotContain(
                        "pending2@example.com",
                        "super-secret",
                        "lin_memory_2026",
                        "12345678",
                        "INVITE-SECRET",
                        "another-secret",
                        "ftp://private.example.com/asset",
                        "//cdn.example.com/token",
                        "ftp://raw.example.com/private");
    }

    @Test
    void rejectionReasonAndAuditSummaryRemoveBarePasswordHashes() {
        HttpHeaders adminHeaders = bearerHeaders("admin@example.com");
        String bcrypt = "$2a$12$" + "A".repeat(53);
        String argon2 = "$argon2id$v=19$m=65536,t=3,p=1$c2FsdA$" + "B".repeat(43);

        ResponseEntity<Map> response = patchUser(
                SECOND_PENDING_USER_ID,
                Map.of("action", "REJECT", "reason", "发现 " + bcrypt + " 与 " + argon2),
                adminHeaders);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        Map<String, Object> stored = jdbcTemplate.queryForMap(
                """
                SELECT u.rejection_reason, a.reason_summary
                FROM users u
                JOIN admin_audit_logs a ON a.target_id = u.id
                WHERE u.id = ? AND a.action = 'REJECT'
                """,
                SECOND_PENDING_USER_ID.toString());
        assertThat((String) stored.get("REJECTION_REASON")).doesNotContain(bcrypt, argon2);
        assertThat((String) stored.get("REASON_SUMMARY")).doesNotContain(bcrypt, argon2);
    }

    private ResponseEntity<Map> patchUser(UUID userId, Map<String, Object> payload, HttpHeaders headers) {
        return restTemplate.exchange(
                url("/api/v1/admin/users/" + userId),
                HttpMethod.PATCH,
                new HttpEntity<>(payload, headers),
                Map.class);
    }

    private HttpHeaders bearerHeaders(String email) {
        ResponseEntity<Map> loginResponse = restTemplate.postForEntity(
                url("/api/v1/auth/login"),
                Map.of("email", email, "password", "password123456"),
                Map.class);
        assertThat(loginResponse.getStatusCode()).isEqualTo(HttpStatus.OK);
        HttpHeaders headers = new HttpHeaders();
        headers.setBearerAuth((String) data(loginResponse.getBody()).get("accessToken"));
        return headers;
    }

    private Map<String, Object> userRow(UUID userId) {
        return jdbcTemplate.queryForMap(
                """
                SELECT account_status, rejection_reason, approved_at, approved_by, disabled_at, disabled_by
                FROM users
                WHERE id = ?
                """,
                userId.toString());
    }

    private void assertAudit(String action, UUID targetId, String reason) {
        Map<String, Object> audit = jdbcTemplate.queryForMap(
                """
                SELECT actor_id, target_type, target_id, action, reason_summary
                FROM admin_audit_logs
                WHERE target_type = 'USER' AND target_id = ? AND action = ?
                """,
                targetId.toString(),
                action);
        assertThat(audit)
                .containsEntry("ACTOR_ID", ADMIN_ID.toString())
                .containsEntry("TARGET_TYPE", "USER")
                .containsEntry("TARGET_ID", targetId.toString())
                .containsEntry("ACTION", action)
                .containsEntry("REASON_SUMMARY", reason);
    }

    private int auditCount(UUID targetId) {
        return jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM admin_audit_logs WHERE target_type = 'USER' AND target_id = ?",
                Integer.class,
                targetId.toString());
    }

    private String url(String path) {
        return "http://localhost:" + port + path;
    }

    private static Map data(Map body) {
        Object data = body.get("data");
        assertThat(data).isInstanceOf(Map.class);
        return (Map) data;
    }

    private static void assertApiResponse(Map body, int code, String message) {
        assertThat(body).isNotNull();
        assertThat(body).containsEntry("code", code);
        assertThat(body).containsEntry("message", message);
        assertThat(body).containsKey("timestamp");
    }
}
