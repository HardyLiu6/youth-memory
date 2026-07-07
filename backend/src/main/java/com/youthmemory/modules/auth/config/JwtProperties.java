package com.youthmemory.modules.auth.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * JWT 配置属性。
 *
 * @author LJD
 */
@ConfigurationProperties(prefix = "app.security.jwt")
public class JwtProperties {

    private String secret;

    private long expiresInSeconds = 7200;

    /**
     * 获取 JWT 签名密钥。
     *
     * @return JWT 签名密钥
     */
    public String getSecret() {
        return secret;
    }

    /**
     * 设置 JWT 签名密钥。
     *
     * @param secret JWT 签名密钥
     */
    public void setSecret(String secret) {
        this.secret = secret;
    }

    /**
     * 获取访问令牌有效期。
     *
     * @return 有效期秒数
     */
    public long getExpiresInSeconds() {
        return expiresInSeconds;
    }

    /**
     * 设置访问令牌有效期。
     *
     * @param expiresInSeconds 有效期秒数
     */
    public void setExpiresInSeconds(long expiresInSeconds) {
        this.expiresInSeconds = expiresInSeconds;
    }
}
