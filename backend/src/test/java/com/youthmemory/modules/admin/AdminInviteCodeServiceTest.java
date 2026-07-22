package com.youthmemory.modules.admin;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.youthmemory.common.api.ApiResultCode;
import com.youthmemory.common.api.PageResponse;
import com.youthmemory.common.exception.BusinessException;
import com.youthmemory.common.security.CurrentUser;
import com.youthmemory.common.security.CurrentUserService;
import com.youthmemory.modules.admin.dto.AdminInviteCodeCreateRequest;
import com.youthmemory.modules.admin.dto.AdminInviteCodeDisableRequest;
import com.youthmemory.modules.admin.service.AdminAuditService;
import com.youthmemory.modules.admin.service.AdminInviteCodeService;
import com.youthmemory.modules.auth.service.AdmissionRateLimiter;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;
import com.youthmemory.modules.invite.dto.InviteCodeGovernanceCreateResult;
import com.youthmemory.modules.invite.dto.InviteCodeGovernanceView;
import com.youthmemory.modules.invite.service.InviteCodeGovernanceService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InOrder;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

@ExtendWith(MockitoExtension.class)
class AdminInviteCodeServiceTest {

    private static final UUID ADMIN_ID = UUID.fromString("00000000-0000-0000-0000-000000000501");
    private static final UUID INVITE_ID = UUID.fromString("00000000-0000-0000-0000-000000000511");
    private static final Instant NOW = Instant.parse("2026-07-12T03:00:00Z");

    @Mock
    private CurrentUserService currentUserService;
    @Mock
    private InviteCodeGovernanceService inviteCodeGovernanceService;
    @Mock
    private AdmissionRateLimiter admissionRateLimiter;
    @Mock
    private AdminAuditService adminAuditService;

    private AdminInviteCodeService service;

    @BeforeEach
    void setUp() {
        service = new AdminInviteCodeService(
                currentUserService,
                inviteCodeGovernanceService,
                admissionRateLimiter,
                adminAuditService);
    }

    @Test
    void createAuthorizesLimitsDelegatesAndAuditsAfterInviteCreation() {
        when(currentUserService.requireAdmin(ADMIN_ID)).thenReturn(new CurrentUser(ADMIN_ID, "ADMIN", "ACTIVE"));
        when(adminAuditService.sanitizeReasonSummary("校友活动批次")).thenReturn("校友活动批次");
        OffsetDateTime now = NOW.atOffset(ZoneOffset.UTC);
        when(inviteCodeGovernanceService.create(3, null, "校友活动批次", ADMIN_ID))
                .thenReturn(new InviteCodeGovernanceCreateResult(
                        INVITE_ID, "safe-once-code-123456", 3, null, now));
        AdminInviteCodeCreateRequest request = new AdminInviteCodeCreateRequest(3, null, "校友活动批次");

        var response = service.create(ADMIN_ID, request, "192.168.1.27");

        assertThat(response.plaintext()).isEqualTo("safe-once-code-123456");
        InOrder order = inOrder(
                currentUserService, admissionRateLimiter, inviteCodeGovernanceService, adminAuditService);
        order.verify(currentUserService).requireAdmin(ADMIN_ID);
        order.verify(admissionRateLimiter).checkAdminWrite(ADMIN_ID);
        order.verify(inviteCodeGovernanceService).create(3, null, "校友活动批次", ADMIN_ID);
        order.verify(adminAuditService).append(
                ADMIN_ID, "192.168.1.27", "INVITE_CODE", INVITE_ID, "INVITE_CREATE", "校友活动批次");
    }

    @Test
    void authorizationHappensBeforeWriteRateLimit() {
        when(currentUserService.requireAdmin(ADMIN_ID))
                .thenThrow(new BusinessException(ApiResultCode.FORBIDDEN));

        assertThatThrownBy(() -> service.create(
                ADMIN_ID, new AdminInviteCodeCreateRequest(1, null, null), "192.168.1.27"))
                .isInstanceOf(BusinessException.class)
                .extracting(error -> ((BusinessException) error).getResultCode())
                .isEqualTo(ApiResultCode.FORBIDDEN);

        verify(admissionRateLimiter, never()).checkAdminWrite(any());
        verify(inviteCodeGovernanceService, never()).create(any(Integer.class), any(), any(), any());
    }

    @Test
    void staleDisableReturnsConflictWithoutAudit() {
        when(currentUserService.requireAdmin(ADMIN_ID)).thenReturn(new CurrentUser(ADMIN_ID, "ADMIN", "ACTIVE"));
        when(inviteCodeGovernanceService.disable(INVITE_ID, ADMIN_ID)).thenReturn(false);

        assertThatThrownBy(() -> service.disable(
                ADMIN_ID, INVITE_ID, new AdminInviteCodeDisableRequest(null, "重复操作"), "192.168.1.27"))
                .isInstanceOf(BusinessException.class)
                .extracting(error -> ((BusinessException) error).getResultCode())
                .isEqualTo(ApiResultCode.CONFLICT);

        verify(adminAuditService, never()).append(any(), any(), any(), any(), any(), any());
    }

    @Test
    void listNormalizesPageSizeAndMapsEntitiesWithoutSecrets() {
        when(currentUserService.requireAdmin(ADMIN_ID)).thenReturn(new CurrentUser(ADMIN_ID, "ADMIN", "ACTIVE"));
        InviteCodeGovernanceView view = new InviteCodeGovernanceView(
                INVITE_ID, 1, 0, null, false, null, null, NOW.atOffset(ZoneOffset.UTC));
        when(inviteCodeGovernanceService.list(false, 1, 50))
                .thenReturn(PageResponse.of(List.of(view), 1, 50, 1));

        var response = service.list(ADMIN_ID, false, 0, 500);

        assertThat(response.page()).isEqualTo(1);
        assertThat(response.pageSize()).isEqualTo(50);
        verify(inviteCodeGovernanceService).list(false, 1, 50);
    }

    @org.junit.jupiter.params.ParameterizedTest
    @org.junit.jupiter.params.provider.CsvSource({"0,20", "-1,20", "1,1", "51,50"})
    void listNormalizesPageSizes(int requested, int expected) {
        when(inviteCodeGovernanceService.list(null, 1, expected))
                .thenReturn(PageResponse.of(List.of(), 1, expected, 0));

        service.list(ADMIN_ID, null, -3, requested);

        verify(inviteCodeGovernanceService).list(null, 1, expected);
    }

    @org.junit.jupiter.params.ParameterizedTest
    @org.junit.jupiter.params.provider.NullAndEmptySource
    @org.junit.jupiter.params.provider.ValueSource(strings = {"not-a-uuid"})
    void collectionDisableRejectsInvalidIdWithoutSideEffects(String id) {
        assertThatThrownBy(() -> service.disable(ADMIN_ID,
                new AdminInviteCodeDisableRequest(id, "DISABLE", null), "127.0.0.1"))
                .isInstanceOfSatisfying(BusinessException.class,
                        exception -> assertThat(exception.getResultCode()).isEqualTo(ApiResultCode.BAD_REQUEST));
        verifyNoWriteSideEffects();
    }

    @org.junit.jupiter.params.ParameterizedTest
    @org.junit.jupiter.params.provider.NullAndEmptySource
    @org.junit.jupiter.params.provider.ValueSource(strings = {"ENABLE", "DELETE"})
    void disableRejectsUnsupportedActionWithoutGovernanceWrite(String action) {
        assertThatThrownBy(() -> service.disable(ADMIN_ID, INVITE_ID,
                new AdminInviteCodeDisableRequest(null, action, null), "127.0.0.1"))
                .isInstanceOfSatisfying(BusinessException.class,
                        exception -> assertThat(exception.getResultCode()).isEqualTo(ApiResultCode.BAD_REQUEST));
        verify(inviteCodeGovernanceService, never()).disable(any(), any());
        verify(adminAuditService, never()).append(any(), any(), any(), any(), any(), any());
    }

    @Test
    void disableRequiresReasonBeforeAnyWriteSideEffect() {
        assertThatThrownBy(() -> service.disable(ADMIN_ID, INVITE_ID,
                new AdminInviteCodeDisableRequest(null, "DISABLE", "   "), "127.0.0.1"))
                .isInstanceOf(BusinessException.class)
                .hasMessage("请填写操作原因");

        verifyNoWriteSideEffects();
    }

    private void verifyNoWriteSideEffects() {
        verify(admissionRateLimiter, never()).checkAdminWrite(any());
        verify(inviteCodeGovernanceService, never()).disable(any(), any());
        verify(adminAuditService, never()).append(any(), any(), any(), any(), any(), any());
    }
}
