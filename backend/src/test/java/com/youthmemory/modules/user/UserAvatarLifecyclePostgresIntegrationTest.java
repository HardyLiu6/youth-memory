package com.youthmemory.modules.user;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doReturn;
import static org.mockito.Mockito.reset;
import static org.mockito.Mockito.when;

import com.youthmemory.modules.media.repository.MediaAssetRepository;
import com.youthmemory.modules.media.storage.MediaStorageGateway;
import com.youthmemory.modules.user.repository.UserRepository;
import com.youthmemory.support.PostgresTestContainerSupport;
import java.awt.Color;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.net.URI;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;
import java.util.UUID;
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
            "app.admission.login-minute-limit=100",
            "spring.datasource.hikari.transaction-isolation=TRANSACTION_REPEATABLE_READ"
        })
@SuppressWarnings({"rawtypes", "null"}) // RestTemplate Map.class JSON boundary.
class UserAvatarLifecyclePostgresIntegrationTest extends PostgresTestContainerSupport {
    private static final UUID OWNER_ID = UUID.fromString("73000000-0000-0000-0000-000000000001");
    private static final UUID VIEWER_ID = UUID.fromString("73000000-0000-0000-0000-000000000002");
    private static final String PASSWORD_HASH =
            "$2a$10$9y8gNrjkh25TcuWz4Erh8Onv3fASoIsBxG3SZtc8xyN0Kgl/AUrl2";

    @Autowired private TestRestTemplate restTemplate;
    @Autowired private JdbcTemplate jdbc;
    @MockitoSpyBean private MediaAssetRepository mediaAssets;
    @MockitoSpyBean private UserRepository users;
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
        reset(mediaAssets, users, storage);
        jdbc.execute("TRUNCATE TABLE users CASCADE");
        jdbc.update("""
                INSERT INTO users (
                    id, real_name, nickname, email_normalized, password_hash, role, account_status,
                    directory_visible, show_real_name, show_avatar
                ) VALUES
                    (?, '头像用户', '头像用户', 'avatar-owner@example.com', ?, 'USER', 'ACTIVE', true, false, false),
                    (?, '查看用户', '查看用户', 'avatar-viewer@example.com', ?, 'USER', 'ACTIVE', true, false, false)
                """, OWNER_ID, PASSWORD_HASH, VIEWER_ID, PASSWORD_HASH);
        when(storage.presignGet(any(), any(), any())).thenReturn(URI.create("https://storage.invalid/signed-avatar"));
    }

    @Test
    void multipartUploadCommitsActiveBindingWithoutChangingShowAvatarAndAllowsVisibleAccess() throws Exception {
        HttpHeaders owner = bearerHeaders("avatar-owner@example.com");

        ResponseEntity<String> uploaded = upload(owner, "first.png", Color.RED);

        assertThat(uploaded.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(uploaded.getBody()).doesNotContain("objectKey", "bucketName", "avatars/");
        UUID assetId = responseAssetId(uploaded.getBody());
        assertThat(jdbc.queryForMap("SELECT avatar_asset_id, show_avatar FROM users WHERE id = ?", OWNER_ID))
                .containsEntry("avatar_asset_id", assetId)
                .containsEntry("show_avatar", false);
        assertThat(jdbc.queryForObject("SELECT status FROM media_assets WHERE id = ?", String.class, assetId))
                .isEqualTo("ACTIVE");

        jdbc.update("UPDATE users SET show_avatar = true WHERE id = ?", OWNER_ID);
        ResponseEntity<String> access = restTemplate.exchange(
                "/api/v1/media/" + assetId + "/access-url",
                HttpMethod.GET,
                new HttpEntity<>(bearerHeaders("avatar-viewer@example.com")),
                String.class);
        assertThat(access.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(access.getBody()).contains("https://storage.invalid/signed-avatar").doesNotContain("avatars/");
    }

    @Test
    void replacementAtomicallyBindsNewActiveAssetAndSchedulesOldAsset() throws Exception {
        HttpHeaders owner = bearerHeaders("avatar-owner@example.com");
        UUID oldAssetId = responseAssetId(upload(owner, "old.png", Color.RED).getBody());

        UUID newAssetId = responseAssetId(upload(owner, "new.png", Color.BLUE).getBody());

        assertThat(jdbc.queryForObject("SELECT avatar_asset_id FROM users WHERE id = ?", UUID.class, OWNER_ID))
                .isEqualTo(newAssetId);
        assertThat(mediaStatuses(oldAssetId, newAssetId))
                .containsEntry(oldAssetId, "PENDING_DELETE")
                .containsEntry(newAssetId, "ACTIVE");
    }

    @Test
    void publicAvatarUploadProducesOneControlledActivityEvent() throws Exception {
        jdbc.update("UPDATE users SET show_avatar = true WHERE id = ?", OWNER_ID);

        ResponseEntity<String> uploaded = upload(
                bearerHeaders("avatar-owner@example.com"), "public-avatar.png", Color.GREEN);

        assertThat(uploaded.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(jdbc.queryForMap("""
                SELECT actor_user_id, activity_type, visibility_scope, suppressed_at
                FROM member_activity_events WHERE actor_user_id = ?
                """, OWNER_ID))
                .containsEntry("actor_user_id", OWNER_ID)
                .containsEntry("activity_type", "AVATAR_UPDATED")
                .containsEntry("visibility_scope", "ANY_MEMBER_SURFACE")
                .containsEntry("suppressed_at", null);
    }

    @Test
    void oldAssetTransitionFailureRollsBackBindingAndActivationLeavingNewTemporaryForCleanup() throws Exception {
        HttpHeaders owner = bearerHeaders("avatar-owner@example.com");
        UUID oldAssetId = responseAssetId(upload(owner, "old.png", Color.RED).getBody());
        jdbc.update("UPDATE media_assets SET status = 'TEMPORARY' WHERE id = ?", oldAssetId);

        ResponseEntity<String> failed = upload(owner, "new.png", Color.BLUE);

        assertThat(failed.getStatusCode().isError()).isTrue();
        assertThat(failed.getBody()).doesNotContain("objectKey", "bucketName", "avatars/");
        assertThat(jdbc.queryForObject("SELECT avatar_asset_id FROM users WHERE id = ?", UUID.class, OWNER_ID))
                .isEqualTo(oldAssetId);
        List<Map<String, Object>> assets = jdbc.queryForList(
                "SELECT id, status FROM media_assets WHERE owner_id = ? ORDER BY created_at, id", OWNER_ID);
        assertThat(assets).hasSize(2);
        UUID newAssetId = assets.stream()
                .map(row -> (UUID) row.get("id"))
                .filter(id -> !oldAssetId.equals(id))
                .findFirst().orElseThrow();
        assertThat(mediaStatuses(oldAssetId, newAssetId))
                .containsEntry(oldAssetId, "TEMPORARY")
                .containsEntry(newAssetId, "TEMPORARY");

        jdbc.update("UPDATE media_assets SET updated_at = ? WHERE id = ?",
                OffsetDateTime.now().minusDays(2), newAssetId);
        assertThat(mediaAssets.findExpiredTemporaryCandidates(OffsetDateTime.now().minusDays(1), 10))
                .extracting(asset -> asset.getId())
                .contains(newAssetId);
    }

    @Test
    void failedUserCasKeepsNewAssetTemporaryAndOriginalBindingUnchanged() throws Exception {
        HttpHeaders owner = bearerHeaders("avatar-owner@example.com");
        UUID oldAssetId = responseAssetId(upload(owner, "old.png", Color.RED).getBody());
        doReturn(false).when(users).replaceAvatar(
                eq(OWNER_ID), eq(oldAssetId), any(UUID.class), eq(OWNER_ID), any(OffsetDateTime.class));

        ResponseEntity<String> failed = upload(owner, "new.png", Color.BLUE);

        assertThat(failed.getStatusCode().isError()).isTrue();
        assertThat(jdbc.queryForObject("SELECT avatar_asset_id FROM users WHERE id = ?", UUID.class, OWNER_ID))
                .isEqualTo(oldAssetId);
        UUID newAssetId = onlyOtherAssetId(oldAssetId);
        assertThat(mediaStatuses(oldAssetId, newAssetId))
                .containsEntry(oldAssetId, "ACTIVE")
                .containsEntry(newAssetId, "TEMPORARY");
    }

    @Test
    void failedNewAssetActivationRollsBackBindingAndKeepsOldAssetActive() throws Exception {
        HttpHeaders owner = bearerHeaders("avatar-owner@example.com");
        UUID oldAssetId = responseAssetId(upload(owner, "old.png", Color.RED).getBody());
        doReturn(false).when(mediaAssets).activateStagedAvatar(eq(OWNER_ID), any(UUID.class));

        ResponseEntity<String> failed = upload(owner, "new.png", Color.BLUE);

        assertThat(failed.getStatusCode().isError()).isTrue();
        assertThat(jdbc.queryForObject("SELECT avatar_asset_id FROM users WHERE id = ?", UUID.class, OWNER_ID))
                .isEqualTo(oldAssetId);
        UUID newAssetId = onlyOtherAssetId(oldAssetId);
        assertThat(mediaStatuses(oldAssetId, newAssetId))
                .containsEntry(oldAssetId, "ACTIVE")
                .containsEntry(newAssetId, "TEMPORARY");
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
                "/api/v1/users/me/avatar", new HttpEntity<>(body, multipartHeaders), String.class);
    }

    private HttpHeaders bearerHeaders(String email) {
        ResponseEntity<Map> login = restTemplate.postForEntity(
                "/api/v1/auth/login", Map.of("email", email, "password", "password123456"), Map.class);
        assertThat(login.getStatusCode()).isEqualTo(HttpStatus.OK);
        HttpHeaders headers = new HttpHeaders();
        headers.setBearerAuth((String) ((Map<?, ?>) login.getBody().get("data")).get("accessToken"));
        return headers;
    }

    private Map<UUID, String> mediaStatuses(UUID... ids) {
        assertThat(ids).hasSize(2);
        return jdbc.query("SELECT id, status FROM media_assets WHERE id IN (?, ?)",
                resultSet -> {
                    java.util.HashMap<UUID, String> statuses = new java.util.HashMap<>();
                    while (resultSet.next()) {
                        statuses.put(resultSet.getObject("id", UUID.class), resultSet.getString("status"));
                    }
                    return statuses;
                }, ids[0], ids[1]);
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

    private static UUID responseAssetId(String body) throws Exception {
        com.fasterxml.jackson.databind.JsonNode json = new com.fasterxml.jackson.databind.ObjectMapper().readTree(body);
        return UUID.fromString(json.path("data").path("id").asText());
    }

    private static byte[] image(Color color) throws Exception {
        BufferedImage image = new BufferedImage(8, 8, BufferedImage.TYPE_INT_RGB);
        image.setRGB(0, 0, color.getRGB());
        ByteArrayOutputStream output = new ByteArrayOutputStream();
        ImageIO.write(image, "png", output);
        return output.toByteArray();
    }
}
