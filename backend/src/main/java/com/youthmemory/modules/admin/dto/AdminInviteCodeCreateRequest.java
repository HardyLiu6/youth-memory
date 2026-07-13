package com.youthmemory.modules.admin.dto;

import jakarta.validation.constraints.Future;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Size;
import java.time.OffsetDateTime;

/**
 * 后台邀请码创建请求。
 *
 * @param maxUses 最大使用次数
 * @param expiresAt 过期时间，为空表示不过期
 * @param note 内部备注，不得包含敏感值
 * @author LJD
 */
public record AdminInviteCodeCreateRequest(
        @Min(value = 1, message = "最大使用次数不能小于 1")
        @Max(value = 1000, message = "最大使用次数不能超过 1000")
        Integer maxUses,

        @Future(message = "过期时间必须晚于当前时间")
        OffsetDateTime expiresAt,

        @Size(max = 128, message = "备注不能超过 128 个字符")
        String note) {

    /**
     * 规范化备注并提供默认使用次数。
     *
     * @author LJD
     */
    public AdminInviteCodeCreateRequest {
        maxUses = maxUses == null ? 1 : maxUses;
        note = note == null || note.isBlank() ? null : note.trim();
    }

    /**
     * 返回不含备注原文的安全摘要。
     *
     * @return 安全字符串
     * @author LJD
     */
    @Override
    public String toString() {
        return "AdminInviteCodeCreateRequest[maxUses=" + maxUses
                + ", expiresAt=" + expiresAt + ", note=" + (note == null ? "[none]" : "[redacted]") + "]";
    }
}
