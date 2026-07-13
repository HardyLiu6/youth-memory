package com.youthmemory.modules.admin.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/**
 * 后台蹭饭地图治理动作请求。
 *
 * @param profileId 集合型 PATCH 的目标资料主键
 * @param action 治理动作
 * @param reason 操作原因
 * @author LJD
 */
public record AdminFoodMapActionRequest(
        @Size(max = 36, message = "地图资料 ID 长度不能超过 36 个字符") String profileId,
        @NotBlank(message = "操作类型不能为空")
        @Size(max = 16, message = "操作类型长度不能超过 16 个字符") String action,
        @Size(max = 200, message = "操作原因长度不能超过 200 个字符") String reason) {

    /**
     * 规范化文本入参。
     *
     * @author LJD
     */
    public AdminFoodMapActionRequest {
        if (profileId != null) profileId = profileId.trim();
        if (action != null) action = action.trim();
        if (reason != null) reason = reason.trim();
    }

    /**
     * 返回不包含原因原文的安全摘要。
     *
     * @return 安全请求摘要
     * @author LJD
     */
    @Override
    public String toString() {
        return "AdminFoodMapActionRequest[profileId=" + profileId + ", action=" + action
                + ", reason=" + (reason == null || reason.isBlank() ? "[none]" : "[redacted]") + "]";
    }
}
