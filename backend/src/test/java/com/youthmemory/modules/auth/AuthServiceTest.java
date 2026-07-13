package com.youthmemory.modules.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.when;

import com.youthmemory.modules.auth.dto.CurrentAccountResponse;
import com.youthmemory.modules.auth.service.AdmissionRateLimiter;
import com.youthmemory.modules.auth.service.AuthService;
import com.youthmemory.modules.auth.service.JwtTokenService;
import com.youthmemory.modules.user.service.UserAccountService;
import com.youthmemory.modules.user.service.UserAccountSnapshot;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.crypto.password.PasswordEncoder;

@ExtendWith(MockitoExtension.class)
class AuthServiceTest {

    @Mock
    private UserAccountService userAccountService;

    @Mock
    private PasswordEncoder passwordEncoder;

    @Mock
    private JwtTokenService jwtTokenService;

    @Mock
    private AdmissionRateLimiter admissionRateLimiter;

    @InjectMocks
    private AuthService authService;

    @Test
    void activeAdminReceivesMemberAndAdministrationCapabilitiesWithoutCredentials() {
        UUID adminId = UUID.fromString("00000000-0000-0000-0000-000000000301");
        when(userAccountService.findById(adminId)).thenReturn(Optional.of(new UserAccountSnapshot(
                adminId, "sensitive-password-hash", "ADMIN", "ACTIVE", null)));

        CurrentAccountResponse response = authService.currentAccount(adminId);

        assertThat(response.capabilities()).containsExactly("food-map", "classmates", "profile", "admin");
        assertThat(response.toString()).doesNotContain("sensitive-password-hash");
    }

    @Test
    void activeUserReceivesOnlyMemberCapabilities() {
        UUID userId = UUID.fromString("00000000-0000-0000-0000-000000000101");
        when(userAccountService.findById(userId)).thenReturn(Optional.of(new UserAccountSnapshot(
                userId, "sensitive-password-hash", "USER", "ACTIVE", null)));

        CurrentAccountResponse response = authService.currentAccount(userId);

        assertThat(response.capabilities()).isEqualTo(List.of("food-map", "classmates", "profile"));
        assertThat(response.toString()).doesNotContain("sensitive-password-hash");
    }
}
