package com.youthmemory.modules.media.repository;

import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import com.youthmemory.modules.media.entity.MediaAssetEntity;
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
     * 插入已校验的媒体元数据。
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
}
