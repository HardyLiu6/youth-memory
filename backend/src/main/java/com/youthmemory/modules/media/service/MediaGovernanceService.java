package com.youthmemory.modules.media.service;

import com.youthmemory.common.api.ApiResultCode;
import com.youthmemory.common.api.PageResponse;
import com.youthmemory.common.exception.BusinessException;
import com.youthmemory.modules.media.dto.MediaGovernanceAssetResponse;
import com.youthmemory.modules.media.entity.MediaAssetEntity;
import com.youthmemory.modules.media.repository.MediaAssetRepository;
import java.time.OffsetDateTime;
import java.util.Locale;
import java.util.UUID;
import org.springframework.stereotype.Service;

/**
 * 媒体模块公开治理服务，负责安全投影、分页和状态转换。
 *
 * @author LJD
 */
@Service
public class MediaGovernanceService {
    private static final int DEFAULT_PAGE_SIZE = 20;
    private static final int MAX_PAGE_SIZE = 50;
    private final MediaAssetRepository repository;

    /**
     * 创建媒体治理服务。
     *
     * @param repository 媒体仓储
     * @author LJD
     */
    public MediaGovernanceService(MediaAssetRepository repository) {
        this.repository = repository;
    }

    /**
     * 查询媒体治理安全分页。
     *
     * @param status 状态筛选
     * @param purpose 用途筛选
     * @param page 页码
     * @param pageSize 每页数量
     * @return 安全媒体分页
     * @author LJD
     */
    public PageResponse<MediaGovernanceAssetResponse> list(String status, String purpose, int page, int pageSize) {
        if (page < 1 || pageSize < 1 || pageSize > MAX_PAGE_SIZE) {
            throw new BusinessException(ApiResultCode.BAD_REQUEST, "分页参数不合法");
        }
        String parsedStatus = parseStatus(status);
        String parsedPurpose = parsePurpose(purpose);
        var stored = repository.pageGovernanceAssets(parsedStatus, parsedPurpose, page,
                pageSize == 0 ? DEFAULT_PAGE_SIZE : pageSize);
        return PageResponse.of(stored.getRecords().stream().map(MediaGovernanceService::project).toList(),
                page, pageSize, stored.getTotal());
    }

    /**
     * 条件安排媒体删除。
     *
     * @param assetId 媒体主键
     * @return 仅首次 ACTIVE 到 PENDING_DELETE 转换成功时返回 true
     * @author LJD
     */
    public boolean scheduleDeletion(UUID assetId) {
        return repository.scheduleGovernanceDeletion(assetId, OffsetDateTime.now());
    }

    private static String parseStatus(String value) {
        if (value == null || value.isBlank()) return null;
        try {
            return MediaAssetStatus.valueOf(value.trim().toUpperCase(Locale.ROOT)).name();
        } catch (IllegalArgumentException exception) {
            throw new BusinessException(ApiResultCode.BAD_REQUEST, "媒体状态不支持");
        }
    }

    private static String parsePurpose(String value) {
        if (value == null || value.isBlank()) return null;
        try {
            return MediaPurpose.valueOf(value.trim().toUpperCase(Locale.ROOT)).name();
        } catch (IllegalArgumentException exception) {
            throw new BusinessException(ApiResultCode.BAD_REQUEST, "媒体用途不支持");
        }
    }

    private static MediaGovernanceAssetResponse project(MediaAssetEntity asset) {
        return new MediaGovernanceAssetResponse(asset.getId(), asset.getOwnerId(), asset.getPurpose(),
                asset.getStatus(), asset.getContentType(), asset.getSizeBytes(), asset.getWidth(), asset.getHeight(),
                asset.getCreatedAt(), asset.getUpdatedAt());
    }
}
