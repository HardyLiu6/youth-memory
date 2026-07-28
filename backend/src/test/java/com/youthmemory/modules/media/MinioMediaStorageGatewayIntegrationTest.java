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
@SuppressWarnings("resource") // The Testcontainers extension owns the static container lifecycle.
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
        MinioClient storageClient = MinioClient.builder()
                .endpoint(endpoint("localhost"))
                .credentials(ACCESS_KEY, SECRET_KEY)
                .build();
        storageClient.makeBucket(MakeBucketArgs.builder().bucket(BUCKET).build());
        MinioClient presignClient = MinioClient.builder()
                .endpoint(endpoint("127.0.0.1"))
                .credentials(ACCESS_KEY, SECRET_KEY)
                .build();
        gateway = new MinioMediaStorageGateway(storageClient, presignClient);
    }

    @Test
    void privateObjectRejectsAnonymousGetAndAllowsShortLivedPresignedGet() throws Exception {
        String objectKey = "integration/" + java.util.UUID.randomUUID() + ".txt";
        byte[] content = "private-content".getBytes(StandardCharsets.UTF_8);
        gateway.put(BUCKET, objectKey, content, "text/plain");
        HttpClient http = HttpClient.newHttpClient();

        HttpResponse<byte[]> anonymous = http.send(
                HttpRequest.newBuilder(URI.create(endpoint("127.0.0.1") + "/" + BUCKET + "/" + objectKey))
                        .GET().build(),
                HttpResponse.BodyHandlers.ofByteArray());
        assertThat(anonymous.statusCode()).isIn(401, 403);

        URI signed = gateway.presignGet(BUCKET, objectKey, Duration.ofSeconds(1));
        assertThat(signed.getHost()).isEqualTo("127.0.0.1");
        assertThat(queryParameter(signed, "X-Amz-Expires")).isLessThanOrEqualTo(300L);
        HttpResponse<byte[]> authorized = http.send(
                HttpRequest.newBuilder(signed).GET().build(),
                HttpResponse.BodyHandlers.ofByteArray());
        assertThat(authorized.statusCode()).isEqualTo(200);
        assertThat(authorized.body()).isEqualTo(content);

        HttpResponse<byte[]> expired = awaitExpired(http, signed, Duration.ofSeconds(5));
        assertThat(expired.statusCode()).isIn(401, 403);
    }

    @Test
    void deleteIsIdempotentAndMakesSignedAndAnonymousReadsUnavailable() throws Exception {
        String objectKey = "integration/" + java.util.UUID.randomUUID() + ".txt";
        gateway.put(BUCKET, objectKey, "delete-me".getBytes(StandardCharsets.UTF_8), "text/plain");
        URI signed = gateway.presignGet(BUCKET, objectKey, Duration.ofMinutes(1));

        gateway.delete(BUCKET, objectKey);
        gateway.delete(BUCKET, objectKey);

        HttpClient http = HttpClient.newHttpClient();
        HttpResponse<byte[]> signedRead = http.send(
                HttpRequest.newBuilder(signed).GET().build(), HttpResponse.BodyHandlers.ofByteArray());
        HttpResponse<byte[]> anonymousRead = http.send(
                HttpRequest.newBuilder(URI.create(endpoint("127.0.0.1") + "/" + BUCKET + "/" + objectKey))
                        .GET().build(),
                HttpResponse.BodyHandlers.ofByteArray());
        assertThat(signedRead.statusCode()).isIn(403, 404);
        assertThat(anonymousRead.statusCode()).isIn(401, 403, 404);
    }

    private static String endpoint(String host) {
        return "http://" + host + ":" + MINIO.getMappedPort(9000);
    }

    private static long queryParameter(URI uri, String name) {
        return java.util.Arrays.stream(uri.getRawQuery().split("&"))
                .map(part -> part.split("=", 2))
                .filter(parts -> parts.length == 2 && parts[0].equalsIgnoreCase(name))
                .map(parts -> Long.parseLong(parts[1]))
                .findFirst()
                .orElseThrow();
    }

    private static HttpResponse<byte[]> awaitExpired(HttpClient http, URI signed, Duration timeout)
            throws Exception {
        long deadline = System.nanoTime() + timeout.toNanos();
        HttpResponse<byte[]> response;
        do {
            response = http.send(HttpRequest.newBuilder(signed).GET().build(),
                    HttpResponse.BodyHandlers.ofByteArray());
            if (response.statusCode() == 401 || response.statusCode() == 403) return response;
            Thread.sleep(100L);
        } while (System.nanoTime() < deadline);
        return response;
    }
}
