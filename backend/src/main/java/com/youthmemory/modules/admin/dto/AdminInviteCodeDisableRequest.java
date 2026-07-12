package com.youthmemory.modules.admin.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/**
 * 后台邀请码禁用请求，同时支持集合型接口携带目标 ID。
 *
 * @param id 集合型 PATCH 的邀请码主键
 * @param action 治理动作，仅支持 DISABLE
 * @param reason 操作理由
 * @author LJD
 */
public record AdminInviteCodeDisableRequest(
        String id,

        @NotBlank(message = "操作类型不能为空")
        String action,

        @Size(max = 200, message = "操作理由不能超过 200 个字符")
        String reason) {

    /**
     * 提供省略动作的内部便利构造器。
     *
     * @param id 邀请码主键
     * @param reason 操作理由
     * @author LJD
     */
    public AdminInviteCodeDisableRequest(String id, String reason) {
        this(id, "DISABLE", reason);
    }

    /**
     * 规范化文本字段。
     *
     * @author LJD
     */
    public AdminInviteCodeDisableRequest {
        id = id == null ? null : id.trim();
        action = action == null ? null : action.trim();
        reason = reason == null || reason.isBlank() ? null : reason.trim();
    }

    /**
     * 返回不含理由原文的安全摘要。
     *
     * @return 安全字符串
     * @author LJD
     */
    @Override
    public String toString() {
        return "AdminInviteCodeDisableRequest[id=" + id + ", action=" + action
                + ", reason=" + (reason == null ? "[none]" : "[redacted]") + "]";
    }
}
