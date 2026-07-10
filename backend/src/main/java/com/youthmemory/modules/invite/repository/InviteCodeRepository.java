package com.youthmemory.modules.invite.repository;

import com.baomidou.mybatisplus.core.toolkit.Wrappers;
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
        inviteCodeMapper.update(
                null,
                Wrappers.lambdaUpdate(InviteCodeEntity.class)
                        .set(InviteCodeEntity::getDisabled, true)
                        .set(InviteCodeEntity::getDisabledAt, now)
                        .set(InviteCodeEntity::getDisabledBy, adminId)
                        .set(InviteCodeEntity::getUpdatedBy, adminId)
                        .set(InviteCodeEntity::getUpdatedAt, now)
                        .eq(InviteCodeEntity::getId, id)
                        .isNull(InviteCodeEntity::getDeletedAt));
    }
}
