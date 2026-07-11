package com.youthmemory.modules.media;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.youthmemory.common.api.ApiResultCode;
import com.youthmemory.common.exception.BusinessException;
import com.youthmemory.common.security.CurrentUserService;
import com.youthmemory.modules.media.config.MediaProperties;
import com.youthmemory.modules.media.entity.MediaAssetEntity;
import com.youthmemory.modules.media.repository.MediaAssetRepository;
import com.youthmemory.modules.media.service.MediaAccessPolicy;
import com.youthmemory.modules.media.service.MediaImageProcessor;
import com.youthmemory.modules.media.service.MediaPurpose;
import com.youthmemory.modules.media.service.MediaService;
import com.youthmemory.modules.media.storage.MediaStorageGateway;
import java.net.URI;
import java.time.Duration;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

class MediaServiceTest {

    private final UUID ownerId = UUID.fromString("10000000-0000-0000-0000-000000000001");
    private final UUID viewerId = UUID.fromString("10000000-0000-0000-0000-000000000002");
    private final CurrentUserService currentUsers = mock(CurrentUserService.class);
    private final MediaImageProcessor processor = mock(MediaImageProcessor.class);
    private final MediaStorageGateway storage = mock(MediaStorageGateway.class);
    private final MediaAssetRepository repository = mock(MediaAssetRepository.class);
    private final MediaAccessPolicy accessPolicy = mock(MediaAccessPolicy.class);
    private MediaService service;

    @BeforeEach
    void setUp() {
        MediaProperties properties = new MediaProperties();
        properties.setAvatarBucket("avatars-private");
        properties.setSiteImageBucket("site-private");
        properties.setAccessUrlTtl(Duration.ofMinutes(5));
        service = new MediaService(currentUsers, processor, storage, repository, accessPolicy, properties);
    }

    @Test
    void uploadsSanitizedImageWithRandomNonSensitiveObjectKey() {
        byte[] original = {1, 2};
        byte[] sanitized = {3, 4};
        when(processor.process(original, "image/jpeg", MediaPurpose.AVATAR))
                .thenReturn(new MediaImageProcessor.ProcessedImage(sanitized, "image/jpeg", "jpg", 10, 20,
                        "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"));
        when(repository.insert(any())).thenAnswer(invocation -> invocation.getArgument(0));

        var result = service.upload(ownerId, MediaPurpose.AVATAR, original, "alice@example.com.jpg", "image/jpeg");

        assertThat(result.id()).isNotNull();
        assertThat(result.purpose()).isEqualTo(MediaPurpose.AVATAR);
        var asset = org.mockito.ArgumentCaptor.forClass(MediaAssetEntity.class);
        verify(repository).insert(asset.capture());
        assertThat(asset.getValue().getObjectKey()).startsWith("avatars/").endsWith(".jpg")
                .doesNotContain("alice").doesNotContain(ownerId.toString());
        verify(storage).put("avatars-private", asset.getValue().getObjectKey(), sanitized, "image/jpeg");
    }

    @Test
    void createsFiveMinuteAccessUrlOnlyAfterBusinessAuthorization() {
        UUID assetId = UUID.randomUUID();
        MediaAssetEntity asset = asset(assetId, ownerId, MediaPurpose.AVATAR);
        when(repository.findActiveById(assetId)).thenReturn(Optional.of(asset));
        when(accessPolicy.canAccess(viewerId, asset)).thenReturn(true);
        URI uri = URI.create("https://storage.invalid/signed");
        when(storage.presignGet("avatars-private", "avatars/random.jpg", Duration.ofMinutes(5))).thenReturn(uri);

        var result = service.createAccessUrl(viewerId, assetId);

        assertThat(result.url()).isEqualTo(uri.toString());
        assertThat(result.expiresInSeconds()).isEqualTo(300);
    }

    @Test
    void hidesExistenceWhenViewerIsNotAuthorized() {
        UUID assetId = UUID.randomUUID();
        MediaAssetEntity asset = asset(assetId, ownerId, MediaPurpose.AVATAR);
        when(repository.findActiveById(assetId)).thenReturn(Optional.of(asset));
        when(accessPolicy.canAccess(viewerId, asset)).thenReturn(false);

        assertThatThrownBy(() -> service.createAccessUrl(viewerId, assetId))
                .isInstanceOfSatisfying(BusinessException.class,
                        exception -> assertThat(exception.getResultCode()).isEqualTo(ApiResultCode.NOT_FOUND));
    }

    private static MediaAssetEntity asset(UUID id, UUID ownerId, MediaPurpose purpose) {
        MediaAssetEntity asset = new MediaAssetEntity();
        asset.setId(id);
        asset.setOwnerId(ownerId);
        asset.setBucketName("avatars-private");
        asset.setObjectKey("avatars/random.jpg");
        asset.setPurpose(purpose.name());
        asset.setStatus("ACTIVE");
        return asset;
    }
}
