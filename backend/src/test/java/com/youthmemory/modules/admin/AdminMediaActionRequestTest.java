package com.youthmemory.modules.admin;

import static org.assertj.core.api.Assertions.assertThat;

import com.youthmemory.modules.admin.dto.AdminMediaActionRequest;
import org.junit.jupiter.api.Test;

class AdminMediaActionRequestTest {

    @Test
    void toStringRedactsReasonAndObjectLocation() {
        String secret = "bucketName=private objectKey=avatars/secret.webp secret@example.com";
        String rendered = new AdminMediaActionRequest("asset-id", "DELETE", secret).toString();

        assertThat(rendered).contains("reason=[redacted]")
                .doesNotContain(secret, "private", "avatars/secret.webp", "secret@example.com");
    }
}
