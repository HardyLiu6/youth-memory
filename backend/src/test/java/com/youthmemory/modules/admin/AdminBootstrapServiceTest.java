package com.youthmemory.modules.admin;

import static org.mockito.Mockito.verify;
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
        properties.setPassword("admin123456");
        when(passwordEncoder.encode("admin123456")).thenReturn("bcrypt-hash");
        when(userAccountService.bootstrapInitialAdmin("admin@example.com", "bcrypt-hash")).thenReturn(true);

        new AdminBootstrapService(properties, userAccountService, passwordEncoder).bootstrapAdmin();

        verify(userAccountService).bootstrapInitialAdmin("admin@example.com", "bcrypt-hash");
    }

    @Test
    void skipsBootstrapWhenAnotherAdministratorAlreadyExists() {
        AdminBootstrapProperties properties = new AdminBootstrapProperties();
        properties.setEnabled(true);
        properties.setEmail("admin@example.com");
        properties.setPassword("admin123456");
        when(passwordEncoder.encode("admin123456")).thenReturn("bcrypt-hash");
        when(userAccountService.bootstrapInitialAdmin("admin@example.com", "bcrypt-hash")).thenReturn(false);

        new AdminBootstrapService(properties, userAccountService, passwordEncoder).bootstrapAdmin();

        verify(userAccountService).bootstrapInitialAdmin("admin@example.com", "bcrypt-hash");
    }
}
