package com.youthmemory.modules.media;

import static org.assertj.core.api.Assertions.assertThat;

import com.youthmemory.modules.media.config.MediaProperties;
import org.junit.jupiter.api.Test;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.context.annotation.Configuration;

class MediaPropertiesValidationTest {

    private final ApplicationContextRunner runner = new ApplicationContextRunner()
            .withUserConfiguration(TestConfiguration.class)
            .withPropertyValues(
                    "app.media.temporary-retention=1h",
                    "app.media.cleanup-batch-size=100",
                    "app.media.cleanup-interval=15m",
                    "app.media.cleanup-initial-delay=15m");

    @Test
    void invalidCleanupConfigurationFailsBinding() {
        runner.withPropertyValues("app.media.temporary-retention=-1h")
                .run(context -> assertThat(context).hasFailed());
        runner.withPropertyValues("app.media.cleanup-batch-size=0")
                .run(context -> assertThat(context).hasFailed());
        runner.withPropertyValues("app.media.cleanup-interval=0s")
                .run(context -> assertThat(context).hasFailed());
        runner.withPropertyValues("app.media.cleanup-batch-size=1001")
                .run(context -> assertThat(context).hasFailed());
        runner.withPropertyValues("app.media.cleanup-initial-delay=-1s")
                .run(context -> assertThat(context).hasFailed());
        runner.withPropertyValues("app.media.region= ")
                .run(context -> assertThat(context).hasFailed());
    }

    @Test
    void publicEndpointDefaultsToStorageEndpointAndCanBeOverridden() {
        runner.withPropertyValues("app.media.endpoint=http://minio:9000")
                .run(context -> {
                    assertThat(context).hasNotFailed();
                    MediaProperties properties = context.getBean(MediaProperties.class);
                    assertThat(properties.getPublicEndpoint()).isEqualTo("http://minio:9000");
                    assertThat(properties.getRegion()).isEqualTo("us-east-1");
                });

        runner.withPropertyValues(
                "app.media.endpoint=http://minio:9000",
                "app.media.public-endpoint=http://127.0.0.1:19000")
                .run(context -> {
                    assertThat(context).hasNotFailed();
                    MediaProperties properties = context.getBean(MediaProperties.class);
                    assertThat(properties.getPublicEndpoint()).isEqualTo("http://127.0.0.1:19000");
                });

        runner.withPropertyValues("app.media.region=eu-west-1")
                .run(context -> assertThat(context.getBean(MediaProperties.class).getRegion())
                        .isEqualTo("eu-west-1"));
    }

    @Configuration(proxyBeanMethods = false)
    @EnableConfigurationProperties(MediaProperties.class)
    static class TestConfiguration {
    }
}
