package com.youthmemory.modules.user.repository;

import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import com.youthmemory.modules.user.entity.UserContactEntity;
import com.youthmemory.modules.user.service.ContactType;
import java.time.OffsetDateTime;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.stereotype.Repository;

/**
 * 用户联系方式仓储，集中处理活跃记录、可见性和软删除语义。
 *
 * @author LJD
 */
@Repository
// MyBatis-Plus requires serializable getter references; JDT cannot infer their receiver nullness.
@SuppressWarnings("null")
public class UserContactRepository {

    private final UserContactMapper userContactMapper;

    /**
     * 创建用户联系方式仓储。
     *
     * @param userContactMapper 联系方式 Mapper
     * @author LJD
     */
    public UserContactRepository(UserContactMapper userContactMapper) {
        this.userContactMapper = userContactMapper;
    }

    /**
     * 按用户和类型更新现有活跃记录，不存在时插入新记录。
     *
     * @param contact 待持久化的加密联系方式
     * @author LJD
     */
    public void upsert(UserContactEntity contact) {
        userContactMapper.upsertActive(contact);
    }

    /**
     * 软删除用户未出现在保留集合中的活跃联系方式。
     *
     * @param userId 用户主键
     * @param retainedTypes 保留类型集合
     * @param actorId 操作用户主键
     * @param now 统一操作时间
     * @return 软删除记录数
     * @author LJD
     */
    public int softDeleteTypesExcept(
            UUID userId,
            Collection<ContactType> retainedTypes,
            UUID actorId,
            OffsetDateTime now) {
        var update = Wrappers.lambdaUpdate(UserContactEntity.class)
                .eq(UserContactEntity::getUserId, userId)
                .isNull(UserContactEntity::getDeletedAt)
                .set(UserContactEntity::getDeletedAt, now)
                .set(UserContactEntity::getUpdatedAt, now)
                .set(UserContactEntity::getUpdatedBy, actorId);
        if (retainedTypes != null && !retainedTypes.isEmpty()) {
            update.notIn(UserContactEntity::getContactType, retainedTypes);
        }
        return userContactMapper.update(null, update);
    }

    /**
     * 查询用户全部活跃联系方式。
     *
     * @param userId 用户主键
     * @return 活跃联系方式
     * @author LJD
     */
    public List<UserContactEntity> findActiveByUserId(UUID userId) {
        return userContactMapper.selectList(Wrappers.lambdaQuery(UserContactEntity.class)
                .eq(UserContactEntity::getUserId, userId)
                .isNull(UserContactEntity::getDeletedAt)
                .orderByAsc(UserContactEntity::getContactType));
    }

    /**
     * 查询用户对活跃成员可见的全部未删除联系方式。
     *
     * @param userId 用户主键
     * @return 按类型排序的可见联系方式
     * @author LJD
     */
    public List<UserContactEntity> findVisibleActiveByUserId(UUID userId) {
        return userContactMapper.selectList(Wrappers.lambdaQuery(UserContactEntity.class)
                .eq(UserContactEntity::getUserId, userId)
                .eq(UserContactEntity::getVisibleToActiveUsers, true)
                .isNull(UserContactEntity::getDeletedAt)
                .orderByAsc(UserContactEntity::getContactType));
    }

    /**
     * 批量查询一组用户对活跃成员可见且未软删除的联系方式。
     * 空用户集合直接返回空列表，避免生成非法 {@code IN ()} SQL。
     *
     * @param userIds 当前目录页中的用户主键集合
     * @return 按用户主键、联系方式类型稳定排序的可见联系方式
     * @author LJD
     */
    public List<UserContactEntity> findVisibleActiveByUserIds(Collection<UUID> userIds) {
        if (userIds == null || userIds.isEmpty()) {
            return List.of();
        }
        return userContactMapper.selectList(Wrappers.lambdaQuery(UserContactEntity.class)
                .in(UserContactEntity::getUserId, userIds)
                .eq(UserContactEntity::getVisibleToActiveUsers, true)
                .isNull(UserContactEntity::getDeletedAt)
                .orderByAsc(UserContactEntity::getUserId)
                .orderByAsc(UserContactEntity::getContactType));
    }

    /**
     * 按用户和类型查询活跃联系方式。
     *
     * @param userId 用户主键
     * @param contactType 联系方式类型
     * @return 活跃联系方式
     * @author LJD
     */
    public Optional<UserContactEntity> findActiveByUserIdAndType(UUID userId, ContactType contactType) {
        return Optional.ofNullable(userContactMapper.selectOne(Wrappers.lambdaQuery(UserContactEntity.class)
                .eq(UserContactEntity::getUserId, userId)
                .eq(UserContactEntity::getContactType, contactType)
                .isNull(UserContactEntity::getDeletedAt)
                .last("LIMIT 1")));
    }

    /**
     * 按用户和类型查询对活跃用户可见的活跃联系方式。
     *
     * @param userId 用户主键
     * @param contactType 联系方式类型
     * @return 可见联系方式
     * @author LJD
     */
    public Optional<UserContactEntity> findVisibleActiveByUserIdAndType(UUID userId, ContactType contactType) {
        return Optional.ofNullable(userContactMapper.selectOne(Wrappers.lambdaQuery(UserContactEntity.class)
                .eq(UserContactEntity::getUserId, userId)
                .eq(UserContactEntity::getContactType, contactType)
                .eq(UserContactEntity::getVisibleToActiveUsers, true)
                .isNull(UserContactEntity::getDeletedAt)
                .last("LIMIT 1")));
    }
}
