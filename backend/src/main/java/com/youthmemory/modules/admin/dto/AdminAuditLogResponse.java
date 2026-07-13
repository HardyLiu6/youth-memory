package com.youthmemory.modules.admin.dto;

import java.time.OffsetDateTime;
import java.util.UUID;

/**
 * 管理员审计日志响应，不包含敏感元数据。
 *
 * @param id 审计日志主键
 * @param actorId 操作管理员主键
 * @param actorIp 来源 IP
 * @param targetType 目标类型
 * @param targetId 目标主键
 * @param action 操作动作
 * @param reasonSummary 仅由操作动作生成、与数据库自由文本无关的固定安全摘要
 * @param createdAt 创建时间
 * @author LJD
 */
public record AdminAuditLogResponse(
        UUID id,
        UUID actorId,
        String actorIp,
        String targetType,
        UUID targetId,
        String action,
        String reasonSummary,
        OffsetDateTime createdAt) {
}
