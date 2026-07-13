package com.youthmemory.modules.user;

import static org.assertj.core.api.Assertions.assertThat;

import com.youthmemory.modules.user.service.PendingUserRegistration;
import org.junit.jupiter.api.Test;

class PendingUserRegistrationTest {

    @Test
    void toStringDoesNotExposeIdentityOrCredentialValues() {
        PendingUserRegistration registration = new PendingUserRegistration(
                "真实姓名秘密",
                "昵称秘密",
                "registration-secret@example.com",
                "password-hash-secret",
                (short) 2026,
                "班级秘密",
                "专业秘密");

        assertThat(registration.toString()).doesNotContain(
                "真实姓名秘密",
                "昵称秘密",
                "registration-secret@example.com",
                "password-hash-secret",
                "班级秘密",
                "专业秘密");
    }
}
