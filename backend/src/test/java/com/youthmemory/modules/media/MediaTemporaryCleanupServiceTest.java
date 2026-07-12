package com.youthmemory.modules.media;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.youthmemory.modules.media.config.MediaProperties;
import com.youthmemory.modules.media.entity.MediaAssetEntity;
import com.youthmemory.modules.media.repository.MediaAssetRepository;
import com.youthmemory.modules.media.service.MediaTemporaryCleanupService;
import com.youthmemory.modules.media.storage.MediaStorageGateway;
import java.time.Clock;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class MediaTemporaryCleanupServiceTest {
    private static final Instant NOW = Instant.parse("2026-07-12T08:00:00Z");

    private final MediaAssetRepository repository = mock(MediaAssetRepository.class);
    private final MediaStorageGateway storage = mock(MediaStorageGateway.class);
    private final MediaProperties properties = properties();
    private final MediaTemporaryCleanupService service = new MediaTemporaryCleanupService(
            repository, storage, properties, Clock.fixed(NOW, ZoneOffset.UTC));

    @Test
    void claimsTemporaryBeforeDeletingObjectAndThenSoftDeletesMetadata() {
        MediaAssetEntity asset = temporary();
        when(repository.findCleanupCandidates(OffsetDateTime.ofInstant(NOW.minusSeconds(3600), ZoneOffset.UTC), 25))
                .thenReturn(List.of(asset));
        when(repository.claimTemporaryForDeletion(
                asset.getId(), OffsetDateTime.ofInstant(NOW.minusSeconds(3600), ZoneOffset.UTC),
                OffsetDateTime.ofInstant(NOW, ZoneOffset.UTC)))
                .thenReturn(true);
        when(repository.softDeletePending(asset.getId(), OffsetDateTime.ofInstant(NOW, ZoneOffset.UTC)))
                .thenReturn(true);

        assertThat(service.cleanupExpiredTemporary()).isEqualTo(1);

        verify(storage).delete(asset.getBucketName(), asset.getObjectKey());
        var order = org.mockito.Mockito.inOrder(repository, storage);
        order.verify(repository).claimTemporaryForDeletion(
                asset.getId(), OffsetDateTime.ofInstant(NOW.minusSeconds(3600), ZoneOffset.UTC),
                OffsetDateTime.ofInstant(NOW, ZoneOffset.UTC));
        order.verify(storage).delete(asset.getBucketName(), asset.getObjectKey());
        order.verify(repository).softDeletePending(asset.getId(), OffsetDateTime.ofInstant(NOW, ZoneOffset.UTC));
    }

    @Test
    void keepsMetadataWhenObjectDeletionFailsSoNextRunCanRetry() {
        MediaAssetEntity asset = temporary();
        when(repository.findCleanupCandidates(org.mockito.ArgumentMatchers.any(), org.mockito.ArgumentMatchers.anyInt()))
                .thenReturn(List.of(asset));
        when(repository.claimTemporaryForDeletion(any(), any(), any())).thenReturn(true);
        doThrow(new IllegalStateException("storage unavailable"))
                .when(storage).delete(asset.getBucketName(), asset.getObjectKey());

        assertThat(service.cleanupExpiredTemporary()).isZero();

        verify(repository, never()).softDeletePending(org.mockito.ArgumentMatchers.any(),
                org.mockito.ArgumentMatchers.any());
    }

    @Test
    void deletionWithoutMetadataTransitionIsRetriedAfterProcessInterruption() {
        MediaAssetEntity asset = temporary();
        when(repository.findCleanupCandidates(org.mockito.ArgumentMatchers.any(), org.mockito.ArgumentMatchers.anyInt()))
                .thenReturn(List.of(asset));
        when(repository.claimTemporaryForDeletion(any(), any(), any())).thenReturn(true);
        when(repository.softDeletePending(asset.getId(), OffsetDateTime.ofInstant(NOW, ZoneOffset.UTC)))
                .thenThrow(new IllegalStateException("process interrupted"))
                .thenReturn(true);

        org.assertj.core.api.Assertions.assertThatThrownBy(service::cleanupExpiredTemporary)
                .isInstanceOf(IllegalStateException.class);

        verify(storage).delete(asset.getBucketName(), asset.getObjectKey());

        asset.setStatus("PENDING_DELETE");
        assertThat(service.cleanupExpiredTemporary()).isEqualTo(1);
        verify(storage, org.mockito.Mockito.times(2)).delete(asset.getBucketName(), asset.getObjectKey());
    }

    @Test
    void skipsObjectDeletionWhenConcurrentActivationWinsClaimRace() {
        MediaAssetEntity asset = temporary();
        when(repository.findCleanupCandidates(any(), any(Integer.class))).thenReturn(List.of(asset));
        when(repository.claimTemporaryForDeletion(any(), any(), any())).thenReturn(false);

        assertThat(service.cleanupExpiredTemporary()).isZero();

        verify(storage, never()).delete(any(), any());
    }

    private static MediaProperties properties() {
        MediaProperties value = new MediaProperties();
        value.setTemporaryRetention(java.time.Duration.ofHours(1));
        value.setCleanupBatchSize(25);
        return value;
    }

    private static MediaAssetEntity temporary() {
        MediaAssetEntity asset = new MediaAssetEntity();
        asset.setId(UUID.randomUUID());
        asset.setBucketName("private-media");
        asset.setObjectKey("temporary/random.webp");
        asset.setStatus("TEMPORARY");
        return asset;
    }
}
