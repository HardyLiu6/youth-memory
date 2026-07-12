package com.youthmemory.modules.media;

import static org.assertj.core.api.Assertions.assertThat;

import com.youthmemory.modules.media.storage.MinioMediaStorageGateway;
import io.minio.MakeBucketArgs;
import io.minio.MinioClient;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.testcontainers.containers.GenericContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.utility.DockerImageName;

@Testcontainers(disabledWithoutDocker = true)
class MinioMediaStorageGatewayIntegrationTest {

    private static final String ACCESS_KEY = "integration-access";
    private static final String SECRET_KEY = "integration-secret-value";
    private static final String BUCKET = "private-media";

    @Container
    private static final GenericContainer<?> MINIO = new GenericContainer<>(
            DockerImageName.parse("minio/minio:RELEASE.2024-01-16T16-07-38Z"))
            .withEnv("MINIO_ROOT_USER", ACCESS_KEY)
            .withEnv("MINIO_ROOT_PASSWORD", SECRET_KEY)
            .withCommand("server", "/data")
            .withExposedPorts(9000);

    private static MinioMediaStorageGateway gateway;

    @BeforeAll
    static void createPrivateBucket() throws Exception {
        MinioClient client = MinioClient.builder()
                .endpoint(endpoint())
                .credentials(ACCESS_KEY, SECRET_KEY)
                .build();
        client.makeBucket(MakeBucketArgs.builder().bucket(BUCKET).build());
        gateway = new MinioMediaStorageGateway(client);
    }

    @Test
    void privateObjectRejectsAnonymousGetAndAllowsShortLivedPresignedGet() throws Exception {
        String objectKey = "integration/" + java.util.UUID.randomUUID() + ".txt";
        byte[] content = "private-content".getBytes(StandardCharsets.UTF_8);
        gateway.put(BUCKET, objectKey, content, "text/plain");
        HttpClient http = HttpClient.newHttpClient();

        HttpResponse<byte[]> anonymous = http.send(
                HttpRequest.newBuilder(URI.create(endpoint() + "/" + BUCKET + "/" + objectKey)).GET().build(),
                HttpResponse.BodyHandlers.ofByteArray());
        assertThat(anonymous.statusCode()).isIn(401, 403);

        URI signed = gateway.presignGet(BUCKET, objectKey, Duration.ofSeconds(1));
        assertThat(queryParameter(signed, "X-Amz-Expires")).isLessThanOrEqualTo(300L);
        HttpResponse<byte[]> authorized = http.send(
                HttpRequest.newBuilder(signed).GET().build(),
                HttpResponse.BodyHandlers.ofByteArray());
        assertThat(authorized.statusCode()).isEqualTo(200);
        assertThat(authorized.body()).isEqualTo(content);

        Thread.sleep(2_000L);
        HttpResponse<byte[]> expired = http.send(
                HttpRequest.newBuilder(signed).GET().build(),
                HttpResponse.BodyHandlers.ofByteArray());
        assertThat(expired.statusCode()).isIn(401, 403);
    }

    private static String endpoint() {
        return "http://" + MINIO.getHost() + ":" + MINIO.getMappedPort(9000);
    }

    private static long queryParameter(URI uri, String name) {
        return java.util.Arrays.stream(uri.getRawQuery().split("&"))
                .map(part -> part.split("=", 2))
                .filter(parts -> parts.length == 2 && parts[0].equalsIgnoreCase(name))
                .map(parts -> Long.parseLong(parts[1]))
                .findFirst()
                .orElseThrow();
    }
}
