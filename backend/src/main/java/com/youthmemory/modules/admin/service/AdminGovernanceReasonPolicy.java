package com.youthmemory.modules.admin.service;

import com.youthmemory.common.api.ApiResultCode;
import com.youthmemory.common.exception.BusinessException;
import java.util.Locale;
import java.util.Set;

/**
 * 后台破坏性治理动作的原因校验策略。
 *
 * @author LJD
 */
public final class AdminGovernanceReasonPolicy {
    private static final int MAX_REASON_LENGTH = 200;
    private static final Set<String> REQUIRED_ACTIONS = Set.of("REJECT", "DISABLE", "HIDE", "DELETE");

    private AdminGovernanceReasonPolicy() {
    }

    /**
     * 规范化治理原因并校验破坏性动作的必填约束。
     *
     * @param action 治理动作
     * @param reason 原因原文
     * @return 去除首尾空白后的原因，空原因返回空字符串
     * @throws BusinessException 破坏性动作缺少原因或原因超过 200 个字符时抛出
     * @author LJD
     */
    public static String require(String action, String reason) {
        String normalizedAction = action == null ? "" : action.trim().toUpperCase(Locale.ROOT);
        String normalizedReason = reason == null ? "" : reason.trim();
        if (normalizedReason.length() > MAX_REASON_LENGTH) {
            throw new BusinessException(ApiResultCode.BAD_REQUEST, "操作原因长度不能超过 200 个字符");
        }
        if (REQUIRED_ACTIONS.contains(normalizedAction) && normalizedReason.isBlank()) {
            String message = "REJECT".equals(normalizedAction) ? "拒绝审核必须填写原因" : "请填写操作原因";
            throw new BusinessException(ApiResultCode.BAD_REQUEST, message);
        }
        return normalizedReason;
    }
}
