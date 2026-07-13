package com.youthmemory.modules.foodmap;

import static org.assertj.core.api.Assertions.assertThat;

import com.youthmemory.modules.foodmap.config.FoodMapProperties;
import org.junit.jupiter.api.Test;

class FoodMapPropertiesTest {

    @Test
    void nullAndBlankPrivacySettingsUseStableDefaults() {
        FoodMapProperties nullValues = new FoodMapProperties(null, null);
        FoodMapProperties blankValues = new FoodMapProperties("  ", "\t");

        assertThat(nullValues.privacyPolicyVersion()).isEqualTo("2026-07-v1");
        assertThat(nullValues.privacyPolicyText()).isNotBlank();
        assertThat(blankValues).isEqualTo(nullValues);
    }

    @Test
    void configuredPrivacySettingsAreTrimmed() {
        FoodMapProperties properties = new FoodMapProperties(" v2 ", " custom policy ");

        assertThat(properties.privacyPolicyVersion()).isEqualTo("v2");
        assertThat(properties.privacyPolicyText()).isEqualTo("custom policy");
    }
}
