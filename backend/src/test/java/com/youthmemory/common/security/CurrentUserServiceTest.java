package com.youthmemory.common.security;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.when;

import com.youthmemory.common.api.ApiResultCode;
import com.youthmemory.common.exception.BusinessException;
import com.youthmemory.modules.user.service.UserAccountService;
import com.youthmemory.modules.user.service.UserAccountSnapshot;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

@ExtendWith(MockitoExtension.class)
class CurrentUserServiceTest {

    private static final UUID USER_ID = UUID.fromString("00000000-0000-0000-0000-000000000101");

    @Mock
    private UserAccountService userAccountService;

    @Test
    void requireActiveReturnsCurrentUserForActiveAccount() {
        when(userAccountService.findById(USER_ID))
                .thenReturn(Optional.of(new UserAccountSnapshot(USER_ID, "hash", "USER", "ACTIVE", null)));

        CurrentUser currentUser = new CurrentUserService(userAccountService).requireActive(USER_ID);

        assertThat(currentUser.userId()).isEqualTo(USER_ID);
        assertThat(currentUser.role()).isEqualTo("USER");
        assertThat(currentUser.accountStatus()).isEqualTo("ACTIVE");
        assertThat(currentUser.admin()).isFalse();
    }

    @Test
    void requireActiveRejectsPendingAccount() {
        when(userAccountService.findById(USER_ID))
                .thenReturn(Optional.of(new UserAccountSnapshot(USER_ID, "hash", "USER", "PENDING", null)));

        assertThatThrownBy(() -> new CurrentUserService(userAccountService).requireActive(USER_ID))
                .isInstanceOfSatisfying(BusinessException.class, exception ->
                        assertThat(exception.getResultCode()).isEqualTo(ApiResultCode.ACCOUNT_NOT_ACTIVE));
    }

    @Test
    void requireActiveRejectsMissingAccount() {
        when(userAccountService.findById(USER_ID)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> new CurrentUserService(userAccountService).requireActive(USER_ID))
                .isInstanceOfSatisfying(BusinessException.class, exception ->
                        assertThat(exception.getResultCode()).isEqualTo(ApiResultCode.UNAUTHORIZED));
    }

    @ParameterizedTest
    @ValueSource(strings = {"ACTIVE", "PENDING", "REJECTED"})
    void requireSelfProfileAccessAllowsAuthenticatedProfileStatuses(String status) {
        when(userAccountService.findById(USER_ID))
                .thenReturn(Optional.of(new UserAccountSnapshot(USER_ID, "hash", "USER", status, null)));

        CurrentUser currentUser = new CurrentUserService(userAccountService).requireSelfProfileAccess(USER_ID);

        assertThat(currentUser.accountStatus()).isEqualTo(status);
    }

    @ParameterizedTest
    @ValueSource(strings = {"DISABLED", "DELETED"})
    void requireSelfProfileAccessRejectsImmediatelyRevokedStatuses(String status) {
        when(userAccountService.findById(USER_ID))
                .thenReturn(Optional.of(new UserAccountSnapshot(USER_ID, "hash", "USER", status, null)));

        assertThatThrownBy(() -> new CurrentUserService(userAccountService).requireSelfProfileAccess(USER_ID))
                .isInstanceOfSatisfying(BusinessException.class, exception ->
                        assertThat(exception.getResultCode()).isEqualTo(ApiResultCode.ACCOUNT_NOT_ACTIVE));
    }

    @Test
    void requireSelfProfileAccessRejectsMissingAccount() {
        when(userAccountService.findById(USER_ID)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> new CurrentUserService(userAccountService).requireSelfProfileAccess(USER_ID))
                .isInstanceOfSatisfying(BusinessException.class, exception ->
                        assertThat(exception.getResultCode()).isEqualTo(ApiResultCode.UNAUTHORIZED));
    }

    @Test
    void requireAdminRejectsNonAdminAccount() {
        when(userAccountService.findById(USER_ID))
                .thenReturn(Optional.of(new UserAccountSnapshot(USER_ID, "hash", "USER", "ACTIVE", null)));

        assertThatThrownBy(() -> new CurrentUserService(userAccountService).requireAdmin(USER_ID))
                .isInstanceOfSatisfying(BusinessException.class, exception ->
                        assertThat(exception.getResultCode()).isEqualTo(ApiResultCode.FORBIDDEN));
    }

    @Test
    void requireAdminReturnsAdminAccount() {
        when(userAccountService.findById(USER_ID))
                .thenReturn(Optional.of(new UserAccountSnapshot(USER_ID, "hash", "ADMIN", "ACTIVE", null)));

        CurrentUser currentUser = new CurrentUserService(userAccountService).requireAdmin(USER_ID);

        assertThat(currentUser.admin()).isTrue();
        assertThat(currentUser.userId()).isEqualTo(USER_ID);
    }
}
