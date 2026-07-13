package com.youthmemory.modules.user;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.youthmemory.modules.user.config.ContactEncryptionProperties;
import com.youthmemory.modules.user.service.ContactEncryptionService;
import com.youthmemory.modules.user.service.EncryptedContactValue;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.HashMap;
import java.util.Map;
import org.junit.jupiter.api.Test;

class ContactEncryptionServiceTest {

    private static final byte[] TEST_KEY = "0123456789abcdef0123456789abcdef"
            .getBytes(StandardCharsets.UTF_8);

    @Test
    void encryptionRoundTripUsesAesGcmAndDoesNotLeavePlaintextInCiphertext() {
        ContactEncryptionService service = serviceWithKey("V1");

        EncryptedContactValue encrypted = service.encrypt("wechat_lin_2026");

        assertThat(encrypted.keyId()).isEqualTo("V1");
        assertThat(new String(encrypted.ciphertext(), StandardCharsets.UTF_8))
                .doesNotContain("wechat_lin_2026");
        assertThat(service.decrypt(encrypted.keyId(), encrypted.ciphertext()))
                .isEqualTo("wechat_lin_2026");
    }

    @org.junit.jupiter.params.ParameterizedTest
    @org.junit.jupiter.params.provider.ValueSource(ints = {16, 24})
    void supportedAesKeyLengthsRoundTrip(int keyLength) {
        byte[] key = new byte[keyLength];
        java.util.Arrays.fill(key, (byte) 7);
        ContactEncryptionService service = new ContactEncryptionService(properties(
                "V1", Map.of("V1", Base64.getEncoder().encodeToString(key))));

        EncryptedContactValue encrypted = service.encrypt("stable-contact");

        assertThat(service.decrypt("V1", encrypted.ciphertext())).isEqualTo("stable-contact");
    }

    @Test
    void rejectsNullInputsWithStableMessages() {
        assertThatThrownBy(() -> new ContactEncryptionService(null))
                .isInstanceOf(NullPointerException.class).hasMessage("properties must not be null");
        ContactEncryptionService service = serviceWithKey("V1");
        assertThatThrownBy(() -> service.encrypt(null))
                .isInstanceOf(IllegalArgumentException.class).hasMessage("Contact plaintext must not be null");
        assertThatThrownBy(() -> service.decrypt("V1", null))
                .isInstanceOf(IllegalArgumentException.class).hasMessage("Invalid contact ciphertext structure");
    }

    @Test
    void encryptedValueDefensivelyCopiesCiphertext() {
        EncryptedContactValue encrypted = serviceWithKey("V1").encrypt("wechat_lin_2026");
        byte[] firstRead = encrypted.ciphertext();
        firstRead[0] ^= 1;

        assertThat(encrypted.ciphertext()).isNotEqualTo(firstRead);
    }

    @Test
    void encryptedValueUsesCiphertextContentForEqualityAndHashCode() {
        EncryptedContactValue first = new EncryptedContactValue("V1", new byte[] {1, 2, 3});
        EncryptedContactValue sameContent = new EncryptedContactValue("V1", new byte[] {1, 2, 3});
        EncryptedContactValue differentContent = new EncryptedContactValue("V1", new byte[] {1, 2, 4});
        EncryptedContactValue differentKeyId = new EncryptedContactValue("V2", new byte[] {1, 2, 3});

        assertThat(first)
                .isEqualTo(sameContent)
                .hasSameHashCodeAs(sameContent)
                .isNotEqualTo(differentContent)
                .isNotEqualTo(differentKeyId);
    }

    @Test
    void rejectsUnknownKeyIdWithoutExposingSensitiveValues() {
        ContactEncryptionService service = serviceWithKey("V1");

        assertThatThrownBy(() -> service.decrypt("missing", new byte[32]))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("Unknown contact encryption key")
                .hasMessageNotContaining("missing")
                .hasMessageNotContaining(Base64.getEncoder().encodeToString(TEST_KEY));
    }

    @Test
    void rejectsShortCiphertextWithoutExposingCiphertext() {
        ContactEncryptionService service = serviceWithKey("V1");

        assertThatThrownBy(() -> service.decrypt("V1", "secret".getBytes(StandardCharsets.UTF_8)))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("Invalid contact ciphertext structure")
                .hasMessageNotContaining("V1")
                .hasMessageNotContaining("secret");
    }

    @Test
    void rejectsAuthenticationFailureWithoutExposingSensitiveValues() {
        ContactEncryptionService service = serviceWithKey("V1");
        EncryptedContactValue encrypted = service.encrypt("wechat_lin_2026");
        byte[] tampered = encrypted.ciphertext();
        tampered[tampered.length - 1] ^= 1;

        assertThatThrownBy(() -> service.decrypt("V1", tampered))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("Contact ciphertext authentication failed")
                .hasMessageNotContaining("V1")
                .hasMessageNotContaining("wechat_lin_2026")
                .hasMessageNotContaining(Base64.getEncoder().encodeToString(TEST_KEY));
    }

    @Test
    void keyIdIsAuthenticatedEvenWhenTwoIdsUseTheSameAesKey() {
        Map<String, String> keys = Map.of("V1", encodedTestKey(), "V2", encodedTestKey());
        ContactEncryptionService encryptingService = new ContactEncryptionService(properties("V1", keys));
        ContactEncryptionService decryptingService = new ContactEncryptionService(properties("V2", keys));
        EncryptedContactValue encrypted = encryptingService.encrypt("wechat_lin_2026");

        assertThatThrownBy(() -> decryptingService.decrypt("V2", encrypted.ciphertext()))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("Contact ciphertext authentication failed")
                .hasMessageNotContaining("V2")
                .hasMessageNotContaining("wechat_lin_2026")
                .hasMessageNotContaining(encodedTestKey());
    }

    @Test
    void validatesCurrentKeyAndDecodedAesKeyLengthWithoutEchoingKeyMaterial() {
        ContactEncryptionProperties missingCurrent = properties("V2", Map.of("V1", encodedTestKey()));
        assertThatThrownBy(() -> new ContactEncryptionService(missingCurrent))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("Current contact encryption key is not configured")
                .hasMessageNotContaining("V2")
                .hasMessageNotContaining(encodedTestKey());

        String invalidKey = Base64.getEncoder().encodeToString(new byte[15]);
        ContactEncryptionProperties invalidLength = properties("V1", Map.of("V1", invalidKey));
        assertThatThrownBy(() -> new ContactEncryptionService(invalidLength))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("Invalid contact encryption key length")
                .hasMessageNotContaining("V1")
                .hasMessageNotContaining(invalidKey);
    }

    @Test
    void rejectsMalformedBase64WithoutEchoingKeyMaterial() {
        String malformed = "not-a-base64-secret";

        assertThatThrownBy(() -> new ContactEncryptionService(properties("V1", Map.of("V1", malformed))))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("Invalid contact encryption key encoding")
                .hasMessageNotContaining("V1")
                .hasMessageNotContaining(malformed);
    }

    @Test
    void propertiesCanValidateTheConfiguredKeyringDirectly() {
        ContactEncryptionProperties properties = properties("V1", Map.of("V1", encodedTestKey()));

        properties.validate();

        assertThatThrownBy(() -> properties("V2", Map.of("V1", encodedTestKey())).validate())
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("Current contact encryption key is not configured")
                .hasMessageNotContaining("V2");

        assertThat(new EncryptedContactValue("private-key-id", new byte[] {1}).toString())
                .doesNotContain("private-key-id")
                .contains("<redacted>");
    }

    private static ContactEncryptionService serviceWithKey(String keyId) {
        return new ContactEncryptionService(properties(keyId, Map.of(keyId, encodedTestKey())));
    }

    private static ContactEncryptionProperties properties(String keyId, Map<String, String> keys) {
        ContactEncryptionProperties properties = new ContactEncryptionProperties();
        properties.setCurrentKeyId(keyId);
        properties.setKeys(new HashMap<>(keys));
        return properties;
    }

    private static String encodedTestKey() {
        return Base64.getEncoder().encodeToString(TEST_KEY);
    }
}
