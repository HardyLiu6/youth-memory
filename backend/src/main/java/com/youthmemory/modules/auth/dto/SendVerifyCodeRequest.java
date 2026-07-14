package com.youthmemory.modules.auth.dto;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;

/**
 * 发送注册邮箱验证码请求。
 *
 * @param email 接收验证码的登录邮箱
 * @param purpose 验证码用途，当前注册流程使用 {@code REGISTER}
 * @author LJD
 */
public record SendVerifyCodeRequest(
        @NotBlank(message = "邮箱不能为空")
        @Email(message = "邮箱格式不正确")
        String email,

        @NotBlank(message = "验证码用途不能为空")
        @Pattern(regexp = "^$|REGISTER", message = "验证码用途不支持")
        String purpose) {

    /**
     * 规范化可直接清理的输入字段。
     *
     * @author LJD
     */
    public SendVerifyCodeRequest {
        if (email != null) {
            email = email.trim();
        }
        if (purpose != null) {
            purpose = purpose.trim();
        }
    }

    /**
     * 返回不包含登录邮箱的安全文本表示。
     *
     * @return 已脱敏的请求类型描述
     * @author LJD
     */
    @Override
    public String toString() {
        return "SendVerifyCodeRequest[redacted]";
    }
}
