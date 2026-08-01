package com.youthmemory.modules.activity;

import static org.assertj.core.api.Assertions.assertThat;

import com.youthmemory.modules.activity.dto.MemberActivity;
import java.util.Arrays;
import org.junit.jupiter.api.Test;

class MemberActivityResponsePrivacyTest {

    @Test
    void responseHasNoSensitiveOrFreeTextFields() {
        assertThat(Arrays.stream(MemberActivity.class.getRecordComponents())
                .map(component -> component.getName()))
                .containsExactly("id", "activityType", "actorDisplayName", "cityName",
                        "availabilityStatus", "createdAt")
                .doesNotContain("email", "contacts", "message", "locationLat", "locationLng",
                        "locationText", "userId");
    }
}
