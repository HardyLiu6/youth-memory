package com.youthmemory.modules.media.service;

import com.youthmemory.common.api.ApiResultCode;
import com.youthmemory.common.exception.BusinessException;
import com.youthmemory.common.security.CurrentUserService;
import com.youthmemory.modules.media.config.MediaProperties;
import com.youthmemory.modules.media.dto.MediaAccessUrlResponse;
import com.youthmemory.modules.media.dto.MediaUploadResponse;
import com.youthmemory.modules.media.entity.MediaAssetEntity;
import com.youthmemory.modules.media.repository.MediaAssetRepository;
import com.youthmemory.modules.media.storage.MediaStorageGateway;
import java.time.OffsetDateTime;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 媒体上传、元数据持久化与短时访问授权应用服务。
 *
 * @author LJD
 */
@Service
public class MediaService {
    private static final Set<String> SAFE_EXTENSIONS = Set.of("jpg", "jpeg", "png", "webp");

    private final CurrentUserService currentUsers;
    private final MediaImageProcessor processor;
    private final MediaStorageGateway storage;
    private final MediaAssetRepository repository;
    private final MediaAccessPolicy accessPolicy;
    private final MediaProperties properties;

    /**
     * 创建媒体应用服务。
     *
     * @param currentUsers 当前用户状态校验服务
     * @param processor 图片安全处理器
     * @param storage 私有对象存储网关
     * @param repository 媒体元数据仓储
     * @param accessPolicy 媒体访问策略
     * @param properties 媒体配置
     * @author LJD
     */
    public MediaService(CurrentUserService currentUsers, MediaImageProcessor processor, MediaStorageGateway storage,
            MediaAssetRepository repository, MediaAccessPolicy accessPolicy, MediaProperties properties) {
        this.currentUsers = currentUsers;
        this.processor = processor;
        this.storage = storage;
        this.repository = repository;
        this.accessPolicy = accessPolicy;
        this.properties = properties;
    }

    /**
     * 校验、净化并保存 ACTIVE 媒体。
     *
     * @param userId 上传者用户主键
     * @param purpose 媒体用途
     * @param bytes 原始文件内容
     * @param originalFilename 原文件名，仅作为不可信请求元数据接收，不参与对象 Key 生成
     * @param claimedContentType 客户端声明的 MIME 类型，必须与真实图片格式一致
     * @return 安全的媒体上传响应
     * @author LJD
     */
    public MediaUploadResponse upload(UUID userId, MediaPurpose purpose, byte[] bytes,
            String originalFilename, String claimedContentType) {
        if (purpose == MediaPurpose.PROFILE_CARD_BACKGROUND) {
            throw new BusinessException(ApiResultCode.BAD_REQUEST, "名片背景必须通过专用绑定接口上传");
        }
        StagedMedia staged = stage(userId, purpose, bytes, originalFilename, claimedContentType);
        if (!repository.activateTemporary(staged.response().id())) {
            try {
                storage.delete(staged.bucket(), staged.objectKey());
            } catch (RuntimeException ignored) {
                // TEMPORARY 元数据保留 bucket/object key，供后续对账与清理。
            }
            throw new BusinessException(ApiResultCode.INTERNAL_ERROR, "媒体状态更新失败");
        }
        return staged.response();
    }

    /**
     * 安全处理并暂存当前 ACTIVE 用户头像，不提前激活媒体。
     *
     * @param ownerId 媒体所有者主键
     * @param bytes 原始图片内容
     * @param originalFilename 原始文件名
     * @param claimedContentType 客户端声明的 MIME 类型
     * @return 不含对象定位信息的 TEMPORARY 媒体响应
     * @author LJD
     */
    public MediaUploadResponse stageTemporaryAvatar(UUID ownerId, byte[] bytes,
            String originalFilename, String claimedContentType) {
        return stage(ownerId, MediaPurpose.AVATAR, bytes, originalFilename, claimedContentType).response();
    }

    /**
     * 在调用方事务内条件激活所有者名下已暂存头像。
     *
     * @param ownerId 媒体所有者主键
     * @param assetId 暂存头像资源主键
     * @author LJD
     */
    public void activateStagedAvatar(UUID ownerId, UUID assetId) {
        if (!repository.activateStagedAvatar(ownerId, assetId)) {
            throw new BusinessException(ApiResultCode.INTERNAL_ERROR, "头像媒体激活失败");
        }
    }

    /**
     * 安全处理并暂存当前 ACTIVE 用户的名片背景，不提前激活媒体。
     *
     * @param ownerId 媒体所有者主键
     * @param bytes 原始图片内容
     * @param originalFilename 原始文件名
     * @param claimedContentType 客户端声明的 MIME 类型
     * @return 不含对象定位信息的 TEMPORARY 媒体响应
     * @author LJD
     */
    public MediaUploadResponse stageTemporaryCardBackground(UUID ownerId, byte[] bytes,
            String originalFilename, String claimedContentType) {
        return stage(ownerId, MediaPurpose.PROFILE_CARD_BACKGROUND,
                bytes, originalFilename, claimedContentType).response();
    }

    /**
     * 在调用方事务内条件激活所有者名下已暂存的名片背景。
     *
     * @param ownerId 媒体所有者主键
     * @param assetId 暂存名片背景资源主键
     * @author LJD
     */
    public void activateStagedCardBackground(UUID ownerId, UUID assetId) {
        if (!repository.activateStagedCardBackground(ownerId, assetId)) {
            throw new BusinessException(ApiResultCode.INTERNAL_ERROR, "名片背景媒体激活失败");
        }
    }

    private static String requireSafeOriginalFilename(String originalFilename) {
        if (originalFilename == null || originalFilename.indexOf('/') >= 0 || originalFilename.indexOf('\\') >= 0
                || originalFilename.chars().anyMatch(Character::isISOControl)) {
            throw unsupportedExtension();
        }
        int dot = originalFilename.lastIndexOf('.');
        if (dot <= 0 || dot == originalFilename.length() - 1) throw unsupportedExtension();
        String extension = originalFilename.substring(dot + 1).toLowerCase(Locale.ROOT);
        if (!SAFE_EXTENSIONS.contains(extension)) throw unsupportedExtension();
        return extension;
    }

    private static BusinessException unsupportedExtension() {
        return new BusinessException(ApiResultCode.BAD_REQUEST, "仅支持 JPG、JPEG、PNG 或 WebP 文件扩展名");
    }
    /**
     * 为所有者或满足业务可见性的查看者生成短时访问链接。
     *
     * @param viewerId 查看者用户主键
     * @param assetId 媒体资源主键
     * @return 不超过五分钟的预签名链接
     * @author LJD
     */
    @Transactional
    public MediaAccessUrlResponse createAccessUrl(UUID viewerId, UUID assetId) {
        currentUsers.requireActive(viewerId);
        MediaAssetEntity asset = repository.findActiveById(assetId)
                .orElseThrow(() -> new BusinessException(ApiResultCode.NOT_FOUND));
        if (!accessPolicy.canAccess(viewerId, asset)) {
            throw new BusinessException(ApiResultCode.NOT_FOUND);
        }
        var ttl = properties.getAccessUrlTtl();
        if (ttl.isNegative() || ttl.isZero() || ttl.compareTo(java.time.Duration.ofMinutes(5)) > 0) {
            throw new BusinessException(ApiResultCode.INTERNAL_ERROR, "媒体访问配置无效");
        }
        MediaAssetEntity lockedAsset = repository.findActiveByIdForShare(assetId)
                .filter(current -> asset.getOwnerId().equals(current.getOwnerId()))
                .filter(current -> asset.getPurpose().equals(current.getPurpose()))
                .orElseThrow(() -> new BusinessException(ApiResultCode.NOT_FOUND));
        return new MediaAccessUrlResponse(
                storage.presignGet(lockedAsset.getBucketName(), lockedAsset.getObjectKey(), ttl).toString(),
                ttl.toSeconds());
    }

    /**
     * 将所有者名下媒体安全送入异步删除流程，不暴露对象存储定位信息。
     *
     * @param ownerId 媒体所有者主键
     * @param assetId 媒体资源主键
     * @author LJD
     */
    public void scheduleDeletion(UUID ownerId, UUID assetId) {
        if (!repository.scheduleDeletion(ownerId, assetId, OffsetDateTime.now())) {
            throw new BusinessException(ApiResultCode.NOT_FOUND);
        }
    }

    /**
     * 在账号删除事务内将所有者名下全部 ACTIVE 媒体转为等待删除。
     *
     * @param ownerId 媒体所有者主键
     * @param requestedAt 账号删除申请时间
     * @author LJD
     */
    public void scheduleOwnerMediaDeletion(UUID ownerId, OffsetDateTime requestedAt) {
        repository.scheduleOwnerMediaDeletion(ownerId, requestedAt);
    }

    private StagedMedia stage(UUID userId, MediaPurpose purpose, byte[] bytes,
            String originalFilename, String claimedContentType) {
        currentUsers.requireActive(userId);
        String originalExtension = requireSafeOriginalFilename(originalFilename);
        MediaImageProcessor.ProcessedImage image = processor.process(bytes, claimedContentType, purpose);
        if (!extensionMatches(originalExtension, image.extension())) {
            throw new BusinessException(ApiResultCode.BAD_REQUEST, "图片文件扩展名与真实格式不一致");
        }
        UUID id = UUID.randomUUID();
        String bucket = switch (purpose) {
            case AVATAR -> properties.getAvatarBucket();
            case SITE_IMAGE -> properties.getSiteImageBucket();
            case PROFILE_CARD_BACKGROUND -> properties.getCardBackgroundBucket();
        };
        String prefix = switch (purpose) {
            case AVATAR -> "avatars/";
            case SITE_IMAGE -> "site/";
            case PROFILE_CARD_BACKGROUND -> "card-backgrounds/";
        };
        String objectKey = prefix + UUID.randomUUID() + "." + image.extension();
        repository.insert(entity(id, userId, bucket, objectKey, purpose, image));
        storage.put(bucket, objectKey, image.bytes(), image.contentType());
        return new StagedMedia(
                new MediaUploadResponse(id, purpose, image.contentType(), image.bytes().length,
                        image.width(), image.height()),
                bucket,
                objectKey);
    }

    private static boolean extensionMatches(String originalExtension, String detectedExtension) {
        if ("jpg".equals(detectedExtension)) {
            return "jpg".equals(originalExtension) || "jpeg".equals(originalExtension);
        }
        return detectedExtension.equals(originalExtension);
    }

    private record StagedMedia(MediaUploadResponse response, String bucket, String objectKey) {
    }

    private static MediaAssetEntity entity(UUID id, UUID ownerId, String bucket, String objectKey,
            MediaPurpose purpose, MediaImageProcessor.ProcessedImage image) {
        MediaAssetEntity asset = new MediaAssetEntity();
        OffsetDateTime now = OffsetDateTime.now();
        asset.setId(id);
        asset.setOwnerId(ownerId);
        asset.setBucketName(bucket);
        asset.setObjectKey(objectKey);
        asset.setContentType(image.contentType());
        asset.setSizeBytes((long) image.bytes().length);
        asset.setWidth(image.width());
        asset.setHeight(image.height());
        asset.setSha256(image.sha256());
        asset.setPurpose(purpose.name());
        asset.setStatus("TEMPORARY");
        asset.setCreatedAt(now);
        asset.setUpdatedAt(now);
        asset.setCreatedBy(ownerId);
        asset.setUpdatedBy(ownerId);
        asset.setVersion(0);
        return asset;
    }
}
