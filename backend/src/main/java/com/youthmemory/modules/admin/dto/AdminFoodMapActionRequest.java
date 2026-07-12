package com.youthmemory.modules.admin.dto;

import jakarta.validation.constraints.NotBlank;

/**
 * 后台蹭饭地图治理动作请求。
 *
 * @param profileId 集合型 PATCH 的目标资料主键
 * @param action 治理动作
 * @param reason 操作原因
 * @author LJD
 */
public record AdminFoodMapActionRequest(
        String profileId,
        @NotBlank(message = "操作类型不能为空") String action,
        String reason) {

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
