package com.youthmemory.modules.auth.dto;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;

/**
 * 登录请求参数。
 *
 * @param email 登录邮箱
 * @param password 登录密码
 * @author LJD
 */
public record LoginRequest(
        @NotBlank(message = "邮箱不能为空")
        @Email(message = "邮箱格式不正确")
        String email,

        @NotBlank(message = "密码不能为空")
        String password) {

    /**
     * 规范化登录邮箱输入，避免首尾空白影响校验和查询。
     */
    public LoginRequest {
        if (email != null) {
            email = email.trim();
        }
    }

    /**
     * 返回不包含登录凭据的安全文本表示。
     *
     * @return 已脱敏的请求类型描述
     * @author LJD
     */
    @Override
    public String toString() {
        return "LoginRequest[redacted]";
    }
}
