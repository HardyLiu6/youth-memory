package com.youthmemory.modules.invite.entity;

import com.baomidou.mybatisplus.annotation.TableName;
import com.youthmemory.common.persistence.BaseEntity;
import java.time.OffsetDateTime;
import java.util.UUID;

/**
 * 邀请码实体，对应数据库 {@code invite_codes} 表，只保存邀请码哈希和治理状态。
 *
 * @author LJD
 */
@TableName("invite_codes")
public class InviteCodeEntity extends BaseEntity {

    /** 邀请码 HMAC-SHA256 哈希值，不保存明文。 */
    private String codeHash;

    /** 邀请码哈希算法。 */
    private String hashAlgorithm;

    /** 最大可使用次数。 */
    private Integer maxUses;

    /** 已使用次数。 */
    private Integer usedCount;

    /** 过期时间，为空表示不过期。 */
    private OffsetDateTime expiresAt;

    /** 是否已被后台禁用。 */
    private Boolean disabled;

    /** 禁用时间。 */
    private OffsetDateTime disabledAt;

    /** 禁用操作者用户 ID。 */
    private UUID disabledBy;

    /** 内部备注，不得包含邀请码明文。 */
    private String note;

    /**
     * 创建空邀请码实体，供 MyBatis-Plus 映射和仓储测试使用。
     *
     * @author LJD
     */
    public InviteCodeEntity() {
    }

    /**
     * 获取邀请码哈希值。
     *
     * @return 邀请码哈希值
     */
    public String getCodeHash() {
        return codeHash;
    }

    /**
     * 设置邀请码哈希值。
     *
     * @param codeHash 邀请码哈希值
     */
    public void setCodeHash(String codeHash) {
        this.codeHash = codeHash;
    }

    /**
     * 获取邀请码哈希算法。
     *
     * @return 邀请码哈希算法
     */
    public String getHashAlgorithm() {
        return hashAlgorithm;
    }

    /**
     * 设置邀请码哈希算法。
     *
     * @param hashAlgorithm 邀请码哈希算法
     */
    public void setHashAlgorithm(String hashAlgorithm) {
        this.hashAlgorithm = hashAlgorithm;
    }

    /**
     * 获取最大可使用次数。
     *
     * @return 最大可使用次数
     */
    public Integer getMaxUses() {
        return maxUses;
    }

    /**
     * 设置最大可使用次数。
     *
     * @param maxUses 最大可使用次数
     */
    public void setMaxUses(Integer maxUses) {
        this.maxUses = maxUses;
    }

    /**
     * 获取已使用次数。
     *
     * @return 已使用次数
     */
    public Integer getUsedCount() {
        return usedCount;
    }

    /**
     * 设置已使用次数。
     *
     * @param usedCount 已使用次数
     */
    public void setUsedCount(Integer usedCount) {
        this.usedCount = usedCount;
    }

    /**
     * 获取过期时间。
     *
     * @return 过期时间
     */
    public OffsetDateTime getExpiresAt() {
        return expiresAt;
    }

    /**
     * 设置过期时间。
     *
     * @param expiresAt 过期时间
     */
    public void setExpiresAt(OffsetDateTime expiresAt) {
        this.expiresAt = expiresAt;
    }

    /**
     * 获取是否已禁用。
     *
     * @return 是否已禁用
     */
    public Boolean getDisabled() {
        return disabled;
    }

    /**
     * 设置是否已禁用。
     *
     * @param disabled 是否已禁用
     */
    public void setDisabled(Boolean disabled) {
        this.disabled = disabled;
    }

    /**
     * 获取禁用时间。
     *
     * @return 禁用时间
     */
    public OffsetDateTime getDisabledAt() {
        return disabledAt;
    }

    /**
     * 设置禁用时间。
     *
     * @param disabledAt 禁用时间
     */
    public void setDisabledAt(OffsetDateTime disabledAt) {
        this.disabledAt = disabledAt;
    }

    /**
     * 获取禁用操作者用户 ID。
     *
     * @return 禁用操作者用户 ID
     */
    public UUID getDisabledBy() {
        return disabledBy;
    }

    /**
     * 设置禁用操作者用户 ID。
     *
     * @param disabledBy 禁用操作者用户 ID
     */
    public void setDisabledBy(UUID disabledBy) {
        this.disabledBy = disabledBy;
    }

    /**
     * 获取内部备注。
     *
     * @return 内部备注
     */
    public String getNote() {
        return note;
    }

    /**
     * 设置内部备注。
     *
     * @param note 内部备注
     */
    public void setNote(String note) {
        this.note = note;
    }
}
