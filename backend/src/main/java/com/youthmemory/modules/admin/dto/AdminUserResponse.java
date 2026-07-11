package com.youthmemory.modules.admin.dto;

import com.youthmemory.modules.user.service.UserGovernanceProfile;
import java.time.OffsetDateTime;
import java.util.UUID;

/**
 * 后台用户治理响应，不暴露登录邮箱、规范化邮箱和密码哈希。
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
 * @param rejectionReason 与历史自由文本无关的通用拒绝摘要，非拒绝状态为空
 * @param createdAt 创建时间
 * @param updatedAt 更新时间
 * @author LJD
 */
public record AdminUserResponse(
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

    private static final String SAFE_REJECTION_SUMMARY = "审核未通过";

    /**
     * 将用户治理投影转换为后台响应对象。
     *
     * @param profile 用户治理投影
     * @return 后台用户治理响应
     * @author LJD
     */
    public static AdminUserResponse from(UserGovernanceProfile profile) {
        return new AdminUserResponse(
                profile.userId(),
                profile.realName(),
                profile.nickname(),
                profile.emailMasked(),
                profile.role(),
                profile.accountStatus(),
                profile.graduationYear(),
                profile.className(),
                profile.major(),
                safeRejectionSummary(profile),
                profile.createdAt(),
                profile.updatedAt());
    }

    private static String safeRejectionSummary(UserGovernanceProfile profile) {
        return "REJECTED".equals(profile.accountStatus()) ? SAFE_REJECTION_SUMMARY : null;
    }
}
