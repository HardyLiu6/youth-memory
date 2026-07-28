package com.youthmemory.common.security;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.boot.env.YamlPropertySourceLoader;
import org.springframework.core.env.PropertySource;
import org.springframework.core.io.FileSystemResource;

@SuppressWarnings("null") // JDT cannot infer non-null contracts across Spring resource constructors.
class ApplicationLoggingPrivacyTest {

    private static final List<String> SENSITIVE_BODY_LOGGERS = List.of(
            "org.springframework.web.HttpLogging",
            "org.springframework.web.servlet.mvc.method.annotation.RequestResponseBodyMethodProcessor",
            "org.springframework.web.servlet.mvc.method.annotation.ExceptionHandlerExceptionResolver",
            "org.springframework.web.client",
            "org.springframework.http.converter",
            "org.springframework.web.reactive.function.client");

    @Test
    void productionConfigurationSuppressesFrameworkRequestAndResponseBodyDebugLogging() throws Exception {
        assertSensitiveBodyLoggersAreInfo("src/main/resources/application.yml");
    }

    @Test
    void testConfigurationSuppressesFrameworkRequestAndResponseBodyDebugLogging() throws Exception {
        assertSensitiveBodyLoggersAreInfo("src/test/resources/application.yml");
    }

    private void assertSensitiveBodyLoggersAreInfo(String configurationPath) throws Exception {
        List<PropertySource<?>> sources = new YamlPropertySourceLoader()
                .load("application", new FileSystemResource(configurationPath));

        for (String logger : SENSITIVE_BODY_LOGGERS) {
            assertThat(sources)
                    .as("%s should explicitly set %s to INFO", configurationPath, logger)
                    .extracting(source -> source.getProperty("logging.level." + logger))
                    .contains("INFO");
        }
    }
}
