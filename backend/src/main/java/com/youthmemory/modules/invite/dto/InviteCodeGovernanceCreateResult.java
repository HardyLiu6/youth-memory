package com.youthmemory.modules.invite.dto;

import java.time.OffsetDateTime;
import java.util.UUID;

/**
 * 邀请码模块向治理调用方返回的创建结果。
 *
 * @param id 邀请码主键
 * @param plaintext 仅本次创建返回的邀请码明文
 * @param maxUses 最大使用次数
 * @param expiresAt 过期时间
 * @param createdAt 创建时间
 * @author LJD
 */
public record InviteCodeGovernanceCreateResult(
        UUID id,
        String plaintext,
        int maxUses,
        OffsetDateTime expiresAt,
        OffsetDateTime createdAt) {

    /**
     * 返回不包含邀请码明文的安全摘要。
     *
     * @return 安全字符串
     * @author LJD
     */
    @Override
    public String toString() {
        return "InviteCodeGovernanceCreateResult[id=" + id + ", plaintext=[redacted], maxUses="
                + maxUses + ", expiresAt=" + expiresAt + ", createdAt=" + createdAt + "]";
    }
}
