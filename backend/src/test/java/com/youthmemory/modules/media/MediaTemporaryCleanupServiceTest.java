package com.youthmemory.modules.media;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doAnswer;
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

@SuppressWarnings("unchecked") // Mockito consecutive generic List return values create a generic array.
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
        when(repository.findExpiredTemporaryCandidates(
                OffsetDateTime.ofInstant(NOW.minusSeconds(3600), ZoneOffset.UTC), 13))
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
        when(repository.findExpiredTemporaryCandidates(any(), any(Integer.class)))
                .thenReturn(List.of(asset));
        when(repository.claimTemporaryForDeletion(any(), any(), any())).thenReturn(true);
        doThrow(new IllegalStateException("storage unavailable"))
                .when(storage).delete(asset.getBucketName(), asset.getObjectKey());

        assertThat(service.cleanupExpiredTemporary()).isZero();

        verify(repository, never()).softDeletePending(org.mockito.ArgumentMatchers.any(),
                org.mockito.ArgumentMatchers.any());
        verify(repository).refreshPendingDeleteAttempt(asset.getId(), OffsetDateTime.ofInstant(NOW, ZoneOffset.UTC));
    }

    @Test
    void deletionWithoutMetadataTransitionIsRetriedAfterProcessInterruption() {
        MediaAssetEntity asset = temporary();
        when(repository.findExpiredTemporaryCandidates(any(), any(Integer.class)))
                .thenReturn(List.of(asset), List.of());
        when(repository.findPendingDeleteCandidates(any(Integer.class))).thenReturn(List.of(asset));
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
        when(repository.findExpiredTemporaryCandidates(any(), any(Integer.class))).thenReturn(List.of(asset));
        when(repository.claimTemporaryForDeletion(any(), any(), any())).thenReturn(false);

        assertThat(service.cleanupExpiredTemporary()).isZero();

        verify(storage, never()).delete(any(), any());
    }

    @Test
    void failedPendingDeleteDoesNotPreventExpiredTemporaryFromBeingCleanedInSameRun() {
        MediaAssetEntity pending = temporary();
        pending.setStatus("PENDING_DELETE");
        MediaAssetEntity expired = temporary();
        when(repository.findPendingDeleteCandidates(12)).thenReturn(List.of(pending));
        when(repository.findExpiredTemporaryCandidates(any(), org.mockito.ArgumentMatchers.eq(13)))
                .thenReturn(List.of(expired));
        when(repository.claimTemporaryForDeletion(expired.getId(),
                OffsetDateTime.ofInstant(NOW.minusSeconds(3600), ZoneOffset.UTC),
                OffsetDateTime.ofInstant(NOW, ZoneOffset.UTC))).thenReturn(true);
        doThrow(new IllegalStateException("storage unavailable"))
                .when(storage).delete(pending.getBucketName(), pending.getObjectKey());
        when(repository.softDeletePending(expired.getId(), OffsetDateTime.ofInstant(NOW, ZoneOffset.UTC)))
                .thenReturn(true);

        assertThat(service.cleanupExpiredTemporary()).isOne();

        verify(repository).refreshPendingDeleteAttempt(pending.getId(), OffsetDateTime.ofInstant(NOW, ZoneOffset.UTC));
        verify(storage).delete(expired.getBucketName(), expired.getObjectKey());
    }

    @Test
    void batchSizeOneCleansPendingDeleteWhenNoTemporaryCandidateExists() {
        properties.setCleanupBatchSize(1);
        MediaAssetEntity pending = pendingAt(NOW.minusSeconds(7200));
        when(repository.findExpiredTemporaryCandidates(any(), org.mockito.ArgumentMatchers.eq(1)))
                .thenReturn(List.of());
        when(repository.findPendingDeleteCandidates(1)).thenReturn(List.of(pending));
        when(repository.softDeletePending(pending.getId(), OffsetDateTime.ofInstant(NOW, ZoneOffset.UTC)))
                .thenReturn(true);

        assertThat(service.cleanupExpiredTemporary()).isOne();

        verify(storage).delete(pending.getBucketName(), pending.getObjectKey());
    }

    @Test
    void batchSizeOneRotatesFailedOldPendingSoExpiredTemporaryWinsNextRun() {
        properties.setCleanupBatchSize(1);
        MediaAssetEntity pending = pendingAt(NOW.minusSeconds(10800));
        MediaAssetEntity expired = temporaryAt(NOW.minusSeconds(7200));
        when(repository.findPendingDeleteCandidates(1)).thenReturn(List.of(pending));
        when(repository.findExpiredTemporaryCandidates(any(), org.mockito.ArgumentMatchers.eq(1)))
                .thenReturn(List.of(expired));
        doThrow(new IllegalStateException("storage unavailable"))
                .when(storage).delete(pending.getBucketName(), pending.getObjectKey());
        doAnswer(invocation -> {
            pending.setUpdatedAt(invocation.getArgument(1));
            return true;
        }).when(repository).refreshPendingDeleteAttempt(any(), any());
        when(repository.claimTemporaryForDeletion(expired.getId(),
                OffsetDateTime.ofInstant(NOW.minusSeconds(3600), ZoneOffset.UTC),
                OffsetDateTime.ofInstant(NOW, ZoneOffset.UTC))).thenReturn(true);
        when(repository.softDeletePending(expired.getId(), OffsetDateTime.ofInstant(NOW, ZoneOffset.UTC)))
                .thenReturn(true);

        assertThat(service.cleanupExpiredTemporary()).isZero();
        assertThat(service.cleanupExpiredTemporary()).isOne();

        verify(storage).delete(expired.getBucketName(), expired.getObjectKey());
    }

    @Test
    void newlyClaimedTemporaryIsNotRetriedAsPendingDeleteInSameRun() {
        properties.setCleanupBatchSize(2);
        MediaAssetEntity expired = temporaryAt(NOW.minusSeconds(7200));
        when(repository.findExpiredTemporaryCandidates(any(), org.mockito.ArgumentMatchers.eq(1)))
                .thenReturn(List.of(expired));
        when(repository.findPendingDeleteCandidates(1)).thenAnswer(invocation ->
                "PENDING_DELETE".equals(expired.getStatus()) ? List.of(expired) : List.of());
        when(repository.claimTemporaryForDeletion(any(), any(), any())).thenAnswer(invocation -> {
            expired.setStatus("PENDING_DELETE");
            return true;
        });
        doThrow(new IllegalStateException("storage unavailable"))
                .when(storage).delete(expired.getBucketName(), expired.getObjectKey());

        assertThat(service.cleanupExpiredTemporary()).isZero();

        verify(storage, org.mockito.Mockito.times(1)).delete(expired.getBucketName(), expired.getObjectKey());
    }

    @Test
    void batchSizeOneTreatsNullUpdatedAtAsOldestAndUsesStablePendingTieBreak() {
        properties.setCleanupBatchSize(1);
        MediaAssetEntity pending = pendingAt(NOW.minusSeconds(7200));
        MediaAssetEntity expired = temporaryAt(NOW.minusSeconds(7200));
        pending.setUpdatedAt(null);
        expired.setUpdatedAt(null);
        when(repository.findPendingDeleteCandidates(1)).thenReturn(List.of(pending));
        when(repository.findExpiredTemporaryCandidates(any(), org.mockito.ArgumentMatchers.eq(1)))
                .thenReturn(List.of(expired));
        when(repository.softDeletePending(pending.getId(), OffsetDateTime.ofInstant(NOW, ZoneOffset.UTC)))
                .thenReturn(true);

        assertThat(service.cleanupExpiredTemporary()).isOne();

        verify(storage).delete(pending.getBucketName(), pending.getObjectKey());
        verify(storage, never()).delete(expired.getBucketName(), expired.getObjectKey());
    }

    private static MediaProperties properties() {
        MediaProperties value = new MediaProperties();
        value.setTemporaryRetention(java.time.Duration.ofHours(1));
        value.setCleanupBatchSize(25);
        return value;
    }

    private static MediaAssetEntity temporary() {
        return temporaryAt(NOW.minusSeconds(7200));
    }

    private static MediaAssetEntity temporaryAt(Instant updatedAt) {
        MediaAssetEntity asset = new MediaAssetEntity();
        asset.setId(UUID.randomUUID());
        asset.setBucketName("private-media");
        asset.setObjectKey("temporary/" + asset.getId() + ".webp");
        asset.setStatus("TEMPORARY");
        asset.setUpdatedAt(OffsetDateTime.ofInstant(updatedAt, ZoneOffset.UTC));
        return asset;
    }

    private static MediaAssetEntity pendingAt(Instant updatedAt) {
        MediaAssetEntity asset = temporaryAt(updatedAt);
        asset.setStatus("PENDING_DELETE");
        return asset;
    }
}
