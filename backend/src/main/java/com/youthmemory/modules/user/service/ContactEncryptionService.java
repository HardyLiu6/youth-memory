package com.youthmemory.modules.user.service;

import com.youthmemory.modules.user.config.ContactEncryptionProperties;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.SecureRandom;
import java.util.Base64;
import java.util.Collections;
import java.util.HashMap;
import java.util.Map;
import java.util.Objects;
import javax.crypto.AEADBadTagException;
import javax.crypto.Cipher;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

/**
 * 使用 AES-GCM 加密和解密联系方式。
 *
 * @author LJD
 */
@Service
public class ContactEncryptionService {

    private static final int NONCE_BYTES = 12;
    private static final int GCM_TAG_BITS = 128;
    private static final int MINIMUM_CIPHERTEXT_BYTES = NONCE_BYTES + GCM_TAG_BITS / Byte.SIZE;

    private final String activeKeyId;
    private final SecretKey activeKey;
    private final Map<String, SecretKey> keys;
    private final SecureRandom secureRandom;

    /**
     * 从应用 keyring 配置创建联系方式加密服务。
     *
     * @param properties 联系方式加密配置
     * @author LJD
     */
    public ContactEncryptionService(ContactEncryptionProperties properties) {
        Objects.requireNonNull(properties, "properties must not be null");
        properties.validate();
        this.secureRandom = new SecureRandom();
        this.activeKeyId = properties.getCurrentKeyId();
        this.keys = decodeKeys(properties.getKeys());
        this.activeKey = keys.get(activeKeyId);
    }

    /**
     * 使用当前密钥和随机 nonce 加密联系方式明文。
     *
     * @param plaintext 联系方式明文
     * @return 包含 key id 和密文的值
     * @author LJD
     */
    public EncryptedContactValue encrypt(String plaintext) {
        if (plaintext == null) {
            throw new IllegalArgumentException("Contact plaintext must not be null");
        }
        byte[] nonce = new byte[NONCE_BYTES];
        secureRandom.nextBytes(nonce);
        try {
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE, activeKey, new GCMParameterSpec(GCM_TAG_BITS, nonce));
            cipher.updateAAD(activeKeyId.getBytes(StandardCharsets.UTF_8));
            byte[] payload = cipher.doFinal(plaintext.getBytes(StandardCharsets.UTF_8));
            byte[] ciphertext = ByteBuffer.allocate(nonce.length + payload.length)
                    .put(nonce)
                    .put(payload)
                    .array();
            return new EncryptedContactValue(activeKeyId, ciphertext);
        } catch (GeneralSecurityException exception) {
            throw new IllegalStateException(
                    "Unable to encrypt contact value with key id: " + safeKeyId(activeKeyId), exception);
        }
    }

    /**
     * 使用密文记录的 key id 解密联系方式。
     *
     * @param keyId 密钥标识
     * @param ciphertext 包含 nonce 和 GCM payload 的密文
     * @return 联系方式明文
     * @author LJD
     */
    public String decrypt(String keyId, byte[] ciphertext) {
        SecretKey key = keys.get(keyId);
        if (key == null) {
            throw new IllegalArgumentException("Unknown contact encryption key id: " + safeKeyId(keyId));
        }
        if (ciphertext == null || ciphertext.length < MINIMUM_CIPHERTEXT_BYTES) {
            throw new IllegalArgumentException(
                    "Invalid contact ciphertext structure for key id: " + safeKeyId(keyId));
        }

        byte[] nonce = new byte[NONCE_BYTES];
        byte[] payload = new byte[ciphertext.length - NONCE_BYTES];
        ByteBuffer.wrap(ciphertext).get(nonce).get(payload);
        try {
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(GCM_TAG_BITS, nonce));
            cipher.updateAAD(keyId.getBytes(StandardCharsets.UTF_8));
            return new String(cipher.doFinal(payload), StandardCharsets.UTF_8);
        } catch (AEADBadTagException exception) {
            throw new IllegalArgumentException(
                    "Contact ciphertext authentication failed for key id: " + safeKeyId(keyId), exception);
        } catch (GeneralSecurityException exception) {
            throw new IllegalArgumentException(
                    "Unable to decrypt contact ciphertext for key id: " + safeKeyId(keyId), exception);
        }
    }

    private static Map<String, SecretKey> decodeKeys(Map<String, String> configuredKeys) {
        Map<String, SecretKey> decodedKeys = new HashMap<>();
        configuredKeys.forEach((keyId, encodedKey) -> decodedKeys.put(keyId, decodeKey(keyId, encodedKey)));
        return Collections.unmodifiableMap(decodedKeys);
    }

    private static SecretKey decodeKey(String keyId, String encodedKey) {
        byte[] keyBytes;
        try {
            keyBytes = Base64.getDecoder().decode(encodedKey == null ? "" : encodedKey);
        } catch (IllegalArgumentException exception) {
            throw new IllegalArgumentException(
                    "Invalid Base64 for contact encryption key id: " + safeKeyId(keyId), exception);
        }
        if (keyBytes.length != 16 && keyBytes.length != 24 && keyBytes.length != 32) {
            throw new IllegalArgumentException(
                    "Invalid AES key length for contact encryption key id: " + safeKeyId(keyId));
        }
        try {
            return new SecretKeySpec(keyBytes, "AES");
        } finally {
            java.util.Arrays.fill(keyBytes, (byte) 0);
        }
    }

    private static String safeKeyId(String keyId) {
        return StringUtils.hasText(keyId) ? keyId : "<blank>";
    }
}
