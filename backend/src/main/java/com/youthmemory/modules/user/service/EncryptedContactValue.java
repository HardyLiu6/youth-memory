package com.youthmemory.modules.user.service;

import java.util.Arrays;
import java.util.Objects;

/**
 * 已加密联系方式及其解密密钥标识。
 *
 * @param keyId 密钥标识
 * @param ciphertext 包含 nonce 和 GCM payload 的密文
 * @author LJD
 */
public record EncryptedContactValue(String keyId, byte[] ciphertext) {

    /**
     * 创建不可被外部字节数组修改的加密值。
     *
     * @param keyId 密钥标识
     * @param ciphertext 包含 nonce 和 GCM payload 的密文
     * @author LJD
     */
    public EncryptedContactValue {
        ciphertext = Arrays.copyOf(ciphertext, ciphertext.length);
    }

    /**
     * 获取密钥标识。
     *
     * @return 密钥标识
     * @author LJD
     */
    @Override
    public String keyId() {
        return keyId;
    }

    /**
     * 获取密文字节的防御性副本。
     *
     * @return 密文字节副本
     * @author LJD
     */
    @Override
    public byte[] ciphertext() {
        return Arrays.copyOf(ciphertext, ciphertext.length);
    }

    /**
     * 按 key id 与密文字节内容比较两个加密值。
     *
     * @param other 待比较对象
     * @return key id 与密文内容均相同时返回 true
     * @author LJD
     */
    @Override
    public boolean equals(Object other) {
        if (this == other) {
            return true;
        }
        if (!(other instanceof EncryptedContactValue that)) {
            return false;
        }
        return Objects.equals(keyId, that.keyId) && Arrays.equals(ciphertext, that.ciphertext);
    }

    /**
     * 按 key id 与密文字节内容计算哈希值。
     *
     * @return 与值语义一致的哈希值
     * @author LJD
     */
    @Override
    public int hashCode() {
        return 31 * Objects.hashCode(keyId) + Arrays.hashCode(ciphertext);
    }

    /**
     * 返回不包含密文内容的安全描述。
     *
     * @return 安全描述
     * @author LJD
     */
    @Override
    public String toString() {
        return "EncryptedContactValue[keyId=" + keyId + ", ciphertext=<redacted>]";
    }
}
