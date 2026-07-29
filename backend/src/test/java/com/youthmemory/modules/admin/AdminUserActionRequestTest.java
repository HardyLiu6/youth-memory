package com.youthmemory.modules.admin;

import static org.assertj.core.api.Assertions.assertThat;

import com.youthmemory.modules.admin.dto.AdminUserActionRequest;
import jakarta.validation.constraints.Size;
import java.util.Objects;
import org.junit.jupiter.api.Test;

class AdminUserActionRequestTest {

    @Test
    void reasonIsBoundedToTheSharedGovernanceLimit() {
        Size size = Objects.requireNonNull(
                AdminUserActionRequest.class.getDeclaredConstructors()[0]
                        .getParameterAnnotations()[2][0] instanceof Size annotation ? annotation : null,
                "reason 参数必须声明 @Size");

        assertThat(size.max()).isEqualTo(200);
    }

    @Test
    void stringRepresentationNeverContainsTheRawReason() {
        AdminUserActionRequest request = new AdminUserActionRequest(
                "00000000-0000-0000-0000-000000000101",
                "REJECT",
                "password=secret 微信号 sensitive-id");

        assertThat(request.toString())
                .contains("action=REJECT", "reason=[redacted]")
                .doesNotContain("password=secret", "sensitive-id");
    }
}
