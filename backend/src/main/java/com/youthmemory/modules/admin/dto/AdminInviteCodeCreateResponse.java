package com.youthmemory.modules.admin.dto;

import java.time.OffsetDateTime;
import java.util.UUID;

/**
 * 邀请码创建响应，是系统唯一返回邀请码明文的 DTO。
 *
 * @param id 邀请码主键
 * @param plaintext 一次性邀请码明文
 * @param maxUses 最大使用次数
 * @param expiresAt 过期时间
 * @param createdAt 创建时间
 * @author LJD
 */
public record AdminInviteCodeCreateResponse(
        UUID id,
        String plaintext,
        int maxUses,
        OffsetDateTime expiresAt,
        OffsetDateTime createdAt) {

    /**
     * 返回不含一次性明文的安全摘要。
     *
     * @return 安全字符串
     * @author LJD
     */
    @Override
    public String toString() {
        return "AdminInviteCodeCreateResponse[id=" + id + ", plaintext=[redacted], maxUses="
                + maxUses + ", expiresAt=" + expiresAt + ", createdAt=" + createdAt + "]";
    }
}
