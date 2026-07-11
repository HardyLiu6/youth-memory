package com.youthmemory.modules.admin.entity;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableField;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import com.youthmemory.common.persistence.InetStringTypeHandler;
import java.time.OffsetDateTime;
import java.util.UUID;

/**
 * 管理员审计日志实体，对应 {@code admin_audit_logs} 追加表。
 *
 * @author LJD
 */
@TableName(value = "admin_audit_logs", autoResultMap = true)
public class AdminAuditLogEntity {

    @TableId(value = "id", type = IdType.INPUT)
    private UUID id;

    private UUID actorId;

    @TableField(value = "actor_ip", typeHandler = InetStringTypeHandler.class)
    private String actorIp;

    private String targetType;

    private UUID targetId;

    private String action;

    private String reasonSummary;

    private String metadata;

    private OffsetDateTime createdAt;

    /**
     * 创建空审计日志实体，供 MyBatis-Plus 映射使用。
     *
     * @author LJD
     */
    public AdminAuditLogEntity() {
    }

    /**
     * 获取审计日志主键。
     *
     * @return 审计日志主键
     * @author LJD
     */
    public UUID getId() {
        return id;
    }

    /**
     * 设置审计日志主键。
     *
     * @param id 审计日志主键
     * @author LJD
     */
    public void setId(UUID id) {
        this.id = id;
    }

    /**
     * 获取操作管理员主键。
     *
     * @return 操作管理员主键
     * @author LJD
     */
    public UUID getActorId() {
        return actorId;
    }

    /**
     * 设置操作管理员主键。
     *
     * @param actorId 操作管理员主键
     * @author LJD
     */
    public void setActorId(UUID actorId) {
        this.actorId = actorId;
    }

    /**
     * 获取来源 IP。
     *
     * @return 来源 IP
     * @author LJD
     */
    public String getActorIp() {
        return actorIp;
    }

    /**
     * 设置来源 IP。
     *
     * @param actorIp 来源 IP
     * @author LJD
     */
    public void setActorIp(String actorIp) {
        this.actorIp = actorIp;
    }

    /**
     * 获取目标类型。
     *
     * @return 目标类型
     * @author LJD
     */
    public String getTargetType() {
        return targetType;
    }

    /**
     * 设置目标类型。
     *
     * @param targetType 目标类型
     * @author LJD
     */
    public void setTargetType(String targetType) {
        this.targetType = targetType;
    }

    /**
     * 获取目标主键。
     *
     * @return 目标主键
     * @author LJD
     */
    public UUID getTargetId() {
        return targetId;
    }

    /**
     * 设置目标主键。
     *
     * @param targetId 目标主键
     * @author LJD
     */
    public void setTargetId(UUID targetId) {
        this.targetId = targetId;
    }

    /**
     * 获取操作动作。
     *
     * @return 操作动作
     * @author LJD
     */
    public String getAction() {
        return action;
    }

    /**
     * 设置操作动作。
     *
     * @param action 操作动作
     * @author LJD
     */
    public void setAction(String action) {
        this.action = action;
    }

    /**
     * 获取脱敏后的原因摘要。
     *
     * @return 原因摘要
     * @author LJD
     */
    public String getReasonSummary() {
        return reasonSummary;
    }

    /**
     * 设置脱敏后的原因摘要。
     *
     * @param reasonSummary 原因摘要
     * @author LJD
     */
    public void setReasonSummary(String reasonSummary) {
        this.reasonSummary = reasonSummary;
    }

    /**
     * 获取脱敏元数据。
     *
     * @return 脱敏元数据
     * @author LJD
     */
    public String getMetadata() {
        return metadata;
    }

    /**
     * 设置脱敏元数据。
     *
     * @param metadata 脱敏元数据
     * @author LJD
     */
    public void setMetadata(String metadata) {
        this.metadata = metadata;
    }

    /**
     * 获取创建时间。
     *
     * @return 创建时间
     * @author LJD
     */
    public OffsetDateTime getCreatedAt() {
        return createdAt;
    }

    /**
     * 设置创建时间。
     *
     * @param createdAt 创建时间
     * @author LJD
     */
    public void setCreatedAt(OffsetDateTime createdAt) {
        this.createdAt = createdAt;
    }
}
