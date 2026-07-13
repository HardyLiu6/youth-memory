package com.youthmemory.common.security;

import java.util.UUID;

/**
 * 当前认证用户的业务侧快照。
 *
 * @param userId 用户主键
 * @param role 当前角色
 * @param accountStatus 当前账号状态
 * @author LJD
 */
public record CurrentUser(UUID userId, String role, String accountStatus) {

    /**
     * 创建当前认证用户业务快照。
     *
     * @author LJD
     */
    public CurrentUser {
    }

    /**
     * 判断当前用户是否为管理员。
     *
     * @return 是管理员返回 true
     * @author LJD
     */
    public boolean admin() {
        return "ADMIN".equals(role);
    }
}
