package com.youthmemory.modules.admin;

import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.youthmemory.common.exception.BusinessException;
import com.youthmemory.common.security.CurrentUserService;
import com.youthmemory.modules.admin.dto.AdminUserActionRequest;
import com.youthmemory.modules.admin.repository.AdminAuditLogRepository;
import com.youthmemory.modules.admin.service.AdminAuditService;
import com.youthmemory.modules.admin.service.AdminUserGovernanceService;
import com.youthmemory.modules.auth.service.AdmissionRateLimiter;
import com.youthmemory.modules.user.service.UserGovernanceAction;
import com.youthmemory.modules.user.service.UserGovernanceService;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InOrder;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

@ExtendWith(MockitoExtension.class)
class AdminUserGovernanceServiceTest {

    private static final UUID ACTOR_ID = UUID.randomUUID();
    private static final UUID USER_ID = UUID.randomUUID();

    @Mock
    private CurrentUserService currentUserService;

    @Mock
    private UserGovernanceService userGovernanceService;

    @Mock
    private AdminAuditLogRepository adminAuditLogRepository;

    @Mock
    private AdminAuditService adminAuditService;

    @Mock
    private AdmissionRateLimiter admissionRateLimiter;

    private AdminUserGovernanceService service;

    @BeforeEach
    void setUp() {
        service = new AdminUserGovernanceService(
                currentUserService,
                userGovernanceService,
                adminAuditLogRepository,
                adminAuditService,
                admissionRateLimiter);
    }

    @Test
    void rateLimitsAfterAdminCheckAndBeforeStateTransitionThenAppendsAudit() {
        when(adminAuditService.sanitizeReasonSummary("身份核验通过")).thenReturn("身份核验通过");
        when(userGovernanceService.transitionUser(
                        USER_ID, ACTOR_ID, UserGovernanceAction.APPROVE, "身份核验通过"))
                .thenReturn(true);

        service.patchUser(
                ACTOR_ID,
                USER_ID,
                new AdminUserActionRequest(null, "APPROVE", "身份核验通过"),
                "127.0.0.1");

        InOrder order = inOrder(
                currentUserService, admissionRateLimiter, userGovernanceService, adminAuditService);
        order.verify(currentUserService).requireAdmin(ACTOR_ID);
        order.verify(admissionRateLimiter).checkAdminWrite(ACTOR_ID);
        order.verify(userGovernanceService).transitionUser(
                USER_ID, ACTOR_ID, UserGovernanceAction.APPROVE, "身份核验通过");
        order.verify(adminAuditService).append(
                ACTOR_ID, "127.0.0.1", "USER", USER_ID, "APPROVE", "身份核验通过");
    }

    @Test
    void rateLimitFailureDoesNotChangeStateOrAppendAudit() {
        BusinessException rateLimitFailure = new BusinessException(
                com.youthmemory.common.api.ApiResultCode.TOO_MANY_REQUESTS, "请求过于频繁，请稍后再试");
        org.mockito.Mockito.doThrow(rateLimitFailure)
                .when(admissionRateLimiter).checkAdminWrite(ACTOR_ID);

        assertThatThrownBy(() -> service.patchUser(
                        ACTOR_ID,
                        USER_ID,
                        new AdminUserActionRequest(null, "APPROVE", null),
                        "127.0.0.1"))
                .isSameAs(rateLimitFailure);

        verify(userGovernanceService, never()).transitionUser(
                org.mockito.ArgumentMatchers.any(),
                org.mockito.ArgumentMatchers.any(),
                org.mockito.ArgumentMatchers.any(),
                org.mockito.ArgumentMatchers.any());
        verify(adminAuditService, never()).append(
                org.mockito.ArgumentMatchers.any(),
                org.mockito.ArgumentMatchers.any(),
                org.mockito.ArgumentMatchers.any(),
                org.mockito.ArgumentMatchers.any(),
                org.mockito.ArgumentMatchers.any(),
                org.mockito.ArgumentMatchers.any());
    }

    @Test
    void conflictingTransitionDoesNotAppendAudit() {
        when(userGovernanceService.transitionUser(
                        USER_ID, ACTOR_ID, UserGovernanceAction.APPROVE, null))
                .thenReturn(false);

        assertThatThrownBy(() -> service.patchUser(
                        ACTOR_ID,
                        USER_ID,
                        new AdminUserActionRequest(null, "APPROVE", null),
                        "127.0.0.1"))
                .isInstanceOf(BusinessException.class)
                .hasMessage("用户状态已变更，请刷新后重试");

        verify(adminAuditService, never()).append(
                org.mockito.ArgumentMatchers.any(),
                org.mockito.ArgumentMatchers.any(),
                org.mockito.ArgumentMatchers.any(),
                org.mockito.ArgumentMatchers.any(),
                org.mockito.ArgumentMatchers.any(),
                org.mockito.ArgumentMatchers.any());
    }
}
