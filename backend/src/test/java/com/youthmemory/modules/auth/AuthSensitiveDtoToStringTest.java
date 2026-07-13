package com.youthmemory.modules.auth;

import static org.assertj.core.api.Assertions.assertThat;

import com.youthmemory.modules.auth.dto.LoginRequest;
import com.youthmemory.modules.auth.dto.LoginResponse;
import com.youthmemory.modules.auth.dto.ReapplyRequest;
import com.youthmemory.modules.auth.dto.RegisterRequest;
import com.youthmemory.modules.auth.dto.SendVerifyCodeRequest;
import java.time.OffsetDateTime;
import org.junit.jupiter.api.Test;

class AuthSensitiveDtoToStringTest {

    @Test
    void authenticationDtosNeverRenderSecretsOrIdentityFields() {
        assertThat(new LoginRequest("login-secret@example.com", "password-secret").toString())
                .doesNotContain("login-secret@example.com", "password-secret");
        assertThat(new LoginResponse("jwt-secret-token", OffsetDateTime.now()).toString())
                .doesNotContain("jwt-secret-token");
        assertThat(new SendVerifyCodeRequest("verify-secret@example.com", "REGISTER").toString())
                .doesNotContain("verify-secret@example.com");
        assertThat(new RegisterRequest(
                "真实姓名秘密", "昵称秘密", "register-secret@example.com", "123456",
                "password-secret", "invite-secret", 2024, "秘密班级", "秘密专业").toString())
                .doesNotContain(
                        "真实姓名秘密", "昵称秘密", "register-secret@example.com", "123456",
                        "password-secret", "invite-secret", "秘密班级", "秘密专业");
        assertThat(new ReapplyRequest("审核姓名秘密", "审核昵称秘密", 2024, "审核班级秘密", "审核专业秘密")
                .toString())
                .doesNotContain("审核姓名秘密", "审核昵称秘密", "审核班级秘密", "审核专业秘密");
    }
}
