package com.youthmemory.modules.user.service;

import java.util.UUID;

/**
 * 用户账号快照，仅暴露认证流程需要的最小字段集合。
 *
 * @param id 用户主键
 * @param passwordHash 密码哈希
 * @param role 账号角色
 * @param accountStatus 账号状态
 * @param rejectionReason 审核拒绝原因
 * @author LJD
 */
public record UserAccountSnapshot(
        UUID id,
        String passwordHash,
        String role,
        String accountStatus,
        String rejectionReason) {
}
