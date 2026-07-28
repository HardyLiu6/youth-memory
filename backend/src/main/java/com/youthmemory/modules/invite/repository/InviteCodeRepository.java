package com.youthmemory.modules.invite.repository;

import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.youthmemory.modules.invite.entity.InviteCodeEntity;
import java.time.OffsetDateTime;
import java.util.Optional;
import java.util.UUID;
import org.springframework.stereotype.Repository;

/**
 * 邀请码仓储，封装邀请码哈希查询、条件消费和后台禁用持久化逻辑。
 *
 * @author LJD
 */
@Repository
// MyBatis-Plus requires serializable getter references; JDT cannot infer their receiver nullness.
@SuppressWarnings("null")
public class InviteCodeRepository {

    private final InviteCodeMapper inviteCodeMapper;

    /**
     * 创建邀请码仓储。
     *
     * @param inviteCodeMapper 邀请码 Mapper
     * @author LJD
     */
    public InviteCodeRepository(InviteCodeMapper inviteCodeMapper) {
        this.inviteCodeMapper = inviteCodeMapper;
    }

    /**
     * 插入邀请码实体。
     *
     * @param inviteCode 邀请码实体，调用方必须只传入哈希值
     * @author LJD
     */
    public void insert(InviteCodeEntity inviteCode) {
        inviteCodeMapper.insert(inviteCode);
    }

    /**
     * 条件消费可用邀请码，失败时不暴露具体不可用原因。
     *
     * @param codeHash 邀请码哈希值
     * @param now 当前时间
     * @return 是否成功消费
     * @author LJD
     */
    public boolean consumeUsableCode(String codeHash, OffsetDateTime now) {
        int updatedRows = inviteCodeMapper.update(
                null,
                Wrappers.lambdaUpdate(InviteCodeEntity.class)
                        .setSql("used_count = used_count + 1")
                        .set(InviteCodeEntity::getUpdatedAt, now)
                        .eq(InviteCodeEntity::getCodeHash, codeHash)
                        .eq(InviteCodeEntity::getDisabled, false)
                        .isNull(InviteCodeEntity::getDeletedAt)
                        .and(wrapper -> wrapper
                                .isNull(InviteCodeEntity::getExpiresAt)
                                .or()
                                .gt(InviteCodeEntity::getExpiresAt, now))
                        .apply("used_count < max_uses"));
        return updatedRows == 1;
    }

    /**
     * 按邀请码哈希查询未软删除的邀请码。
     *
     * @param codeHash 邀请码哈希值
     * @return 邀请码实体
     * @author LJD
     */
    public Optional<InviteCodeEntity> findByHash(String codeHash) {
        InviteCodeEntity inviteCode = inviteCodeMapper.selectOne(
                Wrappers.lambdaQuery(InviteCodeEntity.class)
                        .eq(InviteCodeEntity::getCodeHash, codeHash)
                        .isNull(InviteCodeEntity::getDeletedAt)
                        .last("LIMIT 1"));
        return Optional.ofNullable(inviteCode);
    }

    /**
     * 禁用未软删除的邀请码，并记录禁用操作者。
     *
     * @param id 邀请码主键
     * @param adminId 管理员主键
     * @param now 当前时间
     * @author LJD
     */
    public void disable(UUID id, UUID adminId, OffsetDateTime now) {
        disableIfEnabled(id, adminId, now);
    }

    /**
     * 仅当邀请码仍启用时执行禁用，供治理层识别陈旧或重复写入。
     *
     * @param id 邀请码主键
     * @param adminId 管理员主键
     * @param now 当前时间
     * @return 成功完成状态迁移返回 true
     * @author LJD
     */
    public boolean disableIfEnabled(UUID id, UUID adminId, OffsetDateTime now) {
        int updatedRows = inviteCodeMapper.update(
                null,
                Wrappers.lambdaUpdate(InviteCodeEntity.class)
                        .set(InviteCodeEntity::getDisabled, true)
                        .set(InviteCodeEntity::getDisabledAt, now)
                        .set(InviteCodeEntity::getDisabledBy, adminId)
                        .set(InviteCodeEntity::getUpdatedBy, adminId)
                        .set(InviteCodeEntity::getUpdatedAt, now)
                        .eq(InviteCodeEntity::getId, id)
                        .eq(InviteCodeEntity::getDisabled, false)
                        .isNull(InviteCodeEntity::getDeletedAt));
        return updatedRows == 1;
    }

    /**
     * 分页查询邀请码，按创建时间和主键倒序提供稳定排序。
     *
     * @param disabled 禁用状态筛选，为空时查询全部
     * @param page 页码
     * @param pageSize 每页数量
     * @return 邀请码实体分页
     * @author LJD
     */
    public Page<InviteCodeEntity> page(Boolean disabled, int page, int pageSize) {
        var query = Wrappers.lambdaQuery(InviteCodeEntity.class)
                .isNull(InviteCodeEntity::getDeletedAt)
                .orderByDesc(InviteCodeEntity::getCreatedAt)
                .orderByDesc(InviteCodeEntity::getId);
        if (disabled != null) {
            query.eq(InviteCodeEntity::getDisabled, disabled);
        }
        return inviteCodeMapper.selectPage(new Page<>(page, pageSize), query);
    }
}
