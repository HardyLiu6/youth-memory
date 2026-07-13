package com.youthmemory.modules.auth.dto;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/**
 * 邀请码注册请求，承载创建待审核账号所需的最小资料。
 *
 * @param realName 真实姓名，仅用于审核，默认不公开展示
 * @param nickname 昵称
 * @param email 登录邮箱
 * @param emailVerifyCode 邮箱验证码
 * @param password 登录密码明文，仅在请求内短暂存在
 * @param inviteCode 邀请码明文，仅在请求内短暂存在
 * @param graduationYear 毕业年份
 * @param className 班级名称
 * @param major 专业名称
 * @author LJD
 */
public record RegisterRequest(
        @NotBlank(message = "真实姓名不能为空")
        @Size(max = 64, message = "真实姓名不超过 64 个字符")
        String realName,

        @Size(max = 64, message = "昵称不超过 64 个字符")
        String nickname,

        @NotBlank(message = "邮箱不能为空")
        @Email(message = "邮箱格式不正确")
        String email,

        @NotBlank(message = "邮箱验证码不能为空")
        @Pattern(regexp = "\\d{6}", message = "邮箱验证码必须为 6 位数字")
        String emailVerifyCode,

        @NotBlank(message = "密码不能为空")
        String password,

        @NotBlank(message = "邀请码不能为空")
        @Size(max = 128, message = "邀请码不超过 128 个字符")
        String inviteCode,

        @Min(value = 1990, message = "毕业年份不能早于 1990")
        @Max(value = 2100, message = "毕业年份不能晚于 2100")
        Integer graduationYear,

        @Size(max = 64, message = "班级不超过 64 个字符")
        String className,

        @Size(max = 64, message = "专业不超过 64 个字符")
        String major) {

    /**
     * 清理文本输入首尾空白，密码保持用户原始输入。
     *
     * @author LJD
     */
    public RegisterRequest {
        realName = trimRequired(realName);
        nickname = trimOptional(nickname);
        email = trimRequired(email);
        emailVerifyCode = trimRequired(emailVerifyCode);
        inviteCode = trimRequired(inviteCode);
        className = trimOptional(className);
        major = trimOptional(major);
    }

    /**
     * 返回不包含注册凭据和身份资料的安全文本表示。
     *
     * @return 已脱敏的请求类型描述
     * @author LJD
     */
    @Override
    public String toString() {
        return "RegisterRequest[redacted]";
    }

    private static String trimRequired(String value) {
        return value == null ? null : value.trim();
    }

    private static String trimOptional(String value) {
        if (value == null) {
            return null;
        }
        String trimmed = value.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }
}
