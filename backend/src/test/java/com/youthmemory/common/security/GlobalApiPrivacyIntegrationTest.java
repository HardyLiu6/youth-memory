package com.youthmemory.common.security;

import static org.assertj.core.api.Assertions.assertThat;

import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.classic.spi.ThrowableProxyUtil;
import ch.qos.logback.core.read.ListAppender;
import com.youthmemory.common.api.ApiResultCode;
import com.youthmemory.common.exception.BusinessException;
import com.youthmemory.common.exception.GlobalExceptionHandler;
import com.youthmemory.modules.auth.service.JwtTokenService;
import com.youthmemory.modules.user.service.UserAccountSnapshot;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Pattern;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.slf4j.LoggerFactory;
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
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * 全局 API 错误与日志隐私门禁，使用可识别 canary 验证敏感输入不会进入响应或根日志。
 *
 * @author LJD
 */
@SpringBootTest(
        webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = "debug=true")
@SuppressWarnings({"rawtypes", "unchecked", "null"}) // RestTemplate Map.class JSON boundary.
class GlobalApiPrivacyIntegrationTest {

    private static final UUID USER_ID = UUID.fromString("11111111-1111-1111-1111-111111111111");
    private static final List<String> SENSITIVE_CANARIES = List.of(
            "privacy-email-canary@example.invalid",
            "PrivacyPasswordCanary-7391",
            "INVITE-CANARY-8F39A2",
            "739281",
            "wechat-contact-canary-6639",
            "avatars/private-object-key-canary.jpg",
            "https://storage.example.invalid/private?X-Signed-Canary=8f39a2");

    @LocalServerPort
    private int port;

    @Autowired
    private TestRestTemplate restTemplate;

    @Autowired
    private JwtTokenService jwtTokenService;

    /**
     * 覆盖 400/401/403/404/405/409/429/500 公共错误类别，并验证统一 envelope 与日志 canary 不泄漏。
     * 认证域的 40101 与账号状态域的 40301 由认证、治理集成测试分别验证，本测试不把它们误算为公共错误码。
     *
     * @author LJD
     */
    @Test
    void allP0ErrorEnvelopesAndRootLogsRemainSecretFree() {
        Logger rootLogger = (Logger) LoggerFactory.getLogger(Logger.ROOT_LOGGER_NAME);
        ListAppender<ILoggingEvent> appender = new ListAppender<>();
        appender.start();
        rootLogger.addAppender(appender);

        try {
            PrivacyPayload payload = new PrivacyPayload(SENSITIVE_CANARIES.getFirst(), SENSITIVE_CANARIES);
            assertSafeError(exchange("/api/v1/privacy-test/400", HttpMethod.POST, payload, validHeaders()),
                    HttpStatus.BAD_REQUEST, ApiResultCode.BAD_REQUEST);

            HttpHeaders invalidTokenHeaders = privacyHeaders();
            invalidTokenHeaders.setBearerAuth(SENSITIVE_CANARIES.get(1));
            ResponseEntity<Map> unauthorized = exchange(
                    "/api/v1/privacy-test/409", HttpMethod.POST, payload, invalidTokenHeaders);
            assertSafeError(unauthorized, HttpStatus.UNAUTHORIZED, ApiResultCode.UNAUTHORIZED);
            assertThat(unauthorized.getHeaders()).doesNotContainKey(HttpHeaders.WWW_AUTHENTICATE);

            assertSafeError(exchange("/api/v1/admin/privacy-test", HttpMethod.POST, payload, validHeaders()),
                    HttpStatus.FORBIDDEN, ApiResultCode.FORBIDDEN);
            assertSafeError(exchange("/api/v1/privacy-test/missing", HttpMethod.POST, payload, validHeaders()),
                    HttpStatus.NOT_FOUND, ApiResultCode.NOT_FOUND);
            assertSafeError(exchange("/api/v1/privacy-test/409", HttpMethod.PUT, payload, validHeaders()),
                    HttpStatus.METHOD_NOT_ALLOWED, ApiResultCode.METHOD_NOT_ALLOWED);
            assertSafeError(exchange("/api/v1/privacy-test/409", HttpMethod.POST, payload, validHeaders()),
                    HttpStatus.CONFLICT, ApiResultCode.CONFLICT);
            assertSafeError(exchange("/api/v1/privacy-test/429", HttpMethod.POST, payload, validHeaders()),
                    HttpStatus.TOO_MANY_REQUESTS, ApiResultCode.TOO_MANY_REQUESTS);
            assertSafeError(exchange("/api/v1/privacy-test/500", HttpMethod.POST, payload, validHeaders()),
                    HttpStatus.INTERNAL_SERVER_ERROR, ApiResultCode.INTERNAL_ERROR);

            String renderedLogs = appender.list.stream()
                    .map(GlobalApiPrivacyIntegrationTest::renderLogEvent)
                    .reduce("", (left, right) -> left + "\n" + right);
            assertThat(renderedLogs).doesNotContain(SENSITIVE_CANARIES.toArray(String[]::new));

            List<ILoggingEvent> safeUnexpectedEvents = appender.list.stream()
                    .filter(event -> event.getLoggerName().equals(GlobalExceptionHandler.class.getName()))
                    .filter(event -> event.getLevel().equals(Level.ERROR))
                    .toList();
            assertThat(safeUnexpectedEvents).singleElement().satisfies(event -> {
                assertThat(event.getFormattedMessage())
                        .isEqualTo("YM_API_UNEXPECTED_ERROR");
                assertThat(event.getArgumentArray()).isNullOrEmpty();
                assertThat(event.getThrowableProxy()).isNull();
                assertThat(event.getMDCPropertyMap()).isEmpty();
                assertThat(event.getFormattedMessage())
                        .doesNotContain("IllegalStateException", "/api/v1/privacy-test/500", "POST");
            });
        } finally {
            rootLogger.detachAppender(appender);
            appender.stop();
        }
    }

    private ResponseEntity<Map> exchange(
            String path, HttpMethod method, Object body, HttpHeaders headers) {
        return restTemplate.exchange(
                "http://localhost:" + port + path,
                method,
                new HttpEntity<>(body, headers),
                Map.class);
    }

    private HttpHeaders validHeaders() {
        HttpHeaders headers = privacyHeaders();
        headers.setBearerAuth(jwtTokenService.issueToken(new UserAccountSnapshot(
                USER_ID, "", "USER", "ACTIVE", null)).accessToken());
        return headers;
    }

    private static HttpHeaders privacyHeaders() {
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        headers.set("X-Privacy-Canary", String.join("|", SENSITIVE_CANARIES));
        return headers;
    }

    private static void assertSafeError(
            ResponseEntity<Map> response, HttpStatus status, ApiResultCode resultCode) {
        assertThat(response.getStatusCode()).isEqualTo(status);
        assertThat(response.getBody()).as("response=%s", response).isNotNull();
        assertThat(response.getBody().keySet())
                .containsExactlyInAnyOrder("code", "message", "data", "timestamp");
        assertThat(response.getBody()).containsEntry("code", resultCode.getCode());
        assertThat(response.getBody().get("code")).isInstanceOf(Number.class);
        assertThat(response.getBody().get("message")).isInstanceOf(String.class);
        assertThat(response.getBody().get("data")).isNull();
        assertThat(response.getHeaders().getContentType())
                .as("error response content type")
                .isNotNull()
                .satisfies(contentType -> assertThat(
                        contentType.isCompatibleWith(MediaType.APPLICATION_JSON)).isTrue());
        String responseText = response.getBody().toString();
        assertThat(responseText).doesNotContain(SENSITIVE_CANARIES.toArray(String[]::new));
        assertThat(response.getHeaders().toString()).doesNotContain(SENSITIVE_CANARIES.toArray(String[]::new));
        assertThat(response.toString()).doesNotContain(SENSITIVE_CANARIES.toArray(String[]::new));
    }

    private static String renderLogEvent(ILoggingEvent event) {
        String throwable = event.getThrowableProxy() == null
                ? "" : ThrowableProxyUtil.asString(event.getThrowableProxy());
        return event.getFormattedMessage() + " " + throwable + " " + event.getMDCPropertyMap();
    }

    @TestConfiguration
    static class PrivacyTestConfiguration {

        @Bean
        PrivacyTestController privacyTestController() {
            return new PrivacyTestController();
        }
    }

    @RestController
    @RequestMapping("/api/v1/privacy-test")
    static class PrivacyTestController {

        @PostMapping("/400")
        void badRequest(@Valid @RequestBody PrivacyPayload payload) {
        }

        @PostMapping("/409")
        void conflict(@RequestBody PrivacyPayload payload) {
            throw new BusinessException(ApiResultCode.CONFLICT);
        }

        @PostMapping("/429")
        void rateLimited(@RequestBody PrivacyPayload payload) {
            throw new BusinessException(ApiResultCode.TOO_MANY_REQUESTS);
        }

        @PostMapping("/500")
        void unexpected(@RequestBody PrivacyPayload payload) {
            throw new IllegalStateException(String.join("|", payload.secrets()));
        }
    }

    record PrivacyPayload(
            @Pattern(regexp = "^safe-marker$", message = "隐私测试标记不合法") String marker,
            List<String> secrets) {
    }
}
