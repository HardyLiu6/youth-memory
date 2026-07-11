package com.youthmemory.modules.user;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.youthmemory.modules.user.entity.UserEntity;
import com.youthmemory.modules.user.repository.UserRepository;
import com.youthmemory.modules.user.service.UserAccountService;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

@ExtendWith(MockitoExtension.class)
class UserAccountServiceTest {

    @Mock
    private UserRepository userRepository;

    @Test
    void bootstrapInitialAdminBuildsAnActiveHiddenAdminAndDelegatesAtomically() {
        when(userRepository.createInitialAdminIfAbsent(any(UserEntity.class))).thenReturn(true);

        boolean created = new UserAccountService(userRepository)
                .bootstrapInitialAdmin("admin@example.com", "bcrypt-hash");

        assertThat(created).isTrue();
        ArgumentCaptor<UserEntity> captor = ArgumentCaptor.forClass(UserEntity.class);
        verify(userRepository).createInitialAdminIfAbsent(captor.capture());
        UserEntity admin = captor.getValue();
        assertThat(admin.getId()).isNotNull();
        assertThat(admin.getRealName()).isEqualTo("系统管理员");
        assertThat(admin.getNickname()).isEqualTo("管理员");
        assertThat(admin.getEmailNormalized()).isEqualTo("admin@example.com");
        assertThat(admin.getPasswordHash()).isEqualTo("bcrypt-hash");
        assertThat(admin.getRole()).isEqualTo("ADMIN");
        assertThat(admin.getAccountStatus()).isEqualTo("ACTIVE");
        assertThat(admin.getApprovedAt()).isNotNull();
        assertThat(admin.getDirectoryVisible()).isFalse();
        assertThat(admin.getShowRealName()).isFalse();
        assertThat(admin.getShowAvatar()).isFalse();
    }

    @Test
    void bootstrapInitialAdminReturnsFalseWhenTheAtomicRepositoryCheckFindsAnAdministrator() {
        when(userRepository.createInitialAdminIfAbsent(any(UserEntity.class))).thenReturn(false);

        boolean created = new UserAccountService(userRepository)
                .bootstrapInitialAdmin("admin@example.com", "bcrypt-hash");

        assertThat(created).isFalse();
    }
}
