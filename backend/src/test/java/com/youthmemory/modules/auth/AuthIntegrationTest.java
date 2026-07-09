package com.youthmemory.modules.auth;

import static org.assertj.core.api.Assertions.assertThat;

import com.youthmemory.common.api.ApiResultCode;
import com.youthmemory.modules.auth.config.AdmissionProperties;
import com.youthmemory.modules.auth.dto.LoginRequest;
import com.youthmemory.modules.auth.dto.LoginResponse;
import com.youthmemory.modules.auth.service.AuthService;
import java.util.List;
import java.util.Map;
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
import org.springframework.test.context.jdbc.Sql;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = "debug=false")
@Sql(scripts = "/db/testdata/auth-users.sql")
class AuthIntegrationTest {

    @LocalServerPort
    private int port;

    @Autowired
    private TestRestTemplate restTemplate;

    @Autowired
    private AuthService authService;

    @Autowired
    private AdmissionProperties admissionProperties;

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
