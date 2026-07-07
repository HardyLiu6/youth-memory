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
}
