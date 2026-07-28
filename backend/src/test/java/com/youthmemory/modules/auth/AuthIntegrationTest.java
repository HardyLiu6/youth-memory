package com.youthmemory.modules.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.youthmemory.common.api.ApiResultCode;
import com.youthmemory.modules.auth.config.AdmissionProperties;
import com.youthmemory.modules.auth.dto.LoginRequest;
import com.youthmemory.modules.auth.dto.LoginResponse;
import com.youthmemory.modules.auth.dto.RegisterRequest;
import com.youthmemory.modules.auth.dto.SendVerifyCodeRequest;
import com.youthmemory.modules.auth.service.AuthService;
import com.youthmemory.modules.auth.service.EmailCodeSender;
import com.youthmemory.modules.auth.service.RegistrationService;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentMap;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.jdbc.Sql;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = "debug=false")
@Sql(scripts = "/db/testdata/admission-api.sql")
@SuppressWarnings({"rawtypes", "unchecked", "null"}) // RestTemplate Map.class JSON boundary.
class AuthIntegrationTest {

    @LocalServerPort
    private int port;

    @Autowired
    private TestRestTemplate restTemplate;

    @Autowired
    private AuthService authService;

    @Autowired
    private RegistrationService registrationService;

    @Autowired
    private AdmissionProperties admissionProperties;

    @Autowired
    private CapturingEmailCodeSender emailCodeSender;

    @Autowired
    private JdbcTemplate jdbcTemplate;

    @Test
    void authServiceIssuesJwtForActiveAccount() {
        LoginResponse response = authService.login(new LoginRequest("student@example.com", "password123456"));

        assertThat(response.accessToken()).isNotBlank();
        assertThat(response.expiresAt()).isNotNull();
    }

    @Test
    void loginIssuesJwtAndMeReturnsCurrentAccountWithoutEmail() {
        ResponseEntity<Map> loginResponse = restTemplate.postForEntity(
                url("/api/v1/auth/login"),
                Map.of("email", " STUDENT@EXAMPLE.COM ", "password", "password123456"),
                Map.class);

        assertThat(loginResponse.getStatusCode()).isEqualTo(HttpStatus.OK);
        Map loginBody = loginResponse.getBody();
        assertApiResponse(loginBody, ApiResultCode.SUCCESS.getCode(), ApiResultCode.SUCCESS.getMessage());
        Map loginData = data(loginBody);
        assertThat(loginData.get("accessToken")).isInstanceOf(String.class);
        assertThat((String) loginData.get("accessToken")).isNotBlank();
        assertThat(loginData.get("expiresAt")).isInstanceOf(String.class);

        HttpHeaders headers = new HttpHeaders();
        headers.setBearerAuth((String) loginData.get("accessToken"));
        ResponseEntity<Map> meResponse = restTemplate.exchange(
                url("/api/v1/auth/me"),
                HttpMethod.GET,
                new HttpEntity<>(headers),
                Map.class);

        assertThat(meResponse.getStatusCode()).isEqualTo(HttpStatus.OK);
        Map meBody = meResponse.getBody();
        assertApiResponse(meBody, ApiResultCode.SUCCESS.getCode(), ApiResultCode.SUCCESS.getMessage());
        Map meData = data(meBody);
        assertThat(meData).containsEntry("userId", "00000000-0000-0000-0000-000000000101");
        assertThat(meData).containsEntry("role", "USER");
        assertThat(meData).containsEntry("accountStatus", "ACTIVE");
        assertThat(meData).doesNotContainKeys("email", "emailNormalized", "passwordHash");
        assertThat(meData.get("capabilities")).isEqualTo(List.of("food-map", "classmates", "profile"));
    }

    @Test
    void sendVerifyCodeEndpointIsPublicAndNeutralForExistingEmail() {
        ResponseEntity<Map> response = restTemplate.postForEntity(
                url("/api/v1/auth/send-verify-code"),
                Map.of("email", " STUDENT@EXAMPLE.COM ", "purpose", "REGISTER"),
                Map.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertApiResponse(response.getBody(), ApiResultCode.SUCCESS.getCode(), ApiResultCode.SUCCESS.getMessage());
        assertThat(emailCodeSender.lastCodeFor("student@example.com")).isNull();
    }

    @Test
    void sendVerifyCodeRejectsMissingPurpose() {
        assertInvalidVerifyCodePurpose(
                Map.of("email", "missing-purpose@example.com"),
                "验证码用途不能为空");
    }

    @Test
    void sendVerifyCodeRejectsBlankPurpose() {
        assertInvalidVerifyCodePurpose(
                Map.of(
                        "email", "blank-purpose@example.com",
                        "purpose", "   "),
                "验证码用途不能为空");
    }

    @Test
    void sendVerifyCodeRejectsUnsupportedPurpose() {
        assertInvalidVerifyCodePurpose(
                Map.of(
                        "email", "unsupported-purpose@example.com",
                        "purpose", "LOGIN"),
                "验证码用途不支持");
    }

    @Test
    void registerEndpointIsPublicAndNewPendingUserCanLoginWithNoCapabilities() {
        String email = "fresh.registration@example.com";
        String password = "RegistrationPwd123";
        String inviteCode = "YM-2026-REGISTER";

        ResponseEntity<Map> sendResponse = restTemplate.postForEntity(
                url("/api/v1/auth/send-verify-code"),
                Map.of("email", email, "purpose", "REGISTER"),
                Map.class);
        assertThat(sendResponse.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertApiResponse(sendResponse.getBody(), ApiResultCode.SUCCESS.getCode(), ApiResultCode.SUCCESS.getMessage());
        String verificationCode = emailCodeSender.lastCodeFor(email);
        assertThat(verificationCode).matches("\\d{6}");

        ResponseEntity<Map> registerResponse = restTemplate.postForEntity(
                url("/api/v1/auth/register"),
                Map.of(
                        "realName", "新同学",
                        "nickname", "新新",
                        "email", " Fresh.Registration@Example.COM ",
                        "emailVerifyCode", verificationCode,
                        "password", password,
                        "inviteCode", inviteCode,
                        "graduationYear", 2026,
                        "className", "计科一班",
                        "major", "计算机科学与技术"),
                Map.class);

        assertThat(registerResponse.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertApiResponse(registerResponse.getBody(), ApiResultCode.SUCCESS.getCode(), ApiResultCode.SUCCESS.getMessage());
        assertThat(registerResponse.getBody().get("data")).isNull();
        assertThat(registerResponse.getBody().toString())
                .doesNotContain(password)
                .doesNotContain(inviteCode)
                .doesNotContain(verificationCode)
                .doesNotContain("passwordHash");

        ResponseEntity<Map> loginResponse = restTemplate.postForEntity(
                url("/api/v1/auth/login"),
                Map.of("email", email, "password", password),
                Map.class);
        assertThat(loginResponse.getStatusCode()).isEqualTo(HttpStatus.OK);
        Map loginData = data(loginResponse.getBody());

        HttpHeaders headers = new HttpHeaders();
        headers.setBearerAuth((String) loginData.get("accessToken"));
        ResponseEntity<Map> meResponse = restTemplate.exchange(
                url("/api/v1/auth/me"),
                HttpMethod.GET,
                new HttpEntity<>(headers),
                Map.class);

        assertThat(meResponse.getStatusCode()).isEqualTo(HttpStatus.OK);
        Map meData = data(meResponse.getBody());
        assertThat(meData).containsEntry("role", "USER");
        assertThat(meData).containsEntry("accountStatus", "PENDING");
        assertThat(meData.get("capabilities")).isEqualTo(List.of());
        assertThat(meData).doesNotContainKeys("email", "emailNormalized", "passwordHash");
    }

    @Test
    void userInsertFailureRollsBackInviteConsumptionInRegistrationTransaction() {
        String email = "rollback.registration@example.com";
        String inviteCode = "YM-2026-REGISTER";
        jdbcTemplate.execute("""
                ALTER TABLE users ADD CONSTRAINT ck_reject_transaction_test_registration
                CHECK (email_normalized <> 'rollback.registration@example.com')
                """);
        registrationService.sendVerifyCode(
                new SendVerifyCodeRequest(email, "REGISTER"), "198.51.100.27");
        String verificationCode = emailCodeSender.lastCodeFor(email);

        assertThatThrownBy(() -> registrationService.register(new RegisterRequest(
                        "事务回滚同学",
                        "回滚",
                        email,
                        verificationCode,
                        "RegistrationPwd123",
                        inviteCode,
                        2026,
                        "计科一班",
                        "计算机科学与技术")))
                .isInstanceOf(DataIntegrityViolationException.class);

        assertThat(jdbcTemplate.queryForObject(
                        "SELECT used_count FROM invite_codes WHERE id = ?",
                        Integer.class,
                        java.util.UUID.fromString("00000000-0000-0000-0000-000000000501")))
                .isZero();
        assertThat(jdbcTemplate.queryForObject(
                        "SELECT count(*) FROM users WHERE email_normalized = ?",
                        Integer.class,
                        email))
                .isZero();
    }

    @Test
    void reapplyEndpointRequiresAuthentication() {
        ResponseEntity<Map> response = restTemplate.postForEntity(
                url("/api/v1/auth/reapply"),
                Map.of("realName", "重新提交同学"),
                Map.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
        assertApiResponse(response.getBody(), ApiResultCode.UNAUTHORIZED.getCode(), ApiResultCode.UNAUTHORIZED.getMessage());
    }

    @Test
    void rejectedUserCanLoginSeeRejectionReasonAndReapplyToPending() {
        ResponseEntity<Map> loginResponse = restTemplate.postForEntity(
                url("/api/v1/auth/login"),
                Map.of("email", "rejected@example.com", "password", "password123456"),
                Map.class);

        assertThat(loginResponse.getStatusCode()).isEqualTo(HttpStatus.OK);
        Map loginData = data(loginResponse.getBody());
        HttpHeaders headers = new HttpHeaders();
        headers.setBearerAuth((String) loginData.get("accessToken"));

        ResponseEntity<Map> beforeMeResponse = restTemplate.exchange(
                url("/api/v1/auth/me"),
                HttpMethod.GET,
                new HttpEntity<>(headers),
                Map.class);

        assertThat(beforeMeResponse.getStatusCode()).isEqualTo(HttpStatus.OK);
        Map beforeMeData = data(beforeMeResponse.getBody());
        assertThat(beforeMeData).containsEntry("accountStatus", "REJECTED");
        assertThat(beforeMeData).containsEntry("rejectionReason", "请补充真实班级信息");
        assertThat(beforeMeData.get("capabilities")).isEqualTo(List.of());
        assertThat(beforeMeData).doesNotContainKeys("email", "emailNormalized", "passwordHash");

        ResponseEntity<Map> reapplyResponse = restTemplate.exchange(
                url("/api/v1/auth/reapply"),
                HttpMethod.POST,
                new HttpEntity<>(
                        Map.of(
                                "realName", " 重新提交同学 ",
                                "nickname", " 再试 ",
                                "graduationYear", 2026,
                                "className", " 软工二班 ",
                                "major", " 软件工程 "),
                        headers),
                Map.class);

        assertThat(reapplyResponse.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertApiResponse(reapplyResponse.getBody(), ApiResultCode.SUCCESS.getCode(), ApiResultCode.SUCCESS.getMessage());
        assertThat(reapplyResponse.getBody().get("data")).isNull();
        assertThat(reapplyResponse.getBody().toString())
                .doesNotContain("rejected@example.com")
                .doesNotContain("password123456")
                .doesNotContain("passwordHash");

        ResponseEntity<Map> afterMeResponse = restTemplate.exchange(
                url("/api/v1/auth/me"),
                HttpMethod.GET,
                new HttpEntity<>(headers),
                Map.class);

        assertThat(afterMeResponse.getStatusCode()).isEqualTo(HttpStatus.OK);
        Map afterMeData = data(afterMeResponse.getBody());
        assertThat(afterMeData).containsEntry("accountStatus", "PENDING");
        assertThat(afterMeData.get("rejectionReason")).isNull();
        assertThat(afterMeData.get("capabilities")).isEqualTo(List.of());

        Map<String, Object> stored = jdbcTemplate.queryForMap(
                """
                SELECT real_name, nickname, graduation_year, class_name, major, account_status,
                       reapply_count, rejection_reason, approved_at, approved_by, disabled_at, disabled_by
                FROM users
                WHERE id = ?
                """,
                java.util.UUID.fromString("00000000-0000-0000-0000-000000000105"));
        assertThat(stored)
                .containsEntry("REAL_NAME", "重新提交同学")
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
    void admissionFixtureEnforcesUndeletedEmailUniqueness() {
        assertThatThrownBy(() -> jdbcTemplate.update(
                """
                INSERT INTO users (
                    id, real_name, email_normalized, password_hash, role, account_status
                ) VALUES (
                    ?, ?, ?, ?, ?, ?
                )
                """,
                "00000000-0000-0000-0000-000000000199",
                "重复邮箱同学",
                "student@example.com",
                "$2a$10$9y8gNrjkh25TcuWz4Erh8Onv3fASoIsBxG3SZtc8xyN0Kgl/AUrl2",
                "USER",
                "PENDING"))
                .isInstanceOf(DataIntegrityViolationException.class);
    }

    @Test
    void loginWithWrongPasswordUsesUnifiedUnauthorizedResponse() {
        ResponseEntity<Map> response = restTemplate.postForEntity(
                url("/api/v1/auth/login"),
                Map.of("email", "student@example.com", "password", "wrong-password"),
                Map.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
        assertApiResponse(response.getBody(), ApiResultCode.INVALID_CREDENTIALS.getCode(), "邮箱或密码错误");
        assertThat(response.getBody()).doesNotContainKey("accessToken");
    }

    @Test
    void repeatedWrongPasswordLoginAttemptsAreRateLimitedBeforePasswordVerification() {
        int loginLimit = admissionProperties.getLoginMinuteLimit();
        for (int attempt = 0; attempt < loginLimit; attempt++) {
            ResponseEntity<Map> response = restTemplate.postForEntity(
                    url("/api/v1/auth/login"),
                    Map.of("email", "admin@example.com", "password", "wrong-password"),
                    Map.class);

            assertThat(response.getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
            assertApiResponse(response.getBody(), ApiResultCode.INVALID_CREDENTIALS.getCode(), "邮箱或密码错误");
        }

        ResponseEntity<Map> limitedResponse = restTemplate.postForEntity(
                url("/api/v1/auth/login"),
                Map.of("email", " ADMIN@EXAMPLE.COM ", "password", "wrong-password"),
                Map.class);

        assertThat(limitedResponse.getStatusCode()).isEqualTo(HttpStatus.TOO_MANY_REQUESTS);
        assertApiResponse(
                limitedResponse.getBody(),
                ApiResultCode.TOO_MANY_REQUESTS.getCode(),
                ApiResultCode.TOO_MANY_REQUESTS.getMessage());
    }

    @Test
    void pendingAccountCanLoginButHasNoCapabilities() {
        ResponseEntity<Map> response = restTemplate.postForEntity(
                url("/api/v1/auth/login"),
                Map.of("email", "pending@example.com", "password", "password123456"),
                Map.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        Map loginData = data(response.getBody());
        HttpHeaders headers = new HttpHeaders();
        headers.setBearerAuth((String) loginData.get("accessToken"));
        ResponseEntity<Map> meResponse = restTemplate.exchange(
                url("/api/v1/auth/me"),
                HttpMethod.GET,
                new HttpEntity<>(headers),
                Map.class);

        assertThat(meResponse.getStatusCode()).isEqualTo(HttpStatus.OK);
        Map meData = data(meResponse.getBody());
        assertThat(meData).containsEntry("accountStatus", "PENDING");
        assertThat(meData.get("capabilities")).isEqualTo(List.of());
    }

    @Test
    void disabledAccountCannotLogin() {
        ResponseEntity<Map> response = restTemplate.postForEntity(
                url("/api/v1/auth/login"),
                Map.of("email", "disabled@example.com", "password", "password123456"),
                Map.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
        assertApiResponse(response.getBody(), ApiResultCode.ACCOUNT_NOT_ACTIVE.getCode(), "账号不可用");
    }

    private String url(String path) {
        return "http://localhost:" + port + path;
    }

    private void assertInvalidVerifyCodePurpose(Map<String, String> request, String expectedMessage) {
        ResponseEntity<Map> response = restTemplate.postForEntity(
                url("/api/v1/auth/send-verify-code"),
                request,
                Map.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertApiResponse(
                response.getBody(),
                ApiResultCode.BAD_REQUEST.getCode(),
                expectedMessage);
        assertThat(response.getBody().get("data")).isNull();
        String responseText = response.getBody().toString();
        assertThat(responseText).doesNotContain(request.get("email"));
        String purpose = request.get("purpose");
        if (purpose != null && !purpose.isBlank()) {
            assertThat(responseText).doesNotContain(purpose);
        }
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

    @TestConfiguration
    static class EmailCodeTestConfiguration {

        @Bean
        @Primary
        CapturingEmailCodeSender capturingEmailCodeSender() {
            return new CapturingEmailCodeSender();
        }
    }

    static final class CapturingEmailCodeSender implements EmailCodeSender {

        private final ConcurrentMap<String, String> codesByEmail = new ConcurrentHashMap<>();

        @Override
        public void sendCode(String email, String code) {
            codesByEmail.put(email, code);
        }

        private String lastCodeFor(String email) {
            return codesByEmail.get(email);
        }
    }
}
