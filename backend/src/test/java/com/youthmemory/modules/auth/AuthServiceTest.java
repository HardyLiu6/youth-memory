package com.youthmemory.modules.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.when;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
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

    private static final String SENSITIVE_PASSWORD_HASH = "sensitive-password-hash";
    private static final ObjectMapper OBJECT_MAPPER = new ObjectMapper();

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
    void activeAdminReceivesMemberAndAdministrationCapabilitiesWithoutCredentials() throws JsonProcessingException {
        UUID adminId = UUID.fromString("00000000-0000-0000-0000-000000000301");
        when(userAccountService.findById(adminId)).thenReturn(Optional.of(new UserAccountSnapshot(
                adminId, SENSITIVE_PASSWORD_HASH, "ADMIN", "ACTIVE", null)));

        CurrentAccountResponse response = authService.currentAccount(adminId);

        assertThat(response.capabilities()).containsExactly("food-map", "classmates", "profile", "admin");
        assertSerializedResponseDoesNotExposeCredentials(response);
    }

    @Test
    void activeUserReceivesOnlyMemberCapabilities() throws JsonProcessingException {
        UUID userId = UUID.fromString("00000000-0000-0000-0000-000000000101");
        when(userAccountService.findById(userId)).thenReturn(Optional.of(new UserAccountSnapshot(
                userId, SENSITIVE_PASSWORD_HASH, "USER", "ACTIVE", null)));

        CurrentAccountResponse response = authService.currentAccount(userId);

        assertThat(response.capabilities()).isEqualTo(List.of("food-map", "classmates", "profile"));
        assertSerializedResponseDoesNotExposeCredentials(response);
    }

    private static void assertSerializedResponseDoesNotExposeCredentials(CurrentAccountResponse response)
            throws JsonProcessingException {
        String json = OBJECT_MAPPER.writeValueAsString(response);

        assertThat(json)
                .doesNotContain("\"passwordHash\"")
                .doesNotContain("\"password\"")
                .doesNotContain("\"email\"")
                .doesNotContain(SENSITIVE_PASSWORD_HASH);
    }
}
