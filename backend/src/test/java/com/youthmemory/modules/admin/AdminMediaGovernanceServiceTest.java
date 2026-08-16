package com.youthmemory.modules.admin;

import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.youthmemory.common.api.ApiResultCode;
import com.youthmemory.common.exception.BusinessException;
import com.youthmemory.common.security.CurrentUserService;
import com.youthmemory.modules.admin.dto.AdminMediaActionRequest;
import com.youthmemory.modules.admin.service.AdminAuditService;
import com.youthmemory.modules.admin.service.AdminMediaGovernanceService;
import com.youthmemory.modules.auth.service.AdmissionRateLimiter;
import com.youthmemory.modules.media.service.MediaGovernanceService;
import com.youthmemory.modules.user.card.UserCardStyleService;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InOrder;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

@ExtendWith(MockitoExtension.class)
class AdminMediaGovernanceServiceTest {
    private static final UUID ACTOR_ID = UUID.randomUUID();
    private static final UUID ASSET_ID = UUID.randomUUID();
    @Mock private CurrentUserService currentUserService;
    @Mock private MediaGovernanceService mediaGovernanceService;
    @Mock private AdminAuditService adminAuditService;
    @Mock private AdmissionRateLimiter admissionRateLimiter;
    @Mock private UserCardStyleService cardStyleService;
    private AdminMediaGovernanceService service;

    @BeforeEach
    void setUp() {
        service = new AdminMediaGovernanceService(
                currentUserService, mediaGovernanceService, cardStyleService,
                adminAuditService, admissionRateLimiter);
    }

    @Test
    void collectionPatchAuthorizesBeforeParsingUuid() {
        BusinessException forbidden = new BusinessException(ApiResultCode.FORBIDDEN);
        doThrow(forbidden).when(currentUserService).requireAdmin(ACTOR_ID);

        assertThatThrownBy(() -> service.delete(ACTOR_ID,
                new AdminMediaActionRequest("not-a-uuid", "DELETE", "secret@example.com"), "127.0.0.1"))
                .isSameAs(forbidden);

        verify(admissionRateLimiter, never()).checkAdminWrite(any());
        verify(mediaGovernanceService, never()).scheduleDeletion(any());
        verify(adminAuditService, never()).append(any(), any(), any(), any(), any(), any());
    }

    @Test
    void authorizedDeleteRateLimitsTransitionsThenAudits() {
        when(adminAuditService.sanitizeReasonSummary("联系 secret@example.com")).thenReturn("联系 [email]");
        when(mediaGovernanceService.scheduleDeletion(ASSET_ID)).thenReturn(true);

        service.delete(ACTOR_ID, ASSET_ID,
                new AdminMediaActionRequest(null, " delete ", "联系 secret@example.com"), "127.0.0.1");

        InOrder order = inOrder(currentUserService, admissionRateLimiter, cardStyleService,
                mediaGovernanceService, adminAuditService);
        order.verify(currentUserService).requireAdmin(ACTOR_ID);
        order.verify(admissionRateLimiter).checkAdminWrite(ACTOR_ID);
        order.verify(adminAuditService).append(ACTOR_ID, "127.0.0.1", "MEDIA_ASSET", ASSET_ID,
                "MEDIA_DELETE", "联系 [email]");
        order.verify(cardStyleService).detachBackgroundForMediaDeletion(ASSET_ID, ACTOR_ID);
        order.verify(mediaGovernanceService).scheduleDeletion(ASSET_ID);
    }

    @Test
    void repeatedOrConcurrentDeleteConflictsAfterTransactionalAuditInsert() {
        when(adminAuditService.sanitizeReasonSummary("重复操作")).thenReturn("重复操作");
        when(mediaGovernanceService.scheduleDeletion(ASSET_ID)).thenReturn(false);

        assertThatThrownBy(() -> service.delete(ACTOR_ID, ASSET_ID,
                new AdminMediaActionRequest(null, "DELETE", "重复操作"), "127.0.0.1"))
                .isInstanceOf(BusinessException.class)
                .extracting(error -> ((BusinessException) error).getResultCode())
                .isEqualTo(ApiResultCode.CONFLICT);
        verify(adminAuditService).append(ACTOR_ID, "127.0.0.1", "MEDIA_ASSET", ASSET_ID,
                "MEDIA_DELETE", "重复操作");
    }

    @Test
    void deleteRequiresReasonBeforeAnyWriteSideEffect() {
        assertThatThrownBy(() -> service.delete(ACTOR_ID, ASSET_ID,
                new AdminMediaActionRequest(null, "DELETE", "   "), "127.0.0.1"))
                .isInstanceOf(BusinessException.class)
                .hasMessage("请填写操作原因");

        verify(admissionRateLimiter, never()).checkAdminWrite(any());
        verify(mediaGovernanceService, never()).scheduleDeletion(any());
        verify(adminAuditService, never()).append(any(), any(), any(), any(), any(), any());
    }
}
