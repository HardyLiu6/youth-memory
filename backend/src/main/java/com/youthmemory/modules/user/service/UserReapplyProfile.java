package com.youthmemory.modules.user.service;

/**
 * 被拒账号重新提交审核时允许更新的资料字段。
 *
 * @param realName 真实姓名，仅用于审核
 * @param nickname 昵称
 * @param graduationYear 毕业年份
 * @param className 班级名称
 * @param major 专业名称
 * @author LJD
 */
public record UserReapplyProfile(
        String realName,
        String nickname,
        Short graduationYear,
        String className,
        String major) {
}
