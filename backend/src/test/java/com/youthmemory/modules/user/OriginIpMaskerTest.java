package com.youthmemory.modules.user;

import static org.assertj.core.api.Assertions.assertThat;

import com.youthmemory.modules.user.service.OriginIpMasker;
import org.junit.jupiter.api.Test;

class OriginIpMaskerTest {

    private final OriginIpMasker masker = new OriginIpMasker();

    @Test
    void masksIpv4ToNetworkAddress() {
        assertThat(masker.mask("203.0.113.197")).isEqualTo("203.0.113.0/24");
        assertThat(masker.mask(" 127.0.0.1 ")).isEqualTo("127.0.0.0/24");
        assertThat(masker.mask("198.18.1.42")).isEqualTo("198.18.1.0/24");
    }

    @Test
    void masksFullCompressedAndZonedIpv6ToSameNetworkAddress() {
        assertThat(masker.mask("2001:0db8:1234:5678:abcd:ef01:2345:6789"))
                .isEqualTo("2001:db8:1234:5678:0:0:0:0/64");
        assertThat(masker.mask("2001:db8:1234:5678::beef"))
                .isEqualTo("2001:db8:1234:5678:0:0:0:0/64");
        assertThat(masker.mask("fe80::1234%eth0"))
                .isEqualTo("fe80:0:0:0:0:0:0:0/64");
    }

    @Test
    void masksIpv4MappedIpv6AccordingToItsIpv6Syntax() {
        assertThat(masker.mask("::ffff:198.18.1.42"))
                .isEqualTo("0:0:0:0:0:0:0:0/64");
    }

    @Test
    void rejectsMalformedIpv6WithoutResolvingItAsAHostName() {
        assertThat(masker.mask(".1:2")).isNull();
        assertThat(masker.mask("::ffff:0198.18.1.42")).isNull();
        assertThat(masker.mask("::ffff:999.18.1.42")).isNull();
    }

    @Test
    void rejectsZonesOutsideControlledIpv6Syntax() {
        assertThat(masker.mask("198.18.1.42%eth0")).isNull();
        assertThat(masker.mask("fe80::1234%")).isNull();
        assertThat(masker.mask("fe80::1234%eth0%extra")).isNull();
        assertThat(masker.mask("%eth0")).isNull();
        assertThat(masker.mask("fe80::1234%eth/0")).isNull();
    }

    @Test
    void invalidOrMissingAddressProducesNullInsteadOfInvalidInetText() {
        assertThat(masker.mask(null)).isNull();
        assertThat(masker.mask(" ")).isNull();
        assertThat(masker.mask("not-an-ip")).isNull();
    }

    @Test
    void rejectsMalformedIpv4WithoutResolvingItAsAHostName() {
        assertThat(masker.mask("999.1.1.1")).isNull();
        assertThat(masker.mask("198..1.42")).isNull();
        assertThat(masker.mask("2147483648.18.1.42")).isNull();
        assertThat(masker.mask("0198.18.1.42")).isNull();
    }
}
