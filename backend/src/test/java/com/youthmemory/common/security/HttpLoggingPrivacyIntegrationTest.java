package com.youthmemory.common.security;

import static org.assertj.core.api.Assertions.assertThat;

import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.test.context.jdbc.Sql;

@SpringBootTest(
        webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = {"debug=true", "logging.level.org.springframework=DEBUG"})
@Sql(scripts = "/db/testdata/admission-api.sql")
class HttpLoggingPrivacyIntegrationTest {

    private static final String HTTP_LOGGER_NAME = "org.springframework.web.HttpLogging";

    @Autowired
    private TestRestTemplate restTemplate;

    @Test
    void debugModeDoesNotLogLoginRequestSecretsThroughSharedHttpLogger() {
        String email = "http-logging-secret@example.invalid";
        String password = "HttpLoggingSecretPassword-7391";
        Logger httpLogger = (Logger) LoggerFactory.getLogger(HTTP_LOGGER_NAME);
        ListAppender<ILoggingEvent> appender = new ListAppender<>();
        appender.start();
        httpLogger.addAppender(appender);

        try {
            assertThat(httpLogger.getEffectiveLevel()).isEqualTo(Level.INFO);
            assertThat(httpLogger.isDebugEnabled()).isFalse();

            ResponseEntity<Map> response = restTemplate.postForEntity(
                    "/api/v1/auth/login",
                    Map.of("email", email, "password", password),
                    Map.class);

            assertThat(response.getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
            assertThat(appender.list)
                    .extracting(ILoggingEvent::getFormattedMessage)
                    .allSatisfy(message -> assertThat(message)
                            .doesNotContain(email)
                            .doesNotContain(password));
        } finally {
            httpLogger.detachAppender(appender);
            appender.stop();
        }
    }
}
