package com.youthmemory.modules.invite.dto;

import java.time.OffsetDateTime;
import java.util.UUID;

/**
 * 邀请码模块提供给治理调用方的安全白名单视图。
 *
 * @param id 邀请码主键
 * @param maxUses 最大使用次数
 * @param usedCount 已使用次数
 * @param expiresAt 过期时间
 * @param disabled 是否禁用
 * @param disabledAt 禁用时间
 * @param note 内部备注
 * @param createdAt 创建时间
 * @author LJD
 */
public record InviteCodeGovernanceView(
        UUID id,
        int maxUses,
        int usedCount,
        OffsetDateTime expiresAt,
        boolean disabled,
        OffsetDateTime disabledAt,
        String note,
        OffsetDateTime createdAt) {
}
