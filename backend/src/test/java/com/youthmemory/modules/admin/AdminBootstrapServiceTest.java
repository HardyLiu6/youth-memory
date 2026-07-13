package com.youthmemory.modules.admin;

import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.youthmemory.modules.admin.config.AdminBootstrapProperties;
import com.youthmemory.modules.admin.service.AdminBootstrapService;
import com.youthmemory.modules.user.service.UserAccountService;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.crypto.password.PasswordEncoder;

@ExtendWith(MockitoExtension.class)
class AdminBootstrapServiceTest {

    @Mock
    private UserAccountService userAccountService;

    @Mock
    private PasswordEncoder passwordEncoder;

    @Test
    void createsInitialAdminWithConfiguredPasswordWhenNoAdministratorExists() {
        AdminBootstrapProperties properties = new AdminBootstrapProperties();
        properties.setEnabled(true);
        properties.setEmail(" Admin@Example.COM ");
        properties.setPassword("local-test-password");
        when(passwordEncoder.encode("local-test-password")).thenReturn("bcrypt-hash");
        when(userAccountService.bootstrapInitialAdmin("admin@example.com", "bcrypt-hash")).thenReturn(true);

        new AdminBootstrapService(properties, userAccountService, passwordEncoder).bootstrapAdmin();

        verify(userAccountService).bootstrapInitialAdmin("admin@example.com", "bcrypt-hash");
    }

    @Test
    void skipsBootstrapWhenAnotherAdministratorAlreadyExists() {
        AdminBootstrapProperties properties = new AdminBootstrapProperties();
        properties.setEnabled(true);
        properties.setEmail("admin@example.com");
        properties.setPassword("local-test-password");
        when(passwordEncoder.encode("local-test-password")).thenReturn("bcrypt-hash");
        when(userAccountService.bootstrapInitialAdmin("admin@example.com", "bcrypt-hash")).thenReturn(false);

        new AdminBootstrapService(properties, userAccountService, passwordEncoder).bootstrapAdmin();

        verify(userAccountService).bootstrapInitialAdmin("admin@example.com", "bcrypt-hash");
    }

    @org.junit.jupiter.params.ParameterizedTest
    @org.junit.jupiter.params.provider.MethodSource("disabledConfigurations")
    void incompleteOrDisabledConfigurationHasNoSideEffects(boolean enabled, String email, String password) {
        AdminBootstrapProperties properties = new AdminBootstrapProperties();
        properties.setEnabled(enabled);
        properties.setEmail(email);
        properties.setPassword(password);

        new AdminBootstrapService(properties, userAccountService, passwordEncoder).bootstrapAdmin();

        verifyNoInteractions(userAccountService, passwordEncoder);
    }

    private static java.util.stream.Stream<org.junit.jupiter.params.provider.Arguments> disabledConfigurations() {
        return java.util.stream.Stream.of(
                org.junit.jupiter.params.provider.Arguments.of(false, "admin@example.com", "password"),
                org.junit.jupiter.params.provider.Arguments.of(true, null, "password"),
                org.junit.jupiter.params.provider.Arguments.of(true, "   ", "password"),
                org.junit.jupiter.params.provider.Arguments.of(true, "admin@example.com", null),
                org.junit.jupiter.params.provider.Arguments.of(true, "admin@example.com", "   "));
    }
}
