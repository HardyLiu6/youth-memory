package com.youthmemory.modules.admin;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.youthmemory.common.exception.BusinessException;
import com.youthmemory.common.api.ApiResultCode;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.youthmemory.modules.admin.entity.AdminAuditLogEntity;
import com.youthmemory.common.security.CurrentUserService;
import com.youthmemory.modules.admin.dto.AdminUserActionRequest;
import com.youthmemory.modules.admin.repository.AdminAuditLogRepository;
import com.youthmemory.modules.admin.service.AdminAuditService;
import com.youthmemory.modules.admin.service.AdminUserGovernanceService;
import com.youthmemory.modules.auth.service.AdmissionRateLimiter;
import com.youthmemory.modules.user.service.UserGovernanceAction;
import com.youthmemory.modules.user.service.UserGovernanceService;
import java.util.UUID;
import java.util.List;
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

    @Test
    void disableRequiresReasonBeforeAnyWriteSideEffect() {
        assertThatThrownBy(() -> service.patchUser(ACTOR_ID, USER_ID,
                new AdminUserActionRequest(null, "DISABLE", "   "), "127.0.0.1"))
                .isInstanceOf(BusinessException.class)
                .hasMessage("请填写操作原因");

        verify(admissionRateLimiter, never()).checkAdminWrite(any());
        verify(userGovernanceService, never()).transitionUser(any(), any(), any(), any());
        verify(adminAuditService, never()).append(any(), any(), any(), any(), any(), any());
    }

    @Test
    void blankAuditFiltersAndPagesAreNormalized() {
        when(adminAuditLogRepository.page(null, null, null, 1, 20)).thenReturn(new Page<>(1, 20, 0));

        var response = service.listAuditLogs(ACTOR_ID, " ", " ", " ", 0, 0);

        assertThat(response.page()).isEqualTo(1);
        assertThat(response.pageSize()).isEqualTo(20);
        verify(adminAuditLogRepository).page(null, null, null, 1, 20);
    }

    @org.junit.jupiter.params.ParameterizedTest
    @org.junit.jupiter.params.provider.MethodSource("auditSummaries")
    void mapsAuditActionsToSafeSummaries(String action, String expected) {
        AdminAuditLogEntity log = new AdminAuditLogEntity();
        log.setId(UUID.randomUUID());
        log.setActorId(ACTOR_ID);
        log.setTargetType("USER");
        log.setTargetId(USER_ID);
        log.setAction(action);
        Page<AdminAuditLogEntity> page = new Page<>(1, 20, 1);
        page.setRecords(List.of(log));
        when(adminAuditLogRepository.page(null, null, null, 1, 20)).thenReturn(page);

        var response = service.listAuditLogs(ACTOR_ID, null, null, null, 1, 20);

        assertThat(response.items().getFirst().reasonSummary()).isEqualTo(expected);
    }

    @org.junit.jupiter.params.ParameterizedTest
    @org.junit.jupiter.params.provider.MethodSource("invalidAuditFilters")
    void invalidAuditFiltersFailBeforeQuery(String targetType, String targetId, String action) {
        assertThatThrownBy(() -> service.listAuditLogs(ACTOR_ID, targetType, targetId, action, 1, 20))
                .isInstanceOfSatisfying(BusinessException.class,
                        exception -> assertThat(exception.getResultCode()).isEqualTo(ApiResultCode.BAD_REQUEST));
        verify(adminAuditLogRepository, never()).page(any(), any(), any(),
                org.mockito.ArgumentMatchers.anyInt(), org.mockito.ArgumentMatchers.anyInt());
    }

    @org.junit.jupiter.params.ParameterizedTest
    @org.junit.jupiter.params.provider.NullAndEmptySource
    @org.junit.jupiter.params.provider.ValueSource(strings = {"   ", "not-a-uuid"})
    void collectionPatchRejectsInvalidUserIdWithoutAnySideEffect(String userId) {
        assertThatThrownBy(() -> service.patchUser(ACTOR_ID,
                new AdminUserActionRequest(userId, "APPROVE", null), "127.0.0.1"))
                .isInstanceOfSatisfying(BusinessException.class,
                        exception -> assertThat(exception.getResultCode()).isEqualTo(ApiResultCode.BAD_REQUEST));
        verify(currentUserService, never()).requireAdmin(any());
        verify(admissionRateLimiter, never()).checkAdminWrite(any());
        verify(userGovernanceService, never()).transitionUser(any(), any(), any(), any());
        verify(adminAuditService, never()).append(any(), any(), any(), any(), any(), any());
    }

    private static java.util.stream.Stream<org.junit.jupiter.params.provider.Arguments> auditSummaries() {
        return java.util.stream.Stream.of(
                org.junit.jupiter.params.provider.Arguments.of(null, null),
                org.junit.jupiter.params.provider.Arguments.of("UNKNOWN", null),
                org.junit.jupiter.params.provider.Arguments.of("DISABLE", "账号已禁用"),
                org.junit.jupiter.params.provider.Arguments.of("ENABLE", "账号已恢复"),
                org.junit.jupiter.params.provider.Arguments.of("HIDE", "内容已隐藏"),
                org.junit.jupiter.params.provider.Arguments.of("RESTORE", "内容已恢复"),
                org.junit.jupiter.params.provider.Arguments.of("INVITE_CREATE", "邀请码已创建"),
                org.junit.jupiter.params.provider.Arguments.of("DELETE_REQUEST", "删除请求已处理"),
                org.junit.jupiter.params.provider.Arguments.of("MEDIA_DELETE", "媒体已删除"));
    }

    private static java.util.stream.Stream<org.junit.jupiter.params.provider.Arguments> invalidAuditFilters() {
        return java.util.stream.Stream.of(
                org.junit.jupiter.params.provider.Arguments.of("UNKNOWN", null, null),
                org.junit.jupiter.params.provider.Arguments.of(null, "not-a-uuid", null),
                org.junit.jupiter.params.provider.Arguments.of(null, null, "UNKNOWN"));
    }
}
