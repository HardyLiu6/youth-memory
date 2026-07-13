package com.youthmemory.modules.auth.dto;

import java.time.OffsetDateTime;

/**
 * 登录成功响应。
 *
 * @param accessToken 访问令牌
 * @param expiresAt 令牌过期时间
 * @author LJD
 */
public record LoginResponse(
        String accessToken,
        OffsetDateTime expiresAt) {

    /**
     * 返回不包含访问令牌的安全文本表示。
     *
     * @return 已脱敏的响应类型描述
     * @author LJD
     */
    @Override
    public String toString() {
        return "LoginResponse[redacted]";
    }
}
