package com.youthmemory.modules.admin;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.youthmemory.modules.admin.config.AdminBootstrapProperties;
import com.youthmemory.modules.admin.service.AdminBootstrapService;
import com.youthmemory.modules.user.entity.UserEntity;
import com.youthmemory.modules.user.repository.UserRepository;
import java.util.Optional;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.crypto.password.PasswordEncoder;

@ExtendWith(MockitoExtension.class)
class AdminBootstrapServiceTest {

    @Mock
    private UserRepository userRepository;

    @Mock
    private PasswordEncoder passwordEncoder;

    @Test
    void createsActiveAdminWithConfiguredPasswordWhenMissing() {
        AdminBootstrapProperties properties = new AdminBootstrapProperties();
        properties.setEnabled(true);
        properties.setEmail(" Admin@Example.COM ");
        properties.setPassword("admin123456");
        when(userRepository.findByEmailNormalized("admin@example.com")).thenReturn(Optional.empty());
        when(passwordEncoder.encode("admin123456")).thenReturn("bcrypt-hash");

        new AdminBootstrapService(properties, userRepository, passwordEncoder).bootstrapAdmin();

        ArgumentCaptor<UserEntity> captor = ArgumentCaptor.forClass(UserEntity.class);
        verify(userRepository).insert(captor.capture());
        UserEntity admin = captor.getValue();
        assertThat(admin.getId()).isNotNull();
        assertThat(admin.getRealName()).isEqualTo("系统管理员");
        assertThat(admin.getNickname()).isEqualTo("管理员");
        assertThat(admin.getEmailNormalized()).isEqualTo("admin@example.com");
        assertThat(admin.getPasswordHash()).isEqualTo("bcrypt-hash");
        assertThat(admin.getRole()).isEqualTo("ADMIN");
        assertThat(admin.getAccountStatus()).isEqualTo("ACTIVE");
        assertThat(admin.getDirectoryVisible()).isFalse();
        assertThat(admin.getShowRealName()).isFalse();
        assertThat(admin.getShowAvatar()).isFalse();
    }

    @Test
    void skipsBootstrapWhenAdminAlreadyExists() {
        AdminBootstrapProperties properties = new AdminBootstrapProperties();
        properties.setEnabled(true);
        properties.setEmail("admin@example.com");
        properties.setPassword("admin123456");
        when(userRepository.findByEmailNormalized("admin@example.com"))
                .thenReturn(Optional.of(new UserEntity()));

        new AdminBootstrapService(properties, userRepository, passwordEncoder).bootstrapAdmin();

        verify(userRepository, never()).insert(any());
    }
}
