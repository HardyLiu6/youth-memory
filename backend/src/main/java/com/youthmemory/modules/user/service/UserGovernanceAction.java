package com.youthmemory.modules.user.service;

import java.util.Arrays;
import java.util.Optional;

/**
 * 后台用户治理动作。
 *
 * @author LJD
 */
public enum UserGovernanceAction {
    APPROVE,
    REJECT,
    DISABLE,
    ENABLE;

    /**
     * 按接口入参解析后台用户治理动作。
     *
     * @param value 接口入参
     * @return 治理动作
     * @author LJD
     */
    public static Optional<UserGovernanceAction> from(String value) {
        if (value == null || value.isBlank()) {
            return Optional.empty();
        }
        String normalized = value.trim();
        return Arrays.stream(values())
                .filter(action -> action.name().equalsIgnoreCase(normalized))
                .findFirst();
    }
}
