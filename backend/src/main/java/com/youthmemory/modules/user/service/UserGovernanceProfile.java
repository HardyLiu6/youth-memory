package com.youthmemory.modules.user.service;

import java.time.OffsetDateTime;
import java.util.UUID;

/**
 * 后台用户治理安全投影，不包含登录邮箱、邮箱规范化值和密码哈希。
 *
 * @param userId 用户主键
 * @param realName 审核姓名
 * @param nickname 昵称
 * @param emailMasked 脱敏登录邮箱
 * @param role 账号角色
 * @param accountStatus 账号状态
 * @param graduationYear 毕业年份
 * @param className 班级
 * @param major 专业
 * @param rejectionReason 审核拒绝原因
 * @param createdAt 创建时间
 * @param updatedAt 更新时间
 * @author LJD
 */
public record UserGovernanceProfile(
        UUID userId,
        String realName,
        String nickname,
        String emailMasked,
        String role,
        String accountStatus,
        Short graduationYear,
        String className,
        String major,
        String rejectionReason,
        OffsetDateTime createdAt,
        OffsetDateTime updatedAt) {
}
