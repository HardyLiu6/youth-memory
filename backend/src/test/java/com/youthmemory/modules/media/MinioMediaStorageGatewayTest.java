package com.youthmemory.modules.media;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertTimeoutPreemptively;

import com.youthmemory.modules.media.config.MediaProperties;
import com.youthmemory.modules.media.config.MediaStorageConfig;
import com.youthmemory.modules.media.storage.MinioMediaStorageGateway;
import java.net.URI;
import java.time.Duration;
import org.junit.jupiter.api.Test;

class MinioMediaStorageGatewayTest {

    @Test
    void presignUsesConfiguredRegionWithoutContactingEitherUnreachableEndpoint() {
        MediaProperties properties = new MediaProperties();
        properties.setEndpoint("http://127.0.0.1:2");
        properties.setPublicEndpoint("http://127.0.0.1:1");
        properties.setAccessKey("unit-access-key");
        properties.setSecretKey("unit-secret-key-value");
        MediaStorageConfig config = new MediaStorageConfig();
        MinioMediaStorageGateway gateway = new MinioMediaStorageGateway(
                config.minioStorageClient(properties), config.minioPresignClient(properties));

        URI signed = assertTimeoutPreemptively(Duration.ofSeconds(2),
                () -> gateway.presignGet("private-media", "unit/object.txt", Duration.ofMinutes(1)));

        assertThat(signed.getHost()).isEqualTo("127.0.0.1");
        assertThat(signed.getPort()).isEqualTo(1);
        assertThat(signed.getRawQuery()).contains("X-Amz-Credential=").contains("%2Fus-east-1%2F");
    }
}
