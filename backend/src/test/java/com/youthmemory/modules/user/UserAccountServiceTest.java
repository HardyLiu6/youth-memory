package com.youthmemory.modules.user;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.youthmemory.modules.user.entity.UserEntity;
import com.youthmemory.modules.user.repository.UserRepository;
import com.youthmemory.modules.user.service.PendingUserRegistration;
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
    void createPendingUserBuildsInternalEntityFromRegistrationData() {
        PendingUserRegistration registration = new PendingUserRegistration(
                "张三",
                "三三",
                "new.user@example.com",
                "bcrypt-hash",
                (short) 2026,
                "计科一班",
                "计算机科学与技术");

        new UserAccountService(userRepository).createPendingUser(registration);

        ArgumentCaptor<UserEntity> captor = ArgumentCaptor.forClass(UserEntity.class);
        verify(userRepository).insert(captor.capture());
        UserEntity user = captor.getValue();
        assertThat(user.getId()).isNotNull();
        assertThat(user.getRealName()).isEqualTo("张三");
        assertThat(user.getNickname()).isEqualTo("三三");
        assertThat(user.getEmailNormalized()).isEqualTo("new.user@example.com");
        assertThat(user.getPasswordHash()).isEqualTo("bcrypt-hash");
        assertThat(user.getRole()).isEqualTo("USER");
        assertThat(user.getAccountStatus()).isEqualTo("PENDING");
        assertThat(user.getGraduationYear()).isEqualTo((short) 2026);
        assertThat(user.getClassName()).isEqualTo("计科一班");
        assertThat(user.getMajor()).isEqualTo("计算机科学与技术");
        assertThat(user.getDirectoryVisible()).isFalse();
        assertThat(user.getShowRealName()).isFalse();
        assertThat(user.getShowAvatar()).isFalse();
        assertThat(user.getReapplyCount()).isZero();
    }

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
