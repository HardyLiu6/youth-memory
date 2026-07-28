package com.youthmemory.common.security;

import static org.assertj.core.api.Assertions.assertThat;

import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.LoggerContext;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import java.util.HashMap;
import java.util.Map;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.Test;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.test.context.jdbc.Sql;

@SpringBootTest(
        webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = "debug=true")
@Sql(scripts = "/db/testdata/admission-api.sql")
@SuppressWarnings({"rawtypes", "null"}) // RestTemplate Map.class and Logback assertion boundaries.
class HttpLoggingPrivacyIntegrationTest {

    private static final String HTTP_LOGGER_NAME = "org.springframework.web.HttpLogging";
    private static final LoggerContext LOGGER_CONTEXT = (LoggerContext) LoggerFactory.getILoggerFactory();
    private static final Map<String, Level> ORIGINAL_LOGGER_LEVELS = snapshotLoggerLevels();
    private static final Logger HTTP_LOGGER = (Logger) LoggerFactory.getLogger(HTTP_LOGGER_NAME);
    private static final Logger SPRING_APPLICATION_LOGGER =
            (Logger) LoggerFactory.getLogger(SpringApplication.class);

    @Autowired
    private TestRestTemplate restTemplate;

    private static Map<String, Level> snapshotLoggerLevels() {
        Map<String, Level> levels = new HashMap<>();
        LOGGER_CONTEXT.getLoggerList().forEach(logger -> levels.put(logger.getName(), logger.getLevel()));
        return levels;
    }

    @AfterAll
    static void restoreLoggerLevels() {
        LOGGER_CONTEXT.getLoggerList().forEach(logger ->
                logger.setLevel(ORIGINAL_LOGGER_LEVELS.get(logger.getName())));
    }

    @Test
    void debugModeDoesNotLogLoginRequestSecretsThroughSharedHttpLogger() {
        String email = "http-logging-secret@example.invalid";
        String password = "HttpLoggingSecretPassword-7391";
        ListAppender<ILoggingEvent> appender = new ListAppender<>();
        appender.start();
        HTTP_LOGGER.addAppender(appender);

        try {
            assertThat(SPRING_APPLICATION_LOGGER.isDebugEnabled()).isTrue();
            assertThat(HTTP_LOGGER.getEffectiveLevel()).isEqualTo(Level.INFO);
            assertThat(HTTP_LOGGER.isDebugEnabled()).isFalse();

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
            HTTP_LOGGER.detachAppender(appender);
            appender.stop();
        }
    }
}
