package com.youthmemory.modules.media.service;

import com.youthmemory.modules.media.config.MediaProperties;
import com.youthmemory.modules.media.entity.MediaAssetEntity;
import com.youthmemory.modules.media.repository.MediaAssetRepository;
import com.youthmemory.modules.media.storage.MediaStorageGateway;
import java.time.Clock;
import java.time.OffsetDateTime;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

/**
 * 清理超过保留期限且未激活的临时媒体。
 *
 * @author LJD
 */
@Service
public class MediaTemporaryCleanupService {
    private static final Logger LOGGER = LoggerFactory.getLogger(MediaTemporaryCleanupService.class);
    private final MediaAssetRepository repository;
    private final MediaStorageGateway storage;
    private final MediaProperties properties;
    private final Clock clock;

    /**
     * 创建临时媒体清理服务。
     *
     * @param repository 媒体元数据仓储
     * @param storage 私有对象存储网关
     * @param properties 媒体配置
     * @param clock 应用时钟
     * @author LJD
     */
    public MediaTemporaryCleanupService(MediaAssetRepository repository, MediaStorageGateway storage,
            MediaProperties properties, Clock clock) {
        this.repository = repository;
        this.storage = storage;
        this.properties = properties;
        this.clock = clock;
    }

    /**
     * 清理一个有上限的过期临时媒体批次。
     *
     * @return 成功完成对象与元数据清理的数量
     * @author LJD
     */
    @Scheduled(
            fixedDelayString = "${app.media.cleanup-interval:15m}",
            initialDelayString = "${app.media.cleanup-initial-delay:15m}")
    public int cleanupExpiredTemporary() {
        OffsetDateTime now = OffsetDateTime.now(clock);
        OffsetDateTime cutoff = now.minus(properties.getTemporaryRetention());
        int batchSize = properties.getCleanupBatchSize();
        if (batchSize == 1) {
            return cleanupOldestCandidate(cutoff, now);
        }
        int temporaryQuota = (batchSize + 1) / 2;
        int pendingQuota = batchSize - temporaryQuota;
        List<MediaAssetEntity> temporaryCandidates =
                repository.findExpiredTemporaryCandidates(cutoff, temporaryQuota);
        List<MediaAssetEntity> pendingCandidates = repository.findPendingDeleteCandidates(pendingQuota);
        return cleanupExpiredTemporaryCandidates(temporaryCandidates, cutoff, now)
                + cleanupPendingDeleteCandidates(pendingCandidates, now);
    }

    private int cleanupOldestCandidate(OffsetDateTime cutoff, OffsetDateTime now) {
        List<MediaAssetEntity> temporaryCandidates = repository.findExpiredTemporaryCandidates(cutoff, 1);
        List<MediaAssetEntity> pendingCandidates = repository.findPendingDeleteCandidates(1);
        MediaAssetEntity temporary = firstOrNull(temporaryCandidates);
        MediaAssetEntity pending = firstOrNull(pendingCandidates);
        if (pending != null && (temporary == null || isOlderOrSame(pending, temporary))) {
            return cleanupPendingDeleteCandidates(List.of(pending), now);
        }
        if (temporary != null) {
            return cleanupExpiredTemporaryCandidates(List.of(temporary), cutoff, now);
        }
        return 0;
    }

    private int cleanupExpiredTemporaryCandidates(List<MediaAssetEntity> candidates,
            OffsetDateTime cutoff, OffsetDateTime now) {
        int cleaned = 0;
        for (var asset : candidates) {
            if (!"TEMPORARY".equals(asset.getStatus())
                    || !repository.claimTemporaryForDeletion(asset.getId(), cutoff, now)) {
                continue;
            }
            if (deletePendingAsset(asset, now)) {
                cleaned++;
            }
        }
        return cleaned;
    }

    private int cleanupPendingDeleteCandidates(List<MediaAssetEntity> candidates, OffsetDateTime now) {
        int cleaned = 0;
        for (var asset : candidates) {
            if (!"PENDING_DELETE".equals(asset.getStatus())) {
                continue;
            }
            if (deletePendingAsset(asset, now)) {
                cleaned++;
            }
        }
        return cleaned;
    }

    private boolean deletePendingAsset(MediaAssetEntity asset, OffsetDateTime now) {
        try {
            storage.delete(asset.getBucketName(), asset.getObjectKey());
        } catch (RuntimeException exception) {
            repository.refreshPendingDeleteAttempt(asset.getId(), now);
            LOGGER.warn("Temporary media object deletion failed; assetId={}", asset.getId());
            return false;
        }
        return repository.softDeletePending(asset.getId(), now);
    }

    private static MediaAssetEntity firstOrNull(List<MediaAssetEntity> candidates) {
        return candidates.isEmpty() ? null : candidates.getFirst();
    }

    private static boolean isOlderOrSame(MediaAssetEntity first, MediaAssetEntity second) {
        if (first.getUpdatedAt() == null) {
            return true;
        }
        return second.getUpdatedAt() != null && !first.getUpdatedAt().isAfter(second.getUpdatedAt());
    }
}
