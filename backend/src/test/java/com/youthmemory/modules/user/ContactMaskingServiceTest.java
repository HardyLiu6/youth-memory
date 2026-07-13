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
    @org.junit.jupiter.params.provider.CsvSource({
            "12345,12****45",
            "1234567,12****67",
            "12a45678,12****78",
            "+8613812345678,+8****78"
    })
    void nonStandardPhonesUseExactGenericMask(String value, String expected) {
        assertThat(masking.mask(ContactType.PHONE, value)).isEqualTo(expected);
    }

    @org.junit.jupiter.params.ParameterizedTest
    @org.junit.jupiter.params.provider.CsvSource({
            "ab@example.com,ab****om",
            "abc@,****",
            "abc@@example.com,ab****om",
            "abc.example.com,ab****om",
            "@example.com,@e****om"
    })
    void malformedOrBoundaryEmailsUseExactGenericMask(String value, String expected) {
        assertThat(masking.mask(ContactType.EMAIL, value)).isEqualTo(expected);
    }

    @org.junit.jupiter.params.ParameterizedTest
    @org.junit.jupiter.params.provider.CsvSource({"abcde,ab****de", "abcdefg,ab****fg"})
    void shortWechatIdsUseExactGenericMask(String value, String expected) {
        assertThat(masking.mask(ContactType.WECHAT, value)).isEqualTo(expected);
    }
}
