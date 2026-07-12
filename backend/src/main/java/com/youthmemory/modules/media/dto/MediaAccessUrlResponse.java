package com.youthmemory.modules.media.dto;

/**
 * 单次授权的短时访问链接响应。
 *
 * @param url 授权后生成的私有对象短时链接
 * @param expiresInSeconds 链接有效秒数
 * @author LJD
 */
public record MediaAccessUrlResponse(String url, long expiresInSeconds) {

    /**
     * 返回不包含私有对象访问链接的日志安全字符串。
     *
     * @return 脱敏后的响应摘要
     * @author LJD
     */
    @Override
    public String toString() {
        return "MediaAccessUrlResponse[url=[REDACTED], expiresInSeconds=" + expiresInSeconds + "]";
    }
}
