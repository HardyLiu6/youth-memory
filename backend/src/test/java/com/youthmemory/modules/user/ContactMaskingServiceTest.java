package com.youthmemory.modules.user;

import static org.assertj.core.api.Assertions.assertThat;

import com.youthmemory.modules.user.service.ContactMaskingService;
import com.youthmemory.modules.user.service.ContactType;
import java.util.EnumSet;
import org.junit.jupiter.api.Test;

class ContactMaskingServiceTest {

    private final ContactMaskingService masking = new ContactMaskingService();

    @Test
    void supportsExactlyTheRequiredContactTypes() {
        assertThat(EnumSet.allOf(ContactType.class)).containsExactlyInAnyOrder(
                ContactType.WECHAT,
                ContactType.QQ,
                ContactType.PHONE,
                ContactType.EMAIL,
                ContactType.WEIBO,
                ContactType.XIAOHONGSHU,
                ContactType.DOUYIN,
                ContactType.OTHER);
    }

    @Test
    void masksKnownContactTypesWithoutReturningTheWholeValue() {
        assertThat(masking.mask(ContactType.WECHAT, "lin_memory_2026"))
                .isEqualTo("lin****2026");
        assertThat(masking.mask(ContactType.EMAIL, "li.contact@example.com"))
                .isEqualTo("li****@example.com");
        assertThat(masking.mask(ContactType.PHONE, "13812345678"))
                .isEqualTo("138****5678");
    }

    @Test
    void usesGenericMaskForOtherTypesAndMalformedEmail() {
        for (ContactType type : EnumSet.of(
                ContactType.QQ,
                ContactType.WEIBO,
                ContactType.XIAOHONGSHU,
                ContactType.DOUYIN,
                ContactType.OTHER)) {
            assertThat(masking.mask(type, "contact2026"))
                    .as("mask for %s", type)
                    .isEqualTo("co****26");
        }
        assertThat(masking.mask(ContactType.EMAIL, "invalid-email"))
                .isEqualTo("in****il");
    }

    @Test
    void nullBlankAndVeryShortValuesNeverReturnTheCompleteInput() {
        assertThat(masking.mask(ContactType.OTHER, null)).isEqualTo("****");
        assertThat(masking.mask(ContactType.OTHER, "   ")).isEqualTo("****");
        assertThat(masking.mask(ContactType.WECHAT, "x")).isEqualTo("****");
        assertThat(masking.mask(ContactType.PHONE, "12")).isEqualTo("****");
        assertThat(masking.mask(ContactType.EMAIL, "a@b")).isEqualTo("****");
    }

    @org.junit.jupiter.params.ParameterizedTest
    @org.junit.jupiter.params.provider.ValueSource(strings = {"12345", "1234567", "12a45678", "+8613812345678"})
    void nonStandardPhonesNeverReturnTheCompleteInput(String value) {
        assertThat(masking.mask(ContactType.PHONE, value)).isNotEqualTo(value);
    }

    @org.junit.jupiter.params.ParameterizedTest
    @org.junit.jupiter.params.provider.ValueSource(strings = {
            "ab@example.com", "abc@", "abc@@example.com", "abc.example.com", "@example.com"
    })
    void malformedOrBoundaryEmailsNeverReturnTheCompleteInput(String value) {
        assertThat(masking.mask(ContactType.EMAIL, value)).isNotEqualTo(value);
    }

    @org.junit.jupiter.params.ParameterizedTest
    @org.junit.jupiter.params.provider.ValueSource(strings = {"abcde", "abcdefg"})
    void shortWechatIdsUseGenericMaskWithoutLeakingOriginal(String value) {
        assertThat(masking.mask(ContactType.WECHAT, value))
                .isNotEqualTo(value)
                .contains("****");
    }
}
