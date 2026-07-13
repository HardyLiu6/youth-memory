package com.youthmemory.modules.auth.service;

import com.youthmemory.common.api.ApiResultCode;
import com.youthmemory.common.exception.BusinessException;
import com.youthmemory.modules.auth.config.AdmissionProperties;
import java.nio.charset.StandardCharsets;
import java.security.InvalidKeyException;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.Locale;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.stereotype.Service;

/**
 * 邀请码哈希服务，使用 HMAC-SHA256 将邀请码明文转换为稳定的不可逆摘要。
 *
 * @author LJD
 */
@Service
public class InviteCodeHashService {

    private static final String HMAC_SHA256 = "HmacSHA256";

    private final byte[] pepperBytes;

    /**
     * 创建邀请码哈希服务。
     *
     * @param properties 准入配置
     * @author LJD
     */
    public InviteCodeHashService(AdmissionProperties properties) {
        String pepper = properties.getInviteCodePepper();
        if (pepper == null || pepper.isBlank()) {
            throw new IllegalStateException("INVITE_CODE_PEPPER must be configured for invite-code hashing");
        }
        this.pepperBytes = pepper.getBytes(StandardCharsets.UTF_8);
    }

    /**
     * 计算邀请码明文的 HMAC-SHA256 摘要。
     *
     * @param plaintext 邀请码明文
     * @return 小写 64 位十六进制摘要
     * @author LJD
     */
    public String hash(String plaintext) {
        if (plaintext == null || plaintext.trim().isEmpty()) {
            throw new BusinessException(ApiResultCode.BAD_REQUEST, "邀请码不能为空");
        }
        String normalized = plaintext.trim().toLowerCase(Locale.ROOT);
        try {
            Mac mac = Mac.getInstance(HMAC_SHA256);
            mac.init(new SecretKeySpec(pepperBytes, HMAC_SHA256));
            return HexFormat.of().formatHex(mac.doFinal(normalized.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException | InvalidKeyException exception) {
            throw new IllegalStateException("Unable to initialize invite-code hash service", exception);
        }
    }
}
