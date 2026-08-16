package com.youthmemory.modules.media.repository;

import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.youthmemory.modules.media.entity.MediaAssetEntity;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * 媒体元数据仓储。
 *
 * @author LJD
 */
@Repository
// MyBatis-Plus requires serializable getter references; JDT cannot infer their receiver nullness.
@SuppressWarnings("null")
public class MediaAssetRepository {
    private final MediaAssetMapper mapper;
    /**
     * 创建媒体仓储。
     *
     * @param mapper 媒体 Mapper
     * @author LJD
     */
    public MediaAssetRepository(MediaAssetMapper mapper) {
        this.mapper = mapper;
    }

    /**
     * 在独立事务中插入已校验的 TEMPORARY 媒体元数据。
     * 外层头像绑定事务回滚时保留该记录，供临时媒体清理任务回收已写入的私有对象。
     *
     * @param asset 媒体实体
     * @return 已插入实体
     * @author LJD
     */
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public MediaAssetEntity insert(MediaAssetEntity asset) {
        mapper.insert(asset);
        return asset;
    }

    /**
     * 将指定的 TEMPORARY 媒体条件更新为 ACTIVE。
     *
     * @param id 媒体资源主键
     * @return 仅当未删除的 TEMPORARY 记录成功激活时返回 true
     * @author LJD
     */
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public boolean activateTemporary(UUID id) {
        return mapper.update(null, Wrappers.lambdaUpdate(MediaAssetEntity.class)
                .set(MediaAssetEntity::getStatus, "ACTIVE")
                .eq(MediaAssetEntity::getId, id)
                .eq(MediaAssetEntity::getStatus, "TEMPORARY")
                .isNull(MediaAssetEntity::getDeletedAt)) == 1;
    }

    /**
     * 将所有者名下的 ACTIVE 媒体条件更新为等待删除。
     *
     * @param ownerId 媒体所有者主键
     * @param assetId 媒体资源主键
     * @param requestedAt 请求删除时间
     * @return 状态成功转换或资源已等待清理时返回 true
     * @author LJD
     */
    @Transactional(propagation = Propagation.REQUIRED)
    public boolean scheduleDeletion(UUID ownerId, UUID assetId, OffsetDateTime requestedAt) {
        int updated = mapper.update(null, Wrappers.lambdaUpdate(MediaAssetEntity.class)
                .set(MediaAssetEntity::getStatus, "PENDING_DELETE")
                .set(MediaAssetEntity::getUpdatedAt, requestedAt)
                .eq(MediaAssetEntity::getId, assetId)
                .eq(MediaAssetEntity::getOwnerId, ownerId)
                .eq(MediaAssetEntity::getStatus, "ACTIVE")
                .isNull(MediaAssetEntity::getDeletedAt));
        if (updated == 1) {
            return true;
        }
        return mapper.selectCount(Wrappers.lambdaQuery(MediaAssetEntity.class)
                .eq(MediaAssetEntity::getId, assetId)
                .eq(MediaAssetEntity::getOwnerId, ownerId)
                .eq(MediaAssetEntity::getStatus, "PENDING_DELETE")) > 0;
    }

    /**
     * 在调用方事务内将所有者名下全部 ACTIVE 媒体转为等待删除。
     *
     * @param ownerId 媒体所有者主键
     * @param requestedAt 请求删除时间
     * @return 完成状态转换的媒体数量
     * @author LJD
     */
    @Transactional(propagation = Propagation.REQUIRED)
    public int scheduleOwnerMediaDeletion(UUID ownerId, OffsetDateTime requestedAt) {
        return mapper.update(null, Wrappers.lambdaUpdate(MediaAssetEntity.class)
                .set(MediaAssetEntity::getStatus, "PENDING_DELETE")
                .set(MediaAssetEntity::getUpdatedAt, requestedAt)
                .eq(MediaAssetEntity::getOwnerId, ownerId)
                .eq(MediaAssetEntity::getStatus, "ACTIVE")
                .isNull(MediaAssetEntity::getDeletedAt));
    }

    /**
     * 在调用方事务内将所有者名下的 TEMPORARY 头像条件激活。
     *
     * @param ownerId 媒体所有者主键
     * @param assetId 媒体资源主键
     * @return 仅当资源属于所有者、用途为 AVATAR 且仍为 TEMPORARY 时返回 true
     * @author LJD
     */
    @Transactional(propagation = Propagation.REQUIRED)
    public boolean activateStagedAvatar(UUID ownerId, UUID assetId) {
        return mapper.update(null, Wrappers.lambdaUpdate(MediaAssetEntity.class)
                .set(MediaAssetEntity::getStatus, "ACTIVE")
                .eq(MediaAssetEntity::getId, assetId)
                .eq(MediaAssetEntity::getOwnerId, ownerId)
                .eq(MediaAssetEntity::getPurpose, "AVATAR")
                .eq(MediaAssetEntity::getStatus, "TEMPORARY")
                .isNull(MediaAssetEntity::getDeletedAt)) == 1;
    }

    /**
     * 在调用方事务内将所有者名下的 TEMPORARY 名片背景条件激活。
     *
     * @param ownerId 媒体所有者主键
     * @param assetId 媒体资源主键
     * @return 仅当资源属于所有者、用途为 PROFILE_CARD_BACKGROUND 且仍为 TEMPORARY 时返回 true
     * @author LJD
     */
    @Transactional(propagation = Propagation.REQUIRED)
    public boolean activateStagedCardBackground(UUID ownerId, UUID assetId) {
        return mapper.update(null, Wrappers.lambdaUpdate(MediaAssetEntity.class)
                .set(MediaAssetEntity::getStatus, "ACTIVE")
                .eq(MediaAssetEntity::getId, assetId)
                .eq(MediaAssetEntity::getOwnerId, ownerId)
                .eq(MediaAssetEntity::getPurpose, "PROFILE_CARD_BACKGROUND")
                .eq(MediaAssetEntity::getStatus, "TEMPORARY")
                .isNull(MediaAssetEntity::getDeletedAt)) == 1;
    }

    /**
     * 查询一批超过保留阈值的临时媒体。
     *
     * @param cutoff 过期时间上界
     * @param limit 最大返回数量
     * @return 按更新时间升序排列的临时媒体
     * @author LJD
     */
    public List<MediaAssetEntity> findExpiredTemporaryCandidates(OffsetDateTime cutoff, int limit) {
        return mapper.selectList(Wrappers.lambdaQuery(MediaAssetEntity.class)
                .isNull(MediaAssetEntity::getDeletedAt)
                .eq(MediaAssetEntity::getStatus, "TEMPORARY")
                .lt(MediaAssetEntity::getUpdatedAt, cutoff)
                .orderByAsc(MediaAssetEntity::getUpdatedAt)
                .last("LIMIT " + clampLimit(limit)));
    }

    /**
     * 查询一批等待重试删除的媒体。
     *
     * @param limit 最大返回数量
     * @return 按上次删除尝试时间升序排列的媒体
     * @author LJD
     */
    public List<MediaAssetEntity> findPendingDeleteCandidates(int limit) {
        return mapper.selectList(Wrappers.lambdaQuery(MediaAssetEntity.class)
                .isNull(MediaAssetEntity::getDeletedAt)
                .eq(MediaAssetEntity::getStatus, "PENDING_DELETE")
                .orderByAsc(MediaAssetEntity::getUpdatedAt)
                .last("LIMIT " + clampLimit(limit)));
    }

    /**
     * 原子抢占过期临时媒体，阻止其在对象删除期间被激活。
     *
     * @param id 媒体资源主键
     * @param cutoff 过期时间上界
     * @param claimedAt 抢占时间
     * @return 仅当仍为过期 TEMPORARY 时返回 true
     * @author LJD
     */
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public boolean claimTemporaryForDeletion(UUID id, OffsetDateTime cutoff, OffsetDateTime claimedAt) {
        return mapper.update(null, Wrappers.lambdaUpdate(MediaAssetEntity.class)
                .set(MediaAssetEntity::getStatus, "PENDING_DELETE")
                .set(MediaAssetEntity::getUpdatedAt, claimedAt)
                .eq(MediaAssetEntity::getId, id)
                .eq(MediaAssetEntity::getStatus, "TEMPORARY")
                .lt(MediaAssetEntity::getUpdatedAt, cutoff)
                .isNull(MediaAssetEntity::getDeletedAt)) == 1;
    }

    /**
     * 对对象已删除且处于 PENDING_DELETE 的元数据执行条件软删除。
     *
     * @param id 媒体资源主键
     * @param deletedAt 删除时间
     * @return 条件更新是否成功
     * @author LJD
     */
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public boolean softDeletePending(UUID id, OffsetDateTime deletedAt) {
        return mapper.update(null, Wrappers.lambdaUpdate(MediaAssetEntity.class)
                .set(MediaAssetEntity::getStatus, "DELETED")
                .set(MediaAssetEntity::getDeletedAt, deletedAt)
                .eq(MediaAssetEntity::getId, id)
                .eq(MediaAssetEntity::getStatus, "PENDING_DELETE")
                .isNull(MediaAssetEntity::getDeletedAt)) == 1;
    }

    /**
     * 刷新删除失败媒体的上次尝试时间，使重试候选可以轮转。
     *
     * @param id 媒体资源主键
     * @param attemptedAt 本次尝试时间
     * @return 仅当资源仍等待删除时返回 true
     * @author LJD
     */
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public boolean refreshPendingDeleteAttempt(UUID id, OffsetDateTime attemptedAt) {
        return mapper.update(null, Wrappers.lambdaUpdate(MediaAssetEntity.class)
                .set(MediaAssetEntity::getUpdatedAt, attemptedAt)
                .eq(MediaAssetEntity::getId, id)
                .eq(MediaAssetEntity::getStatus, "PENDING_DELETE")
                .isNull(MediaAssetEntity::getDeletedAt)) == 1;
    }

    /**
     * 按主键查询未删除且 ACTIVE 的媒体。
     *
     * @param id 媒体资源主键
     * @return ACTIVE 媒体实体
     * @author LJD
     */
    public Optional<MediaAssetEntity> findActiveById(UUID id) {
        return Optional.ofNullable(mapper.selectOne(Wrappers.lambdaQuery(MediaAssetEntity.class)
                .eq(MediaAssetEntity::getId, id).eq(MediaAssetEntity::getStatus, "ACTIVE")
                .isNull(MediaAssetEntity::getDeletedAt).last("LIMIT 1")));
    }

    /**
     * 在调用方事务内共享锁定未删除 ACTIVE 媒体，使链接签发与撤销线性化。
     *
     * @param id 媒体资源主键
     * @return 持锁的 ACTIVE 媒体实体
     * @author LJD
     */
    public Optional<MediaAssetEntity> findActiveByIdForShare(UUID id) {
        return Optional.ofNullable(mapper.selectOne(Wrappers.lambdaQuery(MediaAssetEntity.class)
                .eq(MediaAssetEntity::getId, id).eq(MediaAssetEntity::getStatus, "ACTIVE")
                .isNull(MediaAssetEntity::getDeletedAt).last("LIMIT 1 FOR SHARE")));
    }

    /**
     * 分页查询未软删除媒体，使用更新时间和主键保证稳定排序。
     *
     * @param status 生命周期状态筛选
     * @param purpose 用途筛选
     * @param page 页码
     * @param pageSize 每页数量
     * @return 媒体实体分页
     * @author LJD
     */
    public Page<MediaAssetEntity> pageGovernanceAssets(String status, String purpose, int page, int pageSize) {
        var query = Wrappers.lambdaQuery(MediaAssetEntity.class)
                .isNull(MediaAssetEntity::getDeletedAt)
                .eq(status != null, MediaAssetEntity::getStatus, status)
                .eq(purpose != null, MediaAssetEntity::getPurpose, purpose)
                .orderByDesc(MediaAssetEntity::getUpdatedAt)
                .orderByDesc(MediaAssetEntity::getId);
        return mapper.selectPage(new Page<>(page, pageSize), query);
    }

    /**
     * 将未删除 ACTIVE 媒体原子转换为 PENDING_DELETE。
     *
     * @param assetId 媒体主键
     * @param requestedAt 转换时间
     * @return 仅首次成功转换时返回 true
     * @author LJD
     */
    @Transactional(propagation = Propagation.REQUIRED)
    public boolean scheduleGovernanceDeletion(UUID assetId, OffsetDateTime requestedAt) {
        return mapper.update(null, Wrappers.lambdaUpdate(MediaAssetEntity.class)
                .set(MediaAssetEntity::getStatus, "PENDING_DELETE")
                .set(MediaAssetEntity::getUpdatedAt, requestedAt)
                .eq(MediaAssetEntity::getId, assetId)
                .eq(MediaAssetEntity::getStatus, "ACTIVE")
                .isNull(MediaAssetEntity::getDeletedAt)) == 1;
    }

    private static int clampLimit(int limit) {
        return Math.max(1, Math.min(1000, limit));
    }
}
