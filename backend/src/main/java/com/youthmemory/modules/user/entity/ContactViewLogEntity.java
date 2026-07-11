package com.youthmemory.modules.user.entity;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableField;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import com.youthmemory.common.persistence.InetStringTypeHandler;
import com.youthmemory.modules.user.service.ContactType;
import java.time.OffsetDateTime;
import java.util.UUID;

/**
 * 联系方式查看审计实体，对应只追加日志表。
 *
 * @author LJD
 */
@TableName(value = "contact_view_logs", autoResultMap = true)
public class ContactViewLogEntity {

    private static final int MAX_USER_AGENT_LENGTH = 512;

    @TableId(value = "id", type = IdType.INPUT)
    private UUID id;
    private UUID viewerId;
    private UUID targetUserId;
    private ContactType contactType;
    @TableField(value = "viewer_ip", typeHandler = InetStringTypeHandler.class)
    private String viewerIp;
    private String userAgent;
    private OffsetDateTime createdAt;

    /** 创建供 MyBatis 映射使用的空实体。 @author LJD */
    public ContactViewLogEntity() {
    }

    /** @return 日志主键 @author LJD */
    public UUID getId() { return id; }
    /** @param id 日志主键 @author LJD */
    public void setId(UUID id) { this.id = id; }
    /** @return 查看者主键 @author LJD */
    public UUID getViewerId() { return viewerId; }
    /** @param viewerId 查看者主键 @author LJD */
    public void setViewerId(UUID viewerId) { this.viewerId = viewerId; }
    /** @return 目标用户主键 @author LJD */
    public UUID getTargetUserId() { return targetUserId; }
    /** @param targetUserId 目标用户主键 @author LJD */
    public void setTargetUserId(UUID targetUserId) { this.targetUserId = targetUserId; }
    /** @return 联系方式类型 @author LJD */
    public ContactType getContactType() { return contactType; }
    /** @param contactType 联系方式类型 @author LJD */
    public void setContactType(ContactType contactType) { this.contactType = contactType; }
    /** @return 已脱敏来源 IP @author LJD */
    public String getViewerIp() { return viewerIp; }
    /** @param viewerIp 已脱敏来源 IP @author LJD */
    public void setViewerIp(String viewerIp) { this.viewerIp = viewerIp; }
    /** @return 已截断 User-Agent @author LJD */
    public String getUserAgent() { return userAgent; }
    /** @param userAgent 已截断 User-Agent @author LJD */
    public void setUserAgent(String userAgent) {
        this.userAgent = userAgent == null || userAgent.length() <= MAX_USER_AGENT_LENGTH
                ? userAgent
                : userAgent.substring(0, MAX_USER_AGENT_LENGTH);
    }
    /** @return 查看发生时间 @author LJD */
    public OffsetDateTime getCreatedAt() { return createdAt; }
    /** @param createdAt 查看发生时间 @author LJD */
    public void setCreatedAt(OffsetDateTime createdAt) { this.createdAt = createdAt; }

    /** @return 不包含来源信息的安全描述 @author LJD */
    @Override
    public String toString() {
        return "ContactViewLogEntity[id=" + id + ", viewerId=" + viewerId + ", targetUserId=" + targetUserId
                + ", contactType=" + contactType + ", origin=<redacted>, createdAt=" + createdAt + "]";
    }
}
