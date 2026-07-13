package com.youthmemory.modules.user.service;

/**
 * 待审核用户注册资料，不向调用模块暴露用户持久化实体。
 *
 * @param realName 真实姓名
 * @param nickname 昵称
 * @param emailNormalized 规范化后的登录邮箱
 * @param passwordHash 已编码的密码哈希
 * @param graduationYear 毕业年份
 * @param className 班级名称
 * @param major 专业名称
 * @author LJD
 */
public record PendingUserRegistration(
        String realName,
        String nickname,
        String emailNormalized,
        String passwordHash,
        Short graduationYear,
        String className,
        String major) {

    /**
     * 返回不包含身份资料和凭据的安全描述。
     *
     * @return 脱敏后的固定描述
     * @author LJD
     */
    @Override
    public String toString() {
        return "PendingUserRegistration[redacted]";
    }
}
