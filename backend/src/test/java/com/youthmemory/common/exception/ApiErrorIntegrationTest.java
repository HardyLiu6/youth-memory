package com.youthmemory.common.exception;

import static org.assertj.core.api.Assertions.assertThat;

import com.youthmemory.common.api.ApiResultCode;
import com.youthmemory.modules.auth.service.JwtTokenService;
import com.youthmemory.modules.user.service.UserAccountSnapshot;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Bean;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@SuppressWarnings({"rawtypes", "unchecked", "null"}) // RestTemplate Map.class JSON boundary.
class ApiErrorIntegrationTest {

    @LocalServerPort
    private int port;

    @Autowired
    private TestRestTemplate restTemplate;

    @Autowired
    private JwtTokenService jwtTokenService;

    @Test
    void businessExceptionUsesUnifiedResponseBody() {
        ResponseEntity<Map> response = restTemplate.exchange(
                url("/api/v1/auth/test/business-error"), HttpMethod.GET, authorizedEntity(null), Map.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertApiResponse(response.getBody(), ApiResultCode.CONFLICT, "资料状态已变化");
    }

    @Test
    void validationExceptionUsesUnifiedResponseBody() {
        ResponseEntity<Map> response = restTemplate.exchange(
                url("/api/v1/auth/test/validation"),
                HttpMethod.POST,
                authorizedEntity(Map.of("name", "")),
                Map.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertApiResponse(response.getBody(), ApiResultCode.BAD_REQUEST, "姓名不能为空");
    }

    @Test
    void missingPublicEndpointUsesUnifiedNotFoundResponse() {
        ResponseEntity<Map> response = restTemplate.exchange(
                url("/api/v1/auth/test/missing"), HttpMethod.GET, authorizedEntity(null), Map.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
        assertApiResponse(response.getBody(), ApiResultCode.NOT_FOUND, ApiResultCode.NOT_FOUND.getMessage());
    }

    @Test
    void protectedEndpointWithoutTokenUsesUnifiedUnauthorizedResponse() {
        ResponseEntity<Map> response = restTemplate.getForEntity(
                url("/api/v1/protected-resource"), Map.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
        assertApiResponse(response.getBody(), ApiResultCode.UNAUTHORIZED, ApiResultCode.UNAUTHORIZED.getMessage());
    }

    private String url(String path) {
        return "http://localhost:" + port + path;
    }

    private HttpEntity<Object> authorizedEntity(Object body) {
        HttpHeaders headers = new HttpHeaders();
        headers.setBearerAuth(jwtTokenService.issueToken(new UserAccountSnapshot(
                UUID.fromString("11111111-1111-1111-1111-111111111111"),
                "",
                "USER",
                "ACTIVE",
                null)).accessToken());
        return new HttpEntity<>(body, headers);
    }

    private static void assertApiResponse(Map body, ApiResultCode resultCode, String message) {
        assertThat(body).isNotNull();
        assertThat(body).containsEntry("code", resultCode.getCode());
        assertThat(body).containsEntry("message", message);
        assertThat(body).containsKey("timestamp");
    }

    @TestConfiguration
    static class TestEndpointsConfiguration {

        @Bean
        TestEndpointController testEndpointController() {
            return new TestEndpointController();
        }
    }

    @RestController
    static class TestEndpointController {

        @GetMapping("/api/v1/auth/test/business-error")
        void businessError() {
            throw new BusinessException(ApiResultCode.CONFLICT, "资料状态已变化");
        }

        @PostMapping("/api/v1/auth/test/validation")
        void validationError(@Valid @RequestBody TestRequest request) {
        }
    }

    record TestRequest(@NotBlank(message = "姓名不能为空") String name) {
    }
}
