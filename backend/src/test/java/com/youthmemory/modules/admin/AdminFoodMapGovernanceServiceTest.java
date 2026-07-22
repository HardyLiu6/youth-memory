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
import com.youthmemory.modules.admin.dto.AdminFoodMapActionRequest;
import com.youthmemory.modules.admin.service.AdminAuditService;
import com.youthmemory.modules.admin.service.AdminFoodMapGovernanceService;
import com.youthmemory.modules.auth.service.AdmissionRateLimiter;
import com.youthmemory.modules.foodmap.service.FoodMapGovernanceAction;
import com.youthmemory.modules.foodmap.service.FoodMapGovernanceService;
import com.youthmemory.modules.foodmap.service.ModerationStatus;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InOrder;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

@ExtendWith(MockitoExtension.class)
class AdminFoodMapGovernanceServiceTest {

    private static final UUID ACTOR_ID = UUID.randomUUID();
    private static final UUID PROFILE_ID = UUID.randomUUID();

    @Mock private CurrentUserService currentUserService;
    @Mock private FoodMapGovernanceService foodMapGovernanceService;
    @Mock private AdminAuditService adminAuditService;
    @Mock private AdmissionRateLimiter admissionRateLimiter;

    private AdminFoodMapGovernanceService service;

    @BeforeEach
    void setUp() {
        service = new AdminFoodMapGovernanceService(
                currentUserService, foodMapGovernanceService, adminAuditService, admissionRateLimiter);
    }

    @Test
    void checksAdminThenRateLimitTransitionsAndAppendsSanitizedAudit() {
        when(adminAuditService.sanitizeReasonSummary("联系 user@example.com")).thenReturn("联系 [email]");
        when(foodMapGovernanceService.transitionProfile(PROFILE_ID, ACTOR_ID, FoodMapGovernanceAction.HIDE))
                .thenReturn(true);

        service.patchProfile(ACTOR_ID, PROFILE_ID,
                new AdminFoodMapActionRequest(null, " hide ", "联系 user@example.com"), "127.0.0.1");

        InOrder order = inOrder(currentUserService, admissionRateLimiter,
                foodMapGovernanceService, adminAuditService);
        order.verify(currentUserService).requireAdmin(ACTOR_ID);
        order.verify(admissionRateLimiter).checkAdminWrite(ACTOR_ID);
        order.verify(foodMapGovernanceService)
                .transitionProfile(PROFILE_ID, ACTOR_ID, FoodMapGovernanceAction.HIDE);
        order.verify(adminAuditService).append(ACTOR_ID, "127.0.0.1", "FOOD_MAP_PROFILE",
                PROFILE_ID, "HIDE", "联系 [email]");
    }

    @Test
    void collectionPatchRequiresAndParsesProfileId() {
        when(foodMapGovernanceService.transitionProfile(PROFILE_ID, ACTOR_ID, FoodMapGovernanceAction.RESTORE))
                .thenReturn(true);

        service.patchProfile(ACTOR_ID,
                new AdminFoodMapActionRequest(PROFILE_ID.toString(), "RESTORE", null), "127.0.0.1");

        verify(foodMapGovernanceService)
                .transitionProfile(PROFILE_ID, ACTOR_ID, FoodMapGovernanceAction.RESTORE);
    }

    @Test
    void collectionPatchAuthorizesBeforeParsingProfileId() {
        BusinessException authorizationFailure = new BusinessException(ApiResultCode.FORBIDDEN);
        doThrow(authorizationFailure).when(currentUserService).requireAdmin(ACTOR_ID);

        assertThatThrownBy(() -> service.patchProfile(ACTOR_ID,
                new AdminFoodMapActionRequest("not-a-uuid", "HIDE", null), "127.0.0.1"))
                .isSameAs(authorizationFailure);

        verify(admissionRateLimiter, never()).checkAdminWrite(any());
        verify(foodMapGovernanceService, never()).transitionProfile(any(), any(), any());
        verify(adminAuditService, never()).append(any(), any(), any(), any(), any(), any());
    }

    @Test
    void staleTransitionReturnsConflictAndDoesNotAudit() {
        when(foodMapGovernanceService.transitionProfile(PROFILE_ID, ACTOR_ID, FoodMapGovernanceAction.HIDE))
                .thenReturn(false);

        assertThatThrownBy(() -> service.patchProfile(ACTOR_ID, PROFILE_ID,
                new AdminFoodMapActionRequest(null, "HIDE", "secret@example.com"), "127.0.0.1"))
                .isInstanceOf(BusinessException.class)
                .hasMessage("地图资料状态已变更，请刷新后重试");

        verify(adminAuditService, never()).append(
                org.mockito.ArgumentMatchers.any(), org.mockito.ArgumentMatchers.any(),
                org.mockito.ArgumentMatchers.any(), org.mockito.ArgumentMatchers.any(),
                org.mockito.ArgumentMatchers.any(), org.mockito.ArgumentMatchers.any());
    }

    @Test
    void unsupportedActionFailsWithoutTransitionOrAudit() {
        assertThatThrownBy(() -> service.patchProfile(ACTOR_ID, PROFILE_ID,
                new AdminFoodMapActionRequest(null, "DELETE", null), "127.0.0.1"))
                .isInstanceOf(BusinessException.class)
                .hasMessage("操作类型不支持");

        verify(foodMapGovernanceService, never()).transitionProfile(
                org.mockito.ArgumentMatchers.any(), org.mockito.ArgumentMatchers.any(),
                org.mockito.ArgumentMatchers.any());
    }

    @Test
    void hideRequiresReasonBeforeAnyWriteSideEffect() {
        assertThatThrownBy(() -> service.patchProfile(ACTOR_ID, PROFILE_ID,
                new AdminFoodMapActionRequest(null, "HIDE", "   "), "127.0.0.1"))
                .isInstanceOf(BusinessException.class)
                .hasMessage("请填写操作原因");

        verify(admissionRateLimiter, never()).checkAdminWrite(any());
        verify(foodMapGovernanceService, never()).transitionProfile(any(), any(), any());
        verify(adminAuditService, never()).append(any(), any(), any(), any(), any(), any());
    }

    @Test
    void listParsesStatusAndRejectsUnsupportedStatus() {
        service.listProfiles(ACTOR_ID, " normal ", 1, 20);

        verify(foodMapGovernanceService).listProfiles(ModerationStatus.NORMAL, 1, 20);
        assertThatThrownBy(() -> service.listProfiles(ACTOR_ID, "DELETED", 1, 20))
                .isInstanceOf(BusinessException.class)
                .hasMessage("治理状态不支持");
    }

    @Test
    void blankStatusMeansAllModerationStatuses() {
        service.listProfiles(ACTOR_ID, "   ", 2, 10);
        verify(foodMapGovernanceService).listProfiles(null, 2, 10);
    }

    @org.junit.jupiter.params.ParameterizedTest
    @org.junit.jupiter.params.provider.ValueSource(strings = {"", "   ", "not-a-uuid"})
    void collectionPatchRejectsMissingOrInvalidProfileIdWithoutWrite(String profileId) {
        assertThatThrownBy(() -> service.patchProfile(ACTOR_ID,
                new AdminFoodMapActionRequest(profileId, "HIDE", null), "127.0.0.1"))
                .isInstanceOfSatisfying(BusinessException.class,
                        exception -> org.assertj.core.api.Assertions.assertThat(exception.getResultCode())
                                .isEqualTo(ApiResultCode.BAD_REQUEST));
        verify(admissionRateLimiter, never()).checkAdminWrite(any());
        verify(foodMapGovernanceService, never()).transitionProfile(any(), any(), any());
        verify(adminAuditService, never()).append(any(), any(), any(), any(), any(), any());
    }

    @Test
    void rateLimitFailurePreventsTransitionAndAudit() {
        org.mockito.Mockito.doThrow(new BusinessException(ApiResultCode.TOO_MANY_REQUESTS))
                .when(admissionRateLimiter).checkAdminWrite(ACTOR_ID);

        assertThatThrownBy(() -> service.patchProfile(ACTOR_ID, PROFILE_ID,
                new AdminFoodMapActionRequest(null, "HIDE", "限流测试"), "127.0.0.1"))
                .isInstanceOf(BusinessException.class)
                .extracting(error -> ((BusinessException) error).getResultCode())
                .isEqualTo(ApiResultCode.TOO_MANY_REQUESTS);

        verify(foodMapGovernanceService, never()).transitionProfile(any(), any(), any());
        verify(adminAuditService, never()).append(any(), any(), any(), any(), any(), any());
    }
}
