package com.youthmemory.modules.admin.dto;

import java.time.OffsetDateTime;
import java.util.UUID;

/**
 * 后台邀请码列表响应，不包含邀请码明文和哈希。
 *
 * @param id 邀请码主键
 * @param maxUses 最大使用次数
 * @param usedCount 已使用次数
 * @param expiresAt 过期时间
 * @param disabled 是否禁用
 * @param disabledAt 禁用时间
 * @param note 安全内部备注
 * @param createdAt 创建时间
 * @author LJD
 */
public record AdminInviteCodeResponse(
        UUID id,
        int maxUses,
        int usedCount,
        OffsetDateTime expiresAt,
        boolean disabled,
        OffsetDateTime disabledAt,
        String note,
        OffsetDateTime createdAt) {
}
