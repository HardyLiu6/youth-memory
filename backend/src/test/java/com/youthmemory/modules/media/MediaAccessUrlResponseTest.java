package com.youthmemory.modules.media;

import static org.assertj.core.api.Assertions.assertThat;

import com.youthmemory.modules.media.dto.MediaAccessUrlResponse;
import org.junit.jupiter.api.Test;

class MediaAccessUrlResponseTest {

    @Test
    void redactsSignedUrlFromStringRepresentation() {
        var response = new MediaAccessUrlResponse(
                "https://storage.invalid/private?X-Amz-Signature=secret", 300);

        assertThat(response.toString())
                .doesNotContain("storage.invalid")
                .doesNotContain("secret")
                .contains("[REDACTED]")
                .contains("expiresInSeconds=300");
    }
}
