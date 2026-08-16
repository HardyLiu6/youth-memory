package com.youthmemory.modules.user;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doReturn;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.reset;
import static org.mockito.Mockito.when;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.youthmemory.common.exception.BusinessException;
import com.youthmemory.modules.media.repository.MediaAssetRepository;
import com.youthmemory.modules.media.service.MediaService;
import com.youthmemory.modules.media.storage.MediaStorageGateway;
import com.youthmemory.modules.user.card.UserCardStyleRepository;
import com.youthmemory.support.PostgresTestContainerSupport;
import java.awt.Color;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.net.URI;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.util.LinkedMultiValueMap;

@SpringBootTest(
        webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = {
            "debug=false",
            "app.admin.bootstrap.enabled=false",
            "app.admission.login-minute-limit=100"
        })
@SuppressWarnings({"rawtypes", "null"}) // RestTemplate Map.class JSON boundary.
class UserCardBackgroundLifecyclePostgresIntegrationTest extends PostgresTestContainerSupport {

    private static final UUID OWNER_ID = UUID.fromString("74000000-0000-0000-0000-000000000001");
    private static final UUID VIEWER_ID = UUID.fromString("74000000-0000-0000-0000-000000000002");
    private static final UUID OTHER_OWNER_ID = UUID.fromString("74000000-0000-0000-0000-000000000003");
    private static final String PASSWORD_HASH =
            "$2a$10$9y8gNrjkh25TcuWz4Erh8Onv3fASoIsBxG3SZtc8xyN0Kgl/AUrl2";
    private static final ObjectMapper JSON = new ObjectMapper();

    @Autowired private TestRestTemplate restTemplate;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private MediaService mediaService;
    @MockitoSpyBean private MediaAssetRepository mediaAssets;
    @MockitoSpyBean private UserCardStyleRepository cardStyles;
    @MockitoBean private MediaStorageGateway storage;

    @DynamicPropertySource
    static void postgresProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", POSTGRES::getJdbcUrl);
        registry.add("spring.datasource.username", POSTGRES::getUsername);
        registry.add("spring.datasource.password", POSTGRES::getPassword);
        registry.add("spring.flyway.enabled", () -> true);
    }

    @BeforeEach
    void seedUsers() {
        reset(mediaAssets, cardStyles, storage);
        jdbc.execute("TRUNCATE TABLE users CASCADE");
        jdbc.update("""
                INSERT INTO users (
                    id, real_name, nickname, email_normalized, password_hash, role, account_status,
                    directory_visible, show_real_name, show_avatar
                ) VALUES
                    (?, '名片用户', '名片用户', 'card-owner@example.com', ?,
                        'USER', 'ACTIVE', true, false, false),
                    (?, '查看用户', '查看用户', 'card-viewer@example.com', ?,
                        'USER', 'ACTIVE', true, false, false),
                    (?, '其他用户', '其他用户', 'card-other@example.com', ?,
                        'USER', 'ACTIVE', true, false, false)
                """, OWNER_ID, PASSWORD_HASH, VIEWER_ID, PASSWORD_HASH, OTHER_OWNER_ID, PASSWORD_HASH);
        when(storage.presignGet(any(), any(), any()))
                .thenReturn(URI.create("https://storage.invalid/signed-card-background"));
    }

    @Test
    void multipartUploadCommitsCurrentActiveBindingAndReturnsNoStorageLocator() throws Exception {
        HttpHeaders owner = bearerHeaders("card-owner@example.com");

        ResponseEntity<String> uploaded = upload(owner, "background.png", Color.RED);

        assertThat(uploaded.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertSafeHttpBody(uploaded.getBody());
        UUID assetId = responseAssetId(uploaded.getBody());
        assertThat(currentBinding()).isEqualTo(assetId);
        assertThat(status(assetId)).isEqualTo("ACTIVE");
        assertThat(jdbc.queryForMap(
                "SELECT bucket_name, object_key, purpose FROM media_assets WHERE id = ?", assetId))
                .containsEntry("bucket_name", "youth-memory-card-background")
                .containsEntry("purpose", "PROFILE_CARD_BACKGROUND");

        assertAccess(owner, assetId, HttpStatus.OK);
        assertAccess(bearerHeaders("card-viewer@example.com"), assetId, HttpStatus.OK);
    }

    @Test
    void replacementActivatesNewBindingSchedulesOldAndRevokesOldAccess() throws Exception {
        HttpHeaders owner = bearerHeaders("card-owner@example.com");
        HttpHeaders viewer = bearerHeaders("card-viewer@example.com");
        UUID oldAssetId = responseAssetId(upload(owner, "old.png", Color.RED).getBody());

        UUID newAssetId = responseAssetId(upload(owner, "new.png", Color.BLUE).getBody());

        assertThat(currentBinding()).isEqualTo(newAssetId);
        assertThat(statuses(oldAssetId, newAssetId))
                .containsEntry(oldAssetId, "PENDING_DELETE")
                .containsEntry(newAssetId, "ACTIVE");
        assertAccess(viewer, oldAssetId, HttpStatus.NOT_FOUND);
        assertAccess(viewer, newAssetId, HttpStatus.OK);

        jdbc.update("UPDATE media_assets SET status = 'ACTIVE' WHERE id = ?", oldAssetId);
        assertAccess(viewer, oldAssetId, HttpStatus.NOT_FOUND);
    }

    @Test
    void failedBindingLeavesOldActiveAndNewTemporaryForCleanup() throws Exception {
        HttpHeaders owner = bearerHeaders("card-owner@example.com");
        UUID oldAssetId = responseAssetId(upload(owner, "old.png", Color.RED).getBody());
        doReturn(false).when(cardStyles).bindCustom(
                eq(OWNER_ID), any(UUID.class), any(Integer.class), eq(OWNER_ID), any(OffsetDateTime.class));

        ResponseEntity<String> failed = upload(owner, "new.png", Color.BLUE);

        assertThat(failed.getStatusCode().is5xxServerError()).isTrue();
        assertSafeHttpBody(failed.getBody());
        assertThat(currentBinding()).isEqualTo(oldAssetId);
        UUID newAssetId = onlyOtherAssetId(oldAssetId);
        assertThat(statuses(oldAssetId, newAssetId))
                .containsEntry(oldAssetId, "ACTIVE")
                .containsEntry(newAssetId, "TEMPORARY");
    }

    @Test
    void concurrentReplacementsNeverScheduleTheFinalWinner() throws Exception {
        HttpHeaders owner = bearerHeaders("card-owner@example.com");
        UUID originalAssetId = responseAssetId(upload(owner, "original.png", Color.RED).getBody());
        CountDownLatch ready = new CountDownLatch(2);
        CountDownLatch start = new CountDownLatch(1);
        ExecutorService executor = Executors.newFixedThreadPool(2);
        List<ResponseEntity<String>> responses = new ArrayList<>();
        try {
            Future<ResponseEntity<String>> blue = executor.submit(
                    () -> concurrentUpload(owner, "blue.png", Color.BLUE, ready, start));
            Future<ResponseEntity<String>> green = executor.submit(
                    () -> concurrentUpload(owner, "green.png", Color.GREEN, ready, start));
            assertThat(ready.await(10, TimeUnit.SECONDS)).isTrue();
            start.countDown();
            responses.add(blue.get(20, TimeUnit.SECONDS));
            responses.add(green.get(20, TimeUnit.SECONDS));
        } finally {
            start.countDown();
            executor.shutdownNow();
        }

        assertThat(responses).allSatisfy(response -> assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK));
        UUID winner = currentBinding();
        assertThat(status(winner)).isEqualTo("ACTIVE");
        assertThat(jdbc.queryForObject("""
                SELECT count(*) FROM media_assets
                WHERE owner_id = ? AND id <> ? AND status <> 'PENDING_DELETE'
                """, Integer.class, OWNER_ID, winner)).isZero();
        assertThat(status(originalAssetId)).isEqualTo("PENDING_DELETE");
    }

    @Test
    void publicAccessRequiresCurrentBindingActiveDirectoryAndActiveAccounts() throws Exception {
        HttpHeaders owner = bearerHeaders("card-owner@example.com");
        HttpHeaders viewer = bearerHeaders("card-viewer@example.com");
        UUID assetId = responseAssetId(upload(owner, "background.png", Color.RED).getBody());

        jdbc.update("UPDATE users SET directory_visible = false WHERE id = ?", OWNER_ID);
        assertAccess(viewer, assetId, HttpStatus.NOT_FOUND);
        jdbc.update("""
                UPDATE users
                SET directory_visible = true, account_status = 'DISABLED', disabled_previous_status = 'ACTIVE'
                WHERE id = ?
                """, OWNER_ID);
        assertAccess(viewer, assetId, HttpStatus.NOT_FOUND);
        jdbc.update("""
                UPDATE users SET account_status = 'ACTIVE', disabled_previous_status = NULL WHERE id = ?
                """, OWNER_ID);
        jdbc.update("""
                UPDATE users SET account_status = 'DISABLED', disabled_previous_status = 'ACTIVE' WHERE id = ?
                """, VIEWER_ID);
        assertAccess(viewer, assetId, HttpStatus.FORBIDDEN);
        jdbc.update("""
                UPDATE users
                SET account_status = 'DELETED', deletion_requested_at = current_timestamp,
                    deleted_at = current_timestamp
                WHERE id = ?
                """, OWNER_ID);
        jdbc.update("""
                UPDATE users SET account_status = 'ACTIVE', disabled_previous_status = NULL WHERE id = ?
                """, VIEWER_ID);
        assertAccess(viewer, assetId, HttpStatus.NOT_FOUND);
    }

    @Test
    void softDeletedCardBindingImmediatelyRevokesPublicAccess() throws Exception {
        HttpHeaders owner = bearerHeaders("card-owner@example.com");
        HttpHeaders viewer = bearerHeaders("card-viewer@example.com");
        UUID assetId = responseAssetId(upload(owner, "background.png", Color.RED).getBody());

        jdbc.update("UPDATE user_card_styles SET deleted_at = current_timestamp WHERE user_id = ?", OWNER_ID);

        assertThat(status(assetId)).isEqualTo("ACTIVE");
        assertAccess(viewer, assetId, HttpStatus.NOT_FOUND);
        assertAccess(owner, assetId, HttpStatus.OK);
    }

    @Test
    void accessSigningHoldsRevocationLocksUntilTheUrlDecisionCompletes() throws Exception {
        HttpHeaders owner = bearerHeaders("card-owner@example.com");
        HttpHeaders viewer = bearerHeaders("card-viewer@example.com");
        UUID oldAssetId = responseAssetId(upload(owner, "old.png", Color.RED).getBody());
        CountDownLatch shareLocked = new CountDownLatch(1);
        CountDownLatch releaseShare = new CountDownLatch(1);
        doAnswer(invocation -> {
            Object result = invocation.callRealMethod();
            if (oldAssetId.equals(invocation.getArgument(0))) {
                shareLocked.countDown();
                if (!releaseShare.await(10, TimeUnit.SECONDS)) {
                    throw new AssertionError("timed out waiting to release media share lock");
                }
            }
            return result;
        }).when(mediaAssets).findActiveByIdForShare(oldAssetId);

        ExecutorService executor = Executors.newFixedThreadPool(2);
        try {
            Future<ResponseEntity<String>> access = executor.submit(() -> restTemplate.exchange(
                    "/api/v1/media/" + oldAssetId + "/access-url", HttpMethod.GET,
                    new HttpEntity<>(viewer), String.class));
            assertThat(shareLocked.await(10, TimeUnit.SECONDS)).isTrue();
            Future<ResponseEntity<String>> replacement = executor.submit(
                    () -> upload(owner, "new.png", Color.BLUE));

            assertThat(org.assertj.core.api.Assertions.catchThrowable(
                    () -> replacement.get(300, TimeUnit.MILLISECONDS)))
                    .isInstanceOf(TimeoutException.class);
            releaseShare.countDown();
            assertThat(access.get(10, TimeUnit.SECONDS).getStatusCode()).isEqualTo(HttpStatus.OK);
            assertThat(replacement.get(10, TimeUnit.SECONDS).getStatusCode()).isEqualTo(HttpStatus.OK);
        } finally {
            releaseShare.countDown();
            executor.shutdownNow();
        }

        assertThat(status(oldAssetId)).isEqualTo("PENDING_DELETE");
        assertAccess(viewer, oldAssetId, HttpStatus.NOT_FOUND);
    }

    @Test
    void accountDeletionClearsBindingAndSchedulesItsBackgroundInOneRealTransaction() throws Exception {
        HttpHeaders owner = bearerHeaders("card-owner@example.com");
        UUID assetId = responseAssetId(upload(owner, "background.png", Color.RED).getBody());

        ResponseEntity<String> deleted = restTemplate.postForEntity(
                "/api/v1/users/me/deletion-request", new HttpEntity<>(owner), String.class);

        assertThat(deleted.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(currentBindingOrNull()).isNull();
        assertThat(jdbc.queryForObject(
                "SELECT background FROM user_card_styles WHERE user_id = ?", String.class, OWNER_ID))
                .isEqualTo("GRAIN");
        assertThat(status(assetId)).isEqualTo("PENDING_DELETE");
    }

    @Test
    void accountDeletionMediaFailureRollsBackAccountAndCardBinding() throws Exception {
        HttpHeaders owner = bearerHeaders("card-owner@example.com");
        UUID assetId = responseAssetId(upload(owner, "background.png", Color.RED).getBody());
        doThrow(new IllegalStateException("schedule unavailable")).when(mediaAssets)
                .scheduleOwnerMediaDeletion(eq(OWNER_ID), any(OffsetDateTime.class));

        ResponseEntity<String> failed = restTemplate.postForEntity(
                "/api/v1/users/me/deletion-request", new HttpEntity<>(owner), String.class);

        assertThat(failed.getStatusCode().is5xxServerError()).isTrue();
        assertSafeHttpBody(failed.getBody());
        assertThat(currentBinding()).isEqualTo(assetId);
        assertThat(status(assetId)).isEqualTo("ACTIVE");
        assertThat(jdbc.queryForObject(
                "SELECT account_status FROM users WHERE id = ?", String.class, OWNER_ID))
                .isEqualTo("ACTIVE");
    }

    @Test
    void builtInSwitchCommitsBindingClearAndMediaScheduleInOneRealTransaction() throws Exception {
        HttpHeaders owner = bearerHeaders("card-owner@example.com");
        UUID assetId = responseAssetId(upload(owner, "background.png", Color.RED).getBody());

        ResponseEntity<String> switched = updateBuiltIn(owner);

        assertThat(switched.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertSafeHttpBody(switched.getBody());
        assertThat(currentBindingOrNull()).isNull();
        assertThat(status(assetId)).isEqualTo("PENDING_DELETE");
    }

    @Test
    void mediaScheduleFailureRollsBackBuiltInSwitchAndPreservesCurrentBinding() throws Exception {
        HttpHeaders owner = bearerHeaders("card-owner@example.com");
        UUID assetId = responseAssetId(upload(owner, "background.png", Color.RED).getBody());
        doReturn(false).when(mediaAssets).scheduleDeletion(
                eq(OWNER_ID), eq(assetId), any(OffsetDateTime.class));

        ResponseEntity<String> failed = updateBuiltIn(owner);

        assertThat(failed.getStatusCode().isError()).isTrue();
        assertSafeHttpBody(failed.getBody());
        assertThat(currentBinding()).isEqualTo(assetId);
        assertThat(status(assetId)).isEqualTo("ACTIVE");
    }

    @Test
    void stagedActivationRejectsWrongOwnerPurposeAndStatus() {
        UUID wrongOwner = insertTemporaryAsset(OTHER_OWNER_ID, "PROFILE_CARD_BACKGROUND");
        UUID wrongPurpose = insertTemporaryAsset(OWNER_ID, "AVATAR");
        UUID wrongStatus = insertTemporaryAsset(OWNER_ID, "PROFILE_CARD_BACKGROUND");
        jdbc.update("UPDATE media_assets SET status = 'ACTIVE' WHERE id = ?", wrongStatus);

        assertThat(org.assertj.core.api.Assertions.catchThrowable(
                () -> mediaService.activateStagedCardBackground(OWNER_ID, wrongOwner)))
                .isInstanceOf(BusinessException.class);
        assertThat(org.assertj.core.api.Assertions.catchThrowable(
                () -> mediaService.activateStagedCardBackground(OWNER_ID, wrongPurpose)))
                .isInstanceOf(BusinessException.class);
        assertThat(org.assertj.core.api.Assertions.catchThrowable(
                () -> mediaService.activateStagedCardBackground(OWNER_ID, wrongStatus)))
                .isInstanceOf(BusinessException.class);
        assertThat(statuses(wrongOwner, wrongPurpose, wrongStatus)).containsOnly(
                org.assertj.core.api.Assertions.entry(wrongOwner, "TEMPORARY"),
                org.assertj.core.api.Assertions.entry(wrongPurpose, "TEMPORARY"),
                org.assertj.core.api.Assertions.entry(wrongStatus, "ACTIVE"));
    }

    private ResponseEntity<String> concurrentUpload(
            HttpHeaders headers, String filename, Color color, CountDownLatch ready, CountDownLatch start)
            throws Exception {
        ready.countDown();
        assertThat(start.await(10, TimeUnit.SECONDS)).isTrue();
        return upload(headers, filename, color);
    }

    private ResponseEntity<String> upload(HttpHeaders headers, String filename, Color color) throws Exception {
        LinkedMultiValueMap<String, Object> body = new LinkedMultiValueMap<>();
        body.add("file", new ByteArrayResource(image(color)) {
            @Override
            public String getFilename() {
                return filename;
            }
        });
        HttpHeaders multipartHeaders = new HttpHeaders();
        multipartHeaders.putAll(headers);
        multipartHeaders.setContentType(MediaType.MULTIPART_FORM_DATA);
        return restTemplate.postForEntity(
                "/api/v1/users/me/card-background", new HttpEntity<>(body, multipartHeaders), String.class);
    }

    private ResponseEntity<String> updateBuiltIn(HttpHeaders headers) {
        Map<String, Object> request = Map.of(
                "background", "GRAIN",
                "accent", "DEFAULT",
                "avatarShape", "CIRCLE",
                "showAvatar", true,
                "showRealNameBadge", true,
                "showBio", true,
                "showCity", true,
                "showGraduationYear", true,
                "showClassName", true,
                "showCurrentStatus", true);
        HttpHeaders jsonHeaders = new HttpHeaders();
        jsonHeaders.putAll(headers);
        jsonHeaders.setContentType(MediaType.APPLICATION_JSON);
        return restTemplate.exchange(
                "/api/v1/users/me/card-style", HttpMethod.PUT,
                new HttpEntity<>(request, jsonHeaders), String.class);
    }

    private void assertAccess(HttpHeaders headers, UUID assetId, HttpStatus expected) {
        ResponseEntity<String> response = restTemplate.exchange(
                "/api/v1/media/" + assetId + "/access-url",
                HttpMethod.GET,
                new HttpEntity<>(headers),
                String.class);
        assertThat(response.getStatusCode()).isEqualTo(expected);
        assertSafeHttpBody(response.getBody());
        if (expected == HttpStatus.OK) {
            assertThat(response.getBody()).contains("signed-card-background", "\"expiresInSeconds\":300");
        }
    }

    private HttpHeaders bearerHeaders(String email) {
        ResponseEntity<Map> login = restTemplate.postForEntity(
                "/api/v1/auth/login", Map.of("email", email, "password", "password123456"), Map.class);
        assertThat(login.getStatusCode()).isEqualTo(HttpStatus.OK);
        HttpHeaders headers = new HttpHeaders();
        headers.setBearerAuth((String) ((Map<?, ?>) login.getBody().get("data")).get("accessToken"));
        return headers;
    }

    private UUID currentBinding() {
        return jdbc.queryForObject(
                "SELECT background_asset_id FROM user_card_styles WHERE user_id = ? AND deleted_at IS NULL",
                UUID.class, OWNER_ID);
    }

    private UUID currentBindingOrNull() {
        return jdbc.queryForObject(
                "SELECT background_asset_id FROM user_card_styles WHERE user_id = ? AND deleted_at IS NULL",
                (resultSet, rowNumber) -> resultSet.getObject(1, UUID.class), OWNER_ID);
    }

    private String status(UUID assetId) {
        return jdbc.queryForObject("SELECT status FROM media_assets WHERE id = ?", String.class, assetId);
    }

    private Map<UUID, String> statuses(UUID... assetIds) {
        String placeholders = String.join(",", java.util.Collections.nCopies(assetIds.length, "?"));
        return jdbc.query("SELECT id, status FROM media_assets WHERE id IN (" + placeholders + ")",
                resultSet -> {
                    java.util.HashMap<UUID, String> result = new java.util.HashMap<>();
                    while (resultSet.next()) {
                        result.put(resultSet.getObject("id", UUID.class), resultSet.getString("status"));
                    }
                    return result;
                }, (Object[]) assetIds);
    }

    private UUID onlyOtherAssetId(UUID assetId) {
        return jdbc.queryForList(
                        "SELECT id FROM media_assets WHERE owner_id = ? AND id <> ?", UUID.class, OWNER_ID, assetId)
                .stream()
                .reduce((first, second) -> {
                    throw new AssertionError("expected exactly one replacement asset");
                })
                .orElseThrow();
    }

    private UUID insertTemporaryAsset(UUID ownerId, String purpose) {
        UUID assetId = UUID.randomUUID();
        jdbc.update("""
                INSERT INTO media_assets (
                    id, owner_id, bucket_name, object_key, content_type, size_bytes,
                    width, height, sha256, purpose, status
                ) VALUES (?, ?, 'test-private', ?, 'image/png', 16, 1, 1,
                    'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', ?, 'TEMPORARY')
                """, assetId, ownerId, "test/" + assetId + ".png", purpose);
        return assetId;
    }

    private static UUID responseAssetId(String body) throws Exception {
        JsonNode data = JSON.readTree(body).path("data");
        return UUID.fromString(data.path("backgroundAssetId").asText());
    }

    private static void assertSafeHttpBody(String body) {
        assertThat(body).doesNotContain(
                "objectKey", "bucketName", "card-backgrounds/", "youth-memory-card-background");
    }

    private static byte[] image(Color color) throws Exception {
        BufferedImage image = new BufferedImage(8, 8, BufferedImage.TYPE_INT_RGB);
        image.setRGB(0, 0, color.getRGB());
        ByteArrayOutputStream output = new ByteArrayOutputStream();
        ImageIO.write(image, "png", output);
        return output.toByteArray();
    }
}
