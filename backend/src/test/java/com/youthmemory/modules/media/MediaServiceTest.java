package com.youthmemory.modules.media;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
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
import java.util.stream.Stream;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;

class MediaServiceTest {

    private final UUID ownerId = UUID.fromString("10000000-0000-0000-0000-000000000001");
    private final UUID viewerId = UUID.fromString("10000000-0000-0000-0000-000000000002");
    private final CurrentUserService currentUsers = mock(CurrentUserService.class);
    private final MediaImageProcessor processor = mock(MediaImageProcessor.class);
    private final MediaStorageGateway storage = mock(MediaStorageGateway.class);
    private final MediaAssetRepository repository = mock(MediaAssetRepository.class);
    private final MediaAccessPolicy accessPolicy = mock(MediaAccessPolicy.class);
    private MediaProperties properties;
    private MediaService service;

    @BeforeEach
    void setUp() {
        properties = new MediaProperties();
        properties.setAvatarBucket("avatars-private");
        properties.setSiteImageBucket("site-private");
        properties.setCardBackgroundBucket("card-background-private");
        properties.setAccessUrlTtl(Duration.ofMinutes(5));
        service = new MediaService(currentUsers, processor, storage, repository, accessPolicy, properties);
    }

    @ParameterizedTest(name = "{0}")
    @MethodSource("unsafeOriginalFilenames")
    void rejectsUnsafeOriginalFilenameWithoutProcessingOrPersistence(String scenario, String originalFilename) {
        assertThatThrownBy(() -> service.upload(
                ownerId, MediaPurpose.AVATAR, new byte[] {1}, originalFilename, "image/jpeg"))
                .isInstanceOfSatisfying(BusinessException.class, exception ->
                        assertThat(exception.getResultCode()).isEqualTo(ApiResultCode.BAD_REQUEST));

        verify(processor, never()).process(any(), any(), any());
        verify(repository, never()).insert(any());
        verify(storage, never()).put(any(), any(), any(), any());
    }

    @ParameterizedTest(name = "TTL {0}")
    @MethodSource("invalidAccessUrlTtls")
    void rejectsInvalidAccessUrlTtlWithoutCallingStorage(String scenario, Duration ttl) {
        UUID assetId = UUID.randomUUID();
        MediaAssetEntity asset = asset(assetId, ownerId, MediaPurpose.AVATAR);
        properties.setAccessUrlTtl(ttl);
        when(repository.findActiveById(assetId)).thenReturn(Optional.of(asset));
        when(accessPolicy.canAccess(viewerId, asset)).thenReturn(true);
        when(repository.findActiveByIdForShare(assetId)).thenReturn(Optional.of(asset));

        assertThatThrownBy(() -> service.createAccessUrl(viewerId, assetId))
                .isInstanceOfSatisfying(BusinessException.class, exception ->
                        assertThat(exception.getResultCode()).isEqualTo(ApiResultCode.INTERNAL_ERROR));

        verify(storage, never()).presignGet(any(), any(), any());
    }

    @Test
    void returnsNotFoundWhenActiveAssetIsMissingWithoutAuthorizingOrSigning() {
        UUID assetId = UUID.randomUUID();
        when(repository.findActiveById(assetId)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.createAccessUrl(viewerId, assetId))
                .isInstanceOfSatisfying(BusinessException.class, exception ->
                        assertThat(exception.getResultCode()).isEqualTo(ApiResultCode.NOT_FOUND));

        verify(accessPolicy, never()).canAccess(any(), any());
        verify(storage, never()).presignGet(any(), any(), any());
    }

    @Test
    void insertsTemporaryThenUploadsAndActivates() {
        byte[] original = {1, 2};
        byte[] sanitized = {3, 4};
        when(processor.process(original, "image/jpeg", MediaPurpose.AVATAR))
                .thenReturn(new MediaImageProcessor.ProcessedImage(sanitized, "image/jpeg", "jpg", 10, 20,
                        "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"));
        when(repository.insert(any())).thenAnswer(invocation -> invocation.getArgument(0));
        when(repository.activateTemporary(any())).thenReturn(true);

        var result = service.upload(ownerId, MediaPurpose.AVATAR, original, "alice@example.com.jpg", "image/jpeg");

        assertThat(result.id()).isNotNull();
        assertThat(result.purpose()).isEqualTo(MediaPurpose.AVATAR);
        var asset = org.mockito.ArgumentCaptor.forClass(MediaAssetEntity.class);
        verify(repository).insert(asset.capture());
        assertThat(asset.getValue().getStatus()).isEqualTo("TEMPORARY");
        assertThat(asset.getValue().getObjectKey()).startsWith("avatars/").endsWith(".jpg")
                .doesNotContain("alice").doesNotContain(ownerId.toString());
        var order = inOrder(repository, storage);
        order.verify(repository).insert(asset.getValue());
        order.verify(storage).put("avatars-private", asset.getValue().getObjectKey(), sanitized, "image/jpeg");
        order.verify(repository).activateTemporary(asset.getValue().getId());
    }

    @Test
    void stagesCardBackgroundInDedicatedPrivateLocationWithoutUserDataOrActivation() {
        byte[] original = {1, 2};
        byte[] sanitized = {3, 4};
        when(processor.process(original, "image/png", MediaPurpose.PROFILE_CARD_BACKGROUND))
                .thenReturn(new MediaImageProcessor.ProcessedImage(sanitized, "image/png", "png", 10, 20,
                        "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"));
        when(repository.insert(any())).thenAnswer(invocation -> invocation.getArgument(0));

        var result = service.stageTemporaryCardBackground(
                ownerId, original, "alice@example.com.png", "image/png");

        assertThat(result.purpose()).isEqualTo(MediaPurpose.PROFILE_CARD_BACKGROUND);
        var asset = org.mockito.ArgumentCaptor.forClass(MediaAssetEntity.class);
        verify(repository).insert(asset.capture());
        assertThat(asset.getValue().getStatus()).isEqualTo("TEMPORARY");
        assertThat(asset.getValue().getBucketName()).isEqualTo("card-background-private");
        assertThat(asset.getValue().getObjectKey()).startsWith("card-backgrounds/").endsWith(".png")
                .doesNotContain("alice").doesNotContain(ownerId.toString());
        verify(storage).put("card-background-private", asset.getValue().getObjectKey(), sanitized, "image/png");
        verify(repository, never()).activateStagedCardBackground(any(), any());
        verify(repository, never()).activateTemporary(any());
    }

    @Test
    void genericUploadCannotActivateAnUnboundCardBackground() {
        assertThatThrownBy(() -> service.upload(
                ownerId, MediaPurpose.PROFILE_CARD_BACKGROUND,
                new byte[] {1}, "background.png", "image/png"))
                .isInstanceOfSatisfying(BusinessException.class, exception ->
                        assertThat(exception.getResultCode()).isEqualTo(ApiResultCode.BAD_REQUEST));

        verify(processor, never()).process(any(), any(), any());
        verify(repository, never()).insert(any());
        verify(storage, never()).put(any(), any(), any(), any());
    }

    @Test
    void activatesOnlyTheDedicatedStagedCardBackgroundContract() {
        UUID assetId = UUID.randomUUID();
        when(repository.activateStagedCardBackground(ownerId, assetId)).thenReturn(true);

        service.activateStagedCardBackground(ownerId, assetId);

        verify(repository).activateStagedCardBackground(ownerId, assetId);
    }

    @Test
    void cardBackgroundExtensionMismatchFailsBeforePersistence() {
        byte[] original = {1, 2};
        when(processor.process(original, "image/png", MediaPurpose.PROFILE_CARD_BACKGROUND))
                .thenReturn(new MediaImageProcessor.ProcessedImage(
                        new byte[] {3, 4}, "image/png", "png", 10, 20,
                        "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"));

        assertThatThrownBy(() -> service.stageTemporaryCardBackground(
                ownerId, original, "background.webp", "image/png"))
                .isInstanceOf(BusinessException.class)
                .hasMessage("图片文件扩展名与真实格式不一致");

        verify(repository, never()).insert(any());
        verify(storage, never()).put(any(), any(), any(), any());
    }

    @ParameterizedTest(name = "{0}")
    @MethodSource("mismatchedExtensions")
    void rejectsFilenameExtensionThatDoesNotMatchProcessedImage(
            String scenario, String filename, String detectedExtension, String detectedContentType) {
        byte[] original = {1, 2};
        when(processor.process(original, "image/png", MediaPurpose.AVATAR))
                .thenReturn(new MediaImageProcessor.ProcessedImage(
                        new byte[] {3, 4}, detectedContentType, detectedExtension, 10, 20,
                        "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"));

        assertThatThrownBy(() -> service.upload(
                ownerId, MediaPurpose.AVATAR, original, filename, "image/png"))
                .isInstanceOfSatisfying(BusinessException.class, exception -> {
                    assertThat(exception.getResultCode()).isEqualTo(ApiResultCode.BAD_REQUEST);
                    assertThat(exception).hasMessage("图片文件扩展名与真实格式不一致");
                    assertThat(exception).hasMessageNotContaining(filename);
                });

        verify(repository, never()).insert(any());
        verify(storage, never()).put(any(), any(), any(), any());
    }

    @ParameterizedTest(name = "JPEG extension {0}")
    @org.junit.jupiter.params.provider.ValueSource(strings = {"avatar.jpg", "avatar.jpeg", "AVATAR.JPEG"})
    void acceptsBothJpegFilenameExtensions(String filename) {
        byte[] original = {1, 2};
        byte[] sanitized = {3, 4};
        when(processor.process(original, "image/jpeg", MediaPurpose.AVATAR))
                .thenReturn(new MediaImageProcessor.ProcessedImage(sanitized, "image/jpeg", "jpg", 10, 20,
                        "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"));
        when(repository.insert(any())).thenAnswer(invocation -> invocation.getArgument(0));
        when(repository.activateTemporary(any())).thenReturn(true);

        var result = service.upload(ownerId, MediaPurpose.AVATAR, original, filename, "image/jpeg");

        assertThat(result.contentType()).isEqualTo("image/jpeg");
        verify(storage).put(any(), org.mockito.ArgumentMatchers.endsWith(".jpg"), any(),
                org.mockito.ArgumentMatchers.eq("image/jpeg"));
    }

    @Test
    void insertFailureDoesNotUploadObject() {
        byte[] original = {1, 2};
        byte[] sanitized = {3, 4};
        when(processor.process(original, "image/jpeg", MediaPurpose.AVATAR))
                .thenReturn(new MediaImageProcessor.ProcessedImage(sanitized, "image/jpeg", "jpg", 10, 20,
                        "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"));
        when(repository.insert(any())).thenThrow(new IllegalStateException("database unavailable"));

        assertThatThrownBy(() -> service.upload(
                ownerId, MediaPurpose.AVATAR, original, "avatar.jpg", "image/jpeg"))
                .isInstanceOf(IllegalStateException.class)
                .hasMessage("database unavailable");

        verify(storage, never()).put(any(), any(), any(), any());
        verify(repository, never()).activateTemporary(any());
    }

    @Test
    void putFailureLeavesPersistedTemporaryRecord() {
        byte[] original = {1, 2};
        byte[] sanitized = {3, 4};
        when(processor.process(original, "image/jpeg", MediaPurpose.AVATAR))
                .thenReturn(new MediaImageProcessor.ProcessedImage(sanitized, "image/jpeg", "jpg", 10, 20,
                        "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"));
        when(repository.insert(any())).thenAnswer(invocation -> invocation.getArgument(0));
        org.mockito.Mockito.doThrow(new BusinessException(
                        com.youthmemory.common.api.ApiResultCode.INTERNAL_ERROR, "媒体服务暂不可用"))
                .when(storage).put(any(), any(), any(), any());

        assertThatThrownBy(() -> service.upload(
                ownerId, MediaPurpose.AVATAR, original, "avatar.jpg", "image/jpeg"))
                .isInstanceOf(BusinessException.class)
                .hasMessage("媒体服务暂不可用");

        var asset = org.mockito.ArgumentCaptor.forClass(MediaAssetEntity.class);
        verify(repository).insert(asset.capture());
        assertThat(asset.getValue().getStatus()).isEqualTo("TEMPORARY");
        verify(repository, never()).activateTemporary(any());
    }

    @Test
    void activationRejectionLeavesTemporaryRecordAndCompensatesObject() {
        byte[] original = {1, 2};
        byte[] sanitized = {3, 4};
        when(processor.process(original, "image/jpeg", MediaPurpose.AVATAR))
                .thenReturn(new MediaImageProcessor.ProcessedImage(sanitized, "image/jpeg", "jpg", 10, 20,
                        "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"));
        when(repository.insert(any())).thenAnswer(invocation -> invocation.getArgument(0));
        when(repository.activateTemporary(any())).thenReturn(false);

        assertThatThrownBy(() -> service.upload(
                ownerId, MediaPurpose.AVATAR, original, "avatar.jpg", "image/jpeg"))
                .isInstanceOf(BusinessException.class)
                .hasMessage("媒体状态更新失败");

        var asset = org.mockito.ArgumentCaptor.forClass(MediaAssetEntity.class);
        verify(repository).insert(asset.capture());
        assertThat(asset.getValue().getStatus()).isEqualTo("TEMPORARY");
        verify(storage).delete(asset.getValue().getBucketName(), asset.getValue().getObjectKey());
    }

    @Test
    void compensationFailureStillLeavesTemporaryRecordWithoutLeakingLocation() {
        byte[] original = {1, 2};
        byte[] sanitized = {3, 4};
        when(processor.process(original, "image/jpeg", MediaPurpose.AVATAR))
                .thenReturn(new MediaImageProcessor.ProcessedImage(sanitized, "image/jpeg", "jpg", 10, 20,
                        "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"));
        when(repository.insert(any())).thenAnswer(invocation -> invocation.getArgument(0));
        when(repository.activateTemporary(any())).thenReturn(false);
        org.mockito.Mockito.doThrow(new BusinessException(
                        com.youthmemory.common.api.ApiResultCode.INTERNAL_ERROR, "媒体服务暂不可用"))
                .when(storage).delete(any(), any());

        assertThatThrownBy(() -> service.upload(
                ownerId, MediaPurpose.AVATAR, original, "avatar.jpg", "image/jpeg"))
                .isInstanceOf(BusinessException.class)
                .hasMessage("媒体状态更新失败")
                .hasMessageNotContaining("avatars-private")
                .hasMessageNotContaining("avatars/");

        var asset = org.mockito.ArgumentCaptor.forClass(MediaAssetEntity.class);
        verify(repository).insert(asset.capture());
        assertThat(asset.getValue().getStatus()).isEqualTo("TEMPORARY");
    }

    @Test
    void activationExceptionKeepsUploadedObjectLinkedToTemporaryRecord() {
        byte[] original = {1, 2};
        byte[] sanitized = {3, 4};
        when(processor.process(original, "image/jpeg", MediaPurpose.AVATAR))
                .thenReturn(new MediaImageProcessor.ProcessedImage(sanitized, "image/jpeg", "jpg", 10, 20,
                        "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"));
        when(repository.insert(any())).thenAnswer(invocation -> invocation.getArgument(0));
        when(repository.activateTemporary(any())).thenThrow(new IllegalStateException("database unavailable"));

        assertThatThrownBy(() -> service.upload(
                ownerId, MediaPurpose.AVATAR, original, "avatar.jpg", "image/jpeg"))
                .isInstanceOf(IllegalStateException.class)
                .hasMessage("database unavailable");

        var asset = org.mockito.ArgumentCaptor.forClass(MediaAssetEntity.class);
        verify(repository).insert(asset.capture());
        assertThat(asset.getValue().getStatus()).isEqualTo("TEMPORARY");
        verify(storage, never()).delete(any(), any());
    }

    @Test
    void createsFiveMinuteAccessUrlOnlyAfterBusinessAuthorization() {
        UUID assetId = UUID.randomUUID();
        MediaAssetEntity asset = asset(assetId, ownerId, MediaPurpose.AVATAR);
        when(repository.findActiveById(assetId)).thenReturn(Optional.of(asset));
        when(accessPolicy.canAccess(viewerId, asset)).thenReturn(true);
        when(repository.findActiveByIdForShare(assetId)).thenReturn(Optional.of(asset));
        URI uri = URI.create("https://storage.invalid/signed");
        when(storage.presignGet("avatars-private", "avatars/random.jpg", Duration.ofMinutes(5))).thenReturn(uri);

        var result = service.createAccessUrl(viewerId, assetId);

        assertThat(result.url()).isEqualTo(uri.toString());
        assertThat(result.expiresInSeconds()).isEqualTo(300);
        verify(repository).findActiveByIdForShare(assetId);
    }

    @Test
    void refusesToSignWhenAssetIsRevokedBeforeTheFinalShareLock() {
        UUID assetId = UUID.randomUUID();
        MediaAssetEntity asset = asset(assetId, ownerId, MediaPurpose.PROFILE_CARD_BACKGROUND);
        when(repository.findActiveById(assetId)).thenReturn(Optional.of(asset));
        when(accessPolicy.canAccess(viewerId, asset)).thenReturn(true);
        when(repository.findActiveByIdForShare(assetId)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.createAccessUrl(viewerId, assetId))
                .isInstanceOfSatisfying(BusinessException.class,
                        exception -> assertThat(exception.getResultCode()).isEqualTo(ApiResultCode.NOT_FOUND));

        verify(storage, never()).presignGet(any(), any(), any());
    }

    @Test
    void hidesExistenceWhenViewerIsNotAuthorized() {
        UUID assetId = UUID.randomUUID();
        MediaAssetEntity asset = asset(assetId, ownerId, MediaPurpose.AVATAR);
        when(repository.findActiveById(assetId)).thenReturn(Optional.of(asset));
        when(accessPolicy.canAccess(viewerId, asset)).thenReturn(false);

        assertThatThrownBy(() -> service.createAccessUrl(viewerId, assetId))
                .isInstanceOfSatisfying(BusinessException.class,
                        exception -> assertThat(exception.getResultCode())
                                .isEqualTo(com.youthmemory.common.api.ApiResultCode.NOT_FOUND));
    }

    private static Stream<Arguments> unsafeOriginalFilenames() {
        return Stream.of(
                Arguments.of("null filename", null),
                Arguments.of("ISO control character", "avatar\u0000.jpg"),
                Arguments.of("extension only", ".jpg"),
                Arguments.of("trailing dot", "avatar."));
    }

    private static Stream<Arguments> invalidAccessUrlTtls() {
        return Stream.of(
                Arguments.of("negative", Duration.ofSeconds(-1)),
                Arguments.of("zero", Duration.ZERO),
                Arguments.of("over five minutes", Duration.ofSeconds(301)));
    }

    private static Stream<Arguments> mismatchedExtensions() {
        return Stream.of(
                Arguments.of("PNG name with JPEG bytes", "avatar.png", "jpg", "image/jpeg"),
                Arguments.of("JPEG name with PNG bytes", "avatar.jpeg", "png", "image/png"),
                Arguments.of("WebP name with PNG bytes", "avatar.webp", "png", "image/png"));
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
