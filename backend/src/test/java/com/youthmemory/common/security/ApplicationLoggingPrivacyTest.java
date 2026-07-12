package com.youthmemory.common.security;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.boot.env.YamlPropertySourceLoader;
import org.springframework.core.env.PropertySource;
import org.springframework.core.io.FileSystemResource;

class ApplicationLoggingPrivacyTest {

    @Test
    void productionConfigurationSuppressesFrameworkResponseBodyDebugLogging() throws Exception {
        List<PropertySource<?>> sources =
                new YamlPropertySourceLoader()
                        .load("application", new FileSystemResource("src/main/resources/application.yml"));

        assertThat(sources)
                .extracting(source -> source.getProperty(
                        "logging.level.org.springframework.web.servlet.mvc.method.annotation.RequestResponseBodyMethodProcessor"))
                .contains("INFO");
    }
}
