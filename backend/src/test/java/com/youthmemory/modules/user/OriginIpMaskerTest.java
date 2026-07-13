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
    void invalidOrMissingAddressProducesNullInsteadOfInvalidInetText() {
        assertThat(masker.mask(null)).isNull();
        assertThat(masker.mask(" ")).isNull();
        assertThat(masker.mask("not-an-ip")).isNull();
        assertThat(masker.mask("999.1.1.1")).isNull();
    }
}
