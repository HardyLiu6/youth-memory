package com.youthmemory.modules.user.config;

import java.util.Collections;
import java.util.Base64;
import java.util.HashMap;
import java.util.Map;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;

/**
 * 联系方式字段加密的 keyring 配置。
 *
 * @author LJD
 */
@Component
@ConfigurationProperties(prefix = "app.user.contact-encryption")
public class ContactEncryptionProperties {

    private String currentKeyId;

    private Map<String, String> keys = new HashMap<>();

    /**
     * 创建联系方式加密配置载体。
     *
     * @author LJD
     */
    public ContactEncryptionProperties() {
    }

    /**
     * 获取当前写入使用的密钥标识。
     *
     * @return 当前密钥标识
     * @author LJD
     */
    public String getCurrentKeyId() {
        return currentKeyId;
    }

    /**
     * 设置当前写入使用的密钥标识。
     *
     * @param currentKeyId 当前密钥标识
     * @author LJD
     */
    public void setCurrentKeyId(String currentKeyId) {
        this.currentKeyId = currentKeyId;
    }

    /**
     * 获取 Base64 编码的密钥配置只读副本。
     *
     * @return key id 到 Base64 密钥的映射
     * @author LJD
     */
    public Map<String, String> getKeys() {
        return Collections.unmodifiableMap(new HashMap<>(keys));
    }

    /**
     * 设置 Base64 编码的密钥配置。
     *
     * @param keys key id 到 Base64 密钥的映射
     * @author LJD
     */
    public void setKeys(Map<String, String> keys) {
        this.keys = keys == null ? new HashMap<>() : new HashMap<>(keys);
    }

    /**
     * 校验当前 key id、Base64 结构和 AES 密钥长度。
     *
     * @throws IllegalArgumentException 配置缺失或密钥结构无效时抛出
     * @author LJD
     */
    public void validate() {
        if (!StringUtils.hasText(currentKeyId) || !keys.containsKey(currentKeyId)) {
            throw new IllegalArgumentException(
                    "Current contact encryption key id is not configured: " + safeKeyId(currentKeyId));
        }
        keys.forEach(ContactEncryptionProperties::validateKey);
    }

    private static void validateKey(String keyId, String encodedKey) {
        byte[] keyBytes;
        try {
            keyBytes = Base64.getDecoder().decode(encodedKey == null ? "" : encodedKey);
        } catch (IllegalArgumentException exception) {
            throw new IllegalArgumentException(
                    "Invalid Base64 for contact encryption key id: " + safeKeyId(keyId), exception);
        }
        try {
            if (keyBytes.length != 16 && keyBytes.length != 24 && keyBytes.length != 32) {
                throw new IllegalArgumentException(
                        "Invalid AES key length for contact encryption key id: " + safeKeyId(keyId));
            }
        } finally {
            java.util.Arrays.fill(keyBytes, (byte) 0);
        }
    }

    private static String safeKeyId(String keyId) {
        return StringUtils.hasText(keyId) ? keyId : "<blank>";
    }
}
