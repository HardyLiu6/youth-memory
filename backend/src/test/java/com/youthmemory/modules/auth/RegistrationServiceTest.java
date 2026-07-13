package com.youthmemory.modules.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.youthmemory.common.api.ApiResultCode;
import com.youthmemory.common.exception.BusinessException;
import com.youthmemory.modules.auth.dto.RegisterRequest;
import com.youthmemory.modules.auth.dto.ReapplyRequest;
import com.youthmemory.modules.auth.dto.SendVerifyCodeRequest;
import com.youthmemory.modules.auth.service.AdmissionRateLimiter;
import com.youthmemory.modules.auth.service.EmailVerificationCodeService;
import com.youthmemory.modules.auth.service.InviteCodeHashService;
import com.youthmemory.modules.auth.service.RegistrationService;
import com.youthmemory.modules.invite.repository.InviteCodeRepository;
import com.youthmemory.modules.user.entity.UserEntity;
import com.youthmemory.modules.user.service.UserAccountService;
import com.youthmemory.modules.user.service.UserReapplyProfile;
import java.lang.reflect.Method;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.NullAndEmptySource;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.ArgumentCaptor;
import org.mockito.InOrder;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.transaction.annotation.Transactional;

@ExtendWith(MockitoExtension.class)
class RegistrationServiceTest {

    private static final String RAW_PASSWORD = "ValidPassword123";
    private static final String ENCODED_PASSWORD = "$2a$10$encoded-registration-password-hash";
    private static final String VERIFY_CODE = "654321";
    private static final String INVITE_PLAINTEXT = "YM-2026-REGISTER";
    private static final String INVITE_HASH = "a".repeat(64);

    @Mock
    private UserAccountService userAccountService;

    @Mock
    private EmailVerificationCodeService emailVerificationCodeService;

    @Mock
    private InviteCodeHashService inviteCodeHashService;

    @Mock
    private InviteCodeRepository inviteCodeRepository;

    @Mock
    private AdmissionRateLimiter admissionRateLimiter;

    @Mock
    private PasswordEncoder passwordEncoder;

    private RegistrationService registrationService;

    @BeforeEach
    void setUp() {
        registrationService = new RegistrationService(
                userAccountService,
                emailVerificationCodeService,
                inviteCodeHashService,
                inviteCodeRepository,
                admissionRateLimiter,
                passwordEncoder);
    }

    @Test
    void registerIsTransactional() throws NoSuchMethodException {
        Method method = RegistrationService.class.getMethod("register", RegisterRequest.class);

        assertThat(method.isAnnotationPresent(Transactional.class)).isTrue();
    }

    @Test
    void reapplyIsTransactional() throws NoSuchMethodException {
        Method method = RegistrationService.class.getMethod("reapply", UUID.class, ReapplyRequest.class);

        assertThat(method.isAnnotationPresent(Transactional.class)).isTrue();
    }

    @Test
    void successfulRegistrationVerifiesEmailCodeConsumesInviteAndCreatesPendingUser() {
        when(userAccountService.emailOccupiedByUndeletedUser("new.user@example.com")).thenReturn(false);
        when(inviteCodeHashService.hash(INVITE_PLAINTEXT)).thenReturn(INVITE_HASH);
        when(inviteCodeRepository.consumeUsableCode(eq(INVITE_HASH), any())).thenReturn(true);
        when(passwordEncoder.encode(RAW_PASSWORD)).thenReturn(ENCODED_PASSWORD);

        registrationService.register(validRequest(" New.User@Example.COM "));

        ArgumentCaptor<UserEntity> userCaptor = ArgumentCaptor.forClass(UserEntity.class);
        InOrder ordered = inOrder(
                admissionRateLimiter,
                emailVerificationCodeService,
                userAccountService,
                inviteCodeHashService,
                inviteCodeRepository,
                passwordEncoder);
        ordered.verify(admissionRateLimiter).checkRegister("new.user@example.com", null);
        ordered.verify(emailVerificationCodeService).consumeCode("new.user@example.com", VERIFY_CODE);
        ordered.verify(userAccountService).emailOccupiedByUndeletedUser("new.user@example.com");
        ordered.verify(inviteCodeHashService).hash(INVITE_PLAINTEXT);
        ordered.verify(inviteCodeRepository).consumeUsableCode(eq(INVITE_HASH), any());
        ordered.verify(passwordEncoder).encode(RAW_PASSWORD);
        verify(userAccountService).createPendingUser(userCaptor.capture());

        UserEntity user = userCaptor.getValue();
        assertThat(user.getId()).isNotNull();
        assertThat(user.getRealName()).isEqualTo("张三");
        assertThat(user.getNickname()).isEqualTo("三三");
        assertThat(user.getEmailNormalized()).isEqualTo("new.user@example.com");
        assertThat(user.getPasswordHash()).isEqualTo(ENCODED_PASSWORD);
        assertThat(user.getRole()).isEqualTo("USER");
        assertThat(user.getAccountStatus()).isEqualTo("PENDING");
        assertThat(user.getGraduationYear()).isEqualTo((short) 2026);
        assertThat(user.getClassName()).isEqualTo("计科一班");
        assertThat(user.getMajor()).isEqualTo("计算机科学与技术");
        assertThat(user.getDirectoryVisible()).isFalse();
        assertThat(user.getShowRealName()).isFalse();
        assertThat(user.getShowAvatar()).isFalse();
        assertThat(user.getReapplyCount()).isZero();
        assertThat(user.getPasswordHash()).doesNotContain(RAW_PASSWORD);
    }

    @Test
    void passwordShorterThanTwelveCharactersFailsBeforeVerifyingEmailCodeOrConsumingInvite() {
        RegisterRequest request = new RegisterRequest(
                "李四",
                null,
                " Short.Password@Example.COM ",
                VERIFY_CODE,
                "short",
                INVITE_PLAINTEXT,
                2026,
                null,
                null);

        assertThatThrownBy(() -> registrationService.register(request))
                .isInstanceOfSatisfying(BusinessException.class, exception -> {
                    assertThat(exception.getResultCode()).isEqualTo(ApiResultCode.BAD_REQUEST);
                    assertThat(exception.getMessage()).isEqualTo(ApiResultCode.BAD_REQUEST.getMessage());
                });

        verify(admissionRateLimiter).checkRegister("short.password@example.com", null);
        verifyNoInteractions(
                emailVerificationCodeService,
                inviteCodeHashService,
                inviteCodeRepository,
                passwordEncoder,
                userAccountService);
    }

    @Test
    void nullPasswordFailsBeforeVerifyingEmailCodeOrConsumingInvite() {
        RegisterRequest request = new RegisterRequest(
                "李四", null, "user@example.com", VERIFY_CODE, null, INVITE_PLAINTEXT, 2026, null, null);

        assertThatThrownBy(() -> registrationService.register(request))
                .isInstanceOfSatisfying(BusinessException.class, exception ->
                        assertThat(exception.getResultCode()).isEqualTo(ApiResultCode.BAD_REQUEST));

        verify(admissionRateLimiter).checkRegister("user@example.com", null);
        verifyNoInteractions(emailVerificationCodeService, inviteCodeHashService, inviteCodeRepository,
                passwordEncoder, userAccountService);
    }

    @ParameterizedTest(name = "invalid email [{index}] fails before registration side effects")
    @NullAndEmptySource
    @ValueSource(strings = "  ")
    void nullOrBlankEmailFailsBeforeRateLimitOrRegistrationSideEffects(String invalidEmail) {
        assertInvalidEmailHasNoSideEffects(invalidEmail);
    }

    @Test
    void nullGraduationYearCreatesPendingUserWithoutInventingAYear() {
        when(userAccountService.emailOccupiedByUndeletedUser("new.user@example.com")).thenReturn(false);
        when(inviteCodeHashService.hash(INVITE_PLAINTEXT)).thenReturn(INVITE_HASH);
        when(inviteCodeRepository.consumeUsableCode(eq(INVITE_HASH), any())).thenReturn(true);
        when(passwordEncoder.encode(RAW_PASSWORD)).thenReturn(ENCODED_PASSWORD);
        RegisterRequest request = new RegisterRequest(
                "张三", null, "new.user@example.com", VERIFY_CODE, RAW_PASSWORD,
                INVITE_PLAINTEXT, null, null, null);

        registrationService.register(request);

        ArgumentCaptor<UserEntity> userCaptor = ArgumentCaptor.forClass(UserEntity.class);
        verify(userAccountService).createPendingUser(userCaptor.capture());
        assertThat(userCaptor.getValue().getGraduationYear()).isNull();
    }

    @Test
    void sendVerifyCodeForExistingUndeletedEmailReturnsNeutralSuccessWithoutSendingCode() {
        when(userAccountService.emailOccupiedByUndeletedUser("taken@example.com")).thenReturn(true);

        registrationService.sendVerifyCode(
                new SendVerifyCodeRequest(" Taken@Example.COM ", "REGISTER"),
                "203.0.113.9");

        InOrder ordered = inOrder(admissionRateLimiter, userAccountService);
        ordered.verify(admissionRateLimiter).checkRegister("taken@example.com", "203.0.113.9");
        ordered.verify(userAccountService).emailOccupiedByUndeletedUser("taken@example.com");
        verifyNoInteractions(emailVerificationCodeService);
    }

    @Test
    void duplicateUndeletedEmailReturnsGenericConflictOnlyAfterValidEmailCodeAndDoesNotConsumeInvite() {
        when(userAccountService.emailOccupiedByUndeletedUser("taken@example.com")).thenReturn(true);

        assertThatThrownBy(() -> registrationService.register(validRequest(" Taken@Example.COM ")))
                .isInstanceOfSatisfying(BusinessException.class, exception -> {
                    assertThat(exception.getResultCode()).isEqualTo(ApiResultCode.CONFLICT);
                    assertThat(exception.getMessage()).isEqualTo(ApiResultCode.CONFLICT.getMessage());
                });

        InOrder ordered = inOrder(emailVerificationCodeService, userAccountService);
        ordered.verify(emailVerificationCodeService).consumeCode("taken@example.com", VERIFY_CODE);
        ordered.verify(userAccountService).emailOccupiedByUndeletedUser("taken@example.com");
        verifyNoInteractions(inviteCodeHashService, inviteCodeRepository, passwordEncoder);
        verify(userAccountService, never()).createPendingUser(any());
    }

    @Test
    void invalidInviteReturnsGenericConflictWithoutRevealingReason() {
        when(userAccountService.emailOccupiedByUndeletedUser("new.user@example.com")).thenReturn(false);
        when(inviteCodeHashService.hash(INVITE_PLAINTEXT)).thenReturn(INVITE_HASH);
        when(inviteCodeRepository.consumeUsableCode(eq(INVITE_HASH), any())).thenReturn(false);

        assertThatThrownBy(() -> registrationService.register(validRequest("new.user@example.com")))
                .isInstanceOfSatisfying(BusinessException.class, exception -> {
                    assertThat(exception.getResultCode()).isEqualTo(ApiResultCode.CONFLICT);
                    assertThat(exception.getMessage()).isEqualTo(ApiResultCode.CONFLICT.getMessage());
                });

        verify(emailVerificationCodeService).consumeCode("new.user@example.com", VERIFY_CODE);
        verify(inviteCodeRepository).consumeUsableCode(eq(INVITE_HASH), any());
        verify(userAccountService, never()).createPendingUser(any());
        verifyNoInteractions(passwordEncoder);
    }

    @Test
    void badEmailCodeReturnsBadRequestAndDoesNotConsumeInvite() {
        doThrow(new BusinessException(ApiResultCode.BAD_REQUEST, "邮箱验证码无效或已过期"))
                .when(emailVerificationCodeService)
                .consumeCode("new.user@example.com", VERIFY_CODE);

        assertThatThrownBy(() -> registrationService.register(validRequest("new.user@example.com")))
                .isInstanceOfSatisfying(BusinessException.class, exception ->
                        assertThat(exception.getResultCode()).isEqualTo(ApiResultCode.BAD_REQUEST));

        verify(emailVerificationCodeService).consumeCode("new.user@example.com", VERIFY_CODE);
        verifyNoInteractions(userAccountService, inviteCodeHashService, inviteCodeRepository, passwordEncoder);
    }

    @Test
    void rejectedUserCanUpdateAuditProfileFieldsAndMoveToPending() {
        UUID userId = UUID.fromString("00000000-0000-0000-0000-000000000201");
        when(userAccountService.reapplyRejectedAccount(eq(userId), any(UserReapplyProfile.class)))
                .thenReturn(true);

        registrationService.reapply(userId, validReapplyRequest());

        ArgumentCaptor<UserReapplyProfile> profileCaptor = ArgumentCaptor.forClass(UserReapplyProfile.class);
        InOrder ordered = inOrder(admissionRateLimiter, userAccountService);
        ordered.verify(admissionRateLimiter).checkReapply(userId);
        ordered.verify(userAccountService).reapplyRejectedAccount(eq(userId), profileCaptor.capture());

        UserReapplyProfile profile = profileCaptor.getValue();
        assertThat(profile.realName()).isEqualTo("王五");
        assertThat(profile.nickname()).isEqualTo("五五");
        assertThat(profile.graduationYear()).isEqualTo((short) 2026);
        assertThat(profile.className()).isEqualTo("软工二班");
        assertThat(profile.major()).isEqualTo("软件工程");
    }

    @Test
    void reapplyRejectsWhenUserServiceDoesNotUpdateRejectedAccount() {
        UUID userId = UUID.fromString("00000000-0000-0000-0000-000000000202");
        when(userAccountService.reapplyRejectedAccount(eq(userId), any(UserReapplyProfile.class)))
                .thenReturn(false);

        assertThatThrownBy(() -> registrationService.reapply(userId, validReapplyRequest()))
                .isInstanceOfSatisfying(BusinessException.class, exception ->
                        assertThat(exception.getResultCode()).isEqualTo(ApiResultCode.FORBIDDEN));

        verify(userAccountService).reapplyRejectedAccount(eq(userId), any(UserReapplyProfile.class));
    }

    @Test
    void reapplyRateLimitUsesCurrentUserIdAndFailsBeforeDbMutation() {
        UUID userId = UUID.fromString("00000000-0000-0000-0000-000000000205");
        doThrow(new BusinessException(ApiResultCode.TOO_MANY_REQUESTS))
                .when(admissionRateLimiter)
                .checkReapply(userId);

        assertThatThrownBy(() -> registrationService.reapply(userId, validReapplyRequest()))
                .isInstanceOfSatisfying(BusinessException.class, exception ->
                        assertThat(exception.getResultCode()).isEqualTo(ApiResultCode.TOO_MANY_REQUESTS));

        verify(admissionRateLimiter).checkReapply(userId);
        verifyNoInteractions(userAccountService);
    }

    private static RegisterRequest validRequest(String email) {
        return new RegisterRequest(
                " 张三 ",
                " 三三 ",
                email,
                VERIFY_CODE,
                RAW_PASSWORD,
                INVITE_PLAINTEXT,
                2026,
                " 计科一班 ",
                " 计算机科学与技术 ");
    }

    private static ReapplyRequest validReapplyRequest() {
        return new ReapplyRequest(
                " 王五 ",
                " 五五 ",
                2026,
                " 软工二班 ",
                " 软件工程 ");
    }

    private void assertInvalidEmailHasNoSideEffects(String email) {
        assertThatThrownBy(() -> registrationService.register(validRequest(email)))
                .isInstanceOfSatisfying(BusinessException.class, exception -> {
                    assertThat(exception.getResultCode()).isEqualTo(ApiResultCode.BAD_REQUEST);
                    assertThat(exception.getMessage()).isEqualTo("邮箱不能为空");
                });
        verifyNoInteractions(admissionRateLimiter, emailVerificationCodeService, inviteCodeHashService,
                inviteCodeRepository, passwordEncoder, userAccountService);
    }

}
