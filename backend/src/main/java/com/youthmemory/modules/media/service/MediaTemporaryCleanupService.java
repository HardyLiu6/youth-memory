package com.youthmemory.modules.media.service;

import com.youthmemory.modules.media.config.MediaProperties;
import com.youthmemory.modules.media.repository.MediaAssetRepository;
import com.youthmemory.modules.media.storage.MediaStorageGateway;
import java.time.Clock;
import java.time.OffsetDateTime;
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
        int cleaned = 0;
        for (var asset : repository.findCleanupCandidates(cutoff, properties.getCleanupBatchSize())) {
            if ("TEMPORARY".equals(asset.getStatus())
                    && !repository.claimTemporaryForDeletion(asset.getId(), cutoff, now)) {
                continue;
            }
            if (!"TEMPORARY".equals(asset.getStatus()) && !"PENDING_DELETE".equals(asset.getStatus())) {
                continue;
            }
            try {
                storage.delete(asset.getBucketName(), asset.getObjectKey());
            } catch (RuntimeException exception) {
                LOGGER.warn("Temporary media object deletion failed; assetId={}", asset.getId());
                continue;
            }
            if (repository.softDeletePending(asset.getId(), now)) {
                cleaned++;
            }
        }
        return cleaned;
    }
}
