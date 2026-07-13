package com.youthmemory.modules.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.youthmemory.common.api.ApiResultCode;
import com.youthmemory.common.exception.BusinessException;
import com.youthmemory.modules.auth.config.AdmissionProperties;
import com.youthmemory.modules.auth.service.InviteCodeHashService;
import org.junit.jupiter.api.Test;

class InviteCodeHashServiceTest {

    @Test
    void rejectsNullPepperAtConstructionTime() {
        assertThatThrownBy(() -> new InviteCodeHashService(propertiesWithPepper(null)))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("INVITE_CODE_PEPPER");
    }

    @Test
    void rejectsBlankPepperAtConstructionTime() {
        AdmissionProperties properties = new AdmissionProperties();
        properties.setInviteCodePepper(" ");

        assertThatThrownBy(() -> new InviteCodeHashService(properties))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("INVITE_CODE_PEPPER");
    }

    @Test
    void normalizesPlaintextBeforeHashing() {
        InviteCodeHashService service = new InviteCodeHashService(propertiesWithPepper("test-pepper"));

        assertThat(service.hash(" AbC-123 ")).isEqualTo(service.hash("abc-123"));
    }

    @Test
    void returnsLowercaseSixtyFourCharacterHex() {
        InviteCodeHashService service = new InviteCodeHashService(propertiesWithPepper("test-pepper"));

        assertThat(service.hash("abc-123")).matches("[0-9a-f]{64}");
    }

    @Test
    void matchesKnownHmacSha256Vector() {
        InviteCodeHashService service = new InviteCodeHashService(propertiesWithPepper("test-pepper"));

        assertThat(service.hash(" AbC-123 "))
                .isEqualTo("2177523e1f41de8fecc2abf82c1cd8cf615528f109ab90ff8831e802a9b070c3");
    }

    @Test
    void differentPlaintextCodesProduceDifferentHashes() {
        InviteCodeHashService service = new InviteCodeHashService(propertiesWithPepper("test-pepper"));

        assertThat(service.hash("abc-123")).isNotEqualTo(service.hash("abc-124"));
    }

    @Test
    void plaintextInviteCodeNeverAppearsInHashResult() {
        InviteCodeHashService service = new InviteCodeHashService(propertiesWithPepper("test-pepper"));

        assertThat(service.hash("super-secret-invite-code")).doesNotContain("super-secret-invite-code");
    }

    @Test
    void rejectsBlankPlaintextInviteCode() {
        InviteCodeHashService service = new InviteCodeHashService(propertiesWithPepper("test-pepper"));

        assertThatThrownBy(() -> service.hash(" "))
                .isInstanceOfSatisfying(BusinessException.class, exception -> {
                    assertThat(exception.getResultCode()).isEqualTo(ApiResultCode.BAD_REQUEST);
                    assertThat(exception.getMessage()).isEqualTo("邀请码不能为空");
                });
    }

    @Test
    void rejectsNullPlaintextWithoutLeakingPepperOrInviteDetails() {
        InviteCodeHashService service = new InviteCodeHashService(propertiesWithPepper("secret-pepper"));

        assertThatThrownBy(() -> service.hash(null))
                .isInstanceOfSatisfying(BusinessException.class, exception -> {
                    assertThat(exception.getResultCode()).isEqualTo(ApiResultCode.BAD_REQUEST);
                    assertThat(exception.getMessage()).isEqualTo("邀请码不能为空");
                    assertThat(exception.getMessage()).doesNotContain("secret-pepper");
                });
    }

    private static AdmissionProperties propertiesWithPepper(String pepper) {
        AdmissionProperties properties = new AdmissionProperties();
        properties.setInviteCodePepper(pepper);
        return properties;
    }
}
