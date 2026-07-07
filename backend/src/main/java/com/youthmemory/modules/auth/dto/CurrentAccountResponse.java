package com.youthmemory.modules.auth.dto;

import java.util.List;
import java.util.UUID;

/**
 * 当前账号响应，不包含邮箱、密码哈希等敏感字段。
 *
 * @param userId 用户主键
 * @param role 账号角色
 * @param accountStatus 账号状态
 * @param rejectionReason 审核拒绝原因
 * @param capabilities 当前账号可用能力
 * @author LJD
 */
public record CurrentAccountResponse(
        UUID userId,
        String role,
        String accountStatus,
        String rejectionReason,
        List<String> capabilities) {
}
