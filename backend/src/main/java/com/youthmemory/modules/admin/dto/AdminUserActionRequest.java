package com.youthmemory.modules.admin.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/**
 * 后台用户治理动作请求。
 *
 * @param userId 兼容集合 PATCH 的目标用户主键
 * @param action 治理动作
 * @param reason 操作原因
 * @author LJD
 */
public record AdminUserActionRequest(
        String userId,

        @NotBlank(message = "操作类型不能为空")
        String action,

        @Size(max = 200, message = "操作原因长度不能超过 200 个字符") String reason) {

    /**
     * 规范化文本入参的首尾空白。
     *
     * @author LJD
     */
    public AdminUserActionRequest {
        if (userId != null) {
            userId = userId.trim();
        }
        if (action != null) {
            action = action.trim();
        }
        if (reason != null) {
            reason = reason.trim();
        }
    }

    /**
     * 返回不包含原始操作原因的安全字符串表示。
     *
     * @return 脱敏后的请求摘要
     * @author LJD
     */
    @Override
    public String toString() {
        String reasonSummary = reason == null || reason.isBlank() ? "[none]" : "[redacted]";
        return "AdminUserActionRequest[userId=" + userId
                + ", action=" + action
                + ", reason=" + reasonSummary + "]";
    }
}
