package com.youthmemory.modules.auth.service;

import com.youthmemory.common.api.ApiResultCode;
import com.youthmemory.common.exception.BusinessException;
import com.youthmemory.modules.auth.dto.RegisterRequest;
import com.youthmemory.modules.auth.dto.ReapplyRequest;
import com.youthmemory.modules.auth.dto.SendVerifyCodeRequest;
import com.youthmemory.modules.invite.service.InviteCodeAdmissionService;
import com.youthmemory.modules.user.service.PendingUserRegistration;
import com.youthmemory.modules.user.service.UserAccountService;
import com.youthmemory.modules.user.service.UserReapplyProfile;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.Locale;
import java.util.UUID;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 注册应用服务，编排邮箱验证码、邀请码消费、待审核账号创建和被拒账号重提交。
 *
 * @author LJD
 */
@Service
public class RegistrationService {

    private static final int MIN_PASSWORD_LENGTH = 12;
    private final UserAccountService userAccountService;
    private final EmailVerificationCodeService emailVerificationCodeService;
    private final InviteCodeHashService inviteCodeHashService;
    private final InviteCodeAdmissionService inviteCodeAdmissionService;
    private final AdmissionRateLimiter admissionRateLimiter;
    private final PasswordEncoder passwordEncoder;

    /**
     * 创建注册应用服务。
     *
     * @param userAccountService 用户账号服务
     * @param emailVerificationCodeService 邮箱验证码服务
     * @param inviteCodeHashService 邀请码哈希服务
     * @param inviteCodeAdmissionService 邀请码准入服务
     * @param admissionRateLimiter 准入限流服务
     * @param passwordEncoder 密码编码器
     * @author LJD
     */
    public RegistrationService(
            UserAccountService userAccountService,
            EmailVerificationCodeService emailVerificationCodeService,
            InviteCodeHashService inviteCodeHashService,
            InviteCodeAdmissionService inviteCodeAdmissionService,
            AdmissionRateLimiter admissionRateLimiter,
            PasswordEncoder passwordEncoder) {
        this.userAccountService = userAccountService;
        this.emailVerificationCodeService = emailVerificationCodeService;
        this.inviteCodeHashService = inviteCodeHashService;
        this.inviteCodeAdmissionService = inviteCodeAdmissionService;
        this.admissionRateLimiter = admissionRateLimiter;
        this.passwordEncoder = passwordEncoder;
    }

    /**
     * 发送注册邮箱验证码。无论邮箱是否已有未软删除账号占用，对外都返回中性成功。
     *
     * @param request 发送验证码请求
     * @param remoteAddress 客户端地址
     * @author LJD
     */
    public void sendVerifyCode(SendVerifyCodeRequest request, String remoteAddress) {
        String emailNormalized = normalizeEmail(request.email());
        admissionRateLimiter.checkRegister(emailNormalized, remoteAddress);
        if (userAccountService.emailOccupiedByUndeletedUser(emailNormalized)) {
            return;
        }
        emailVerificationCodeService.requestCode(emailNormalized);
    }

    /**
     * 使用邀请码创建待审核用户账号。
     *
     * @param request 注册请求
     * @author LJD
     */
    @Transactional
    public void register(RegisterRequest request) {
        String emailNormalized = normalizeEmail(request.email());
        admissionRateLimiter.checkRegister(emailNormalized, null);
        validatePassword(request.password());
        // 先消费一次性邮箱证明，避免同一验证码反复探测邮箱、邀请码或数据库状态。
        emailVerificationCodeService.consumeCode(emailNormalized, request.emailVerifyCode());
        if (userAccountService.emailOccupiedByUndeletedUser(emailNormalized)) {
            throw genericConflict();
        }

        String inviteCodeHash = inviteCodeHashService.hash(request.inviteCode());
        boolean inviteConsumed = inviteCodeAdmissionService.consumeUsableCode(
                inviteCodeHash, OffsetDateTime.now(ZoneOffset.UTC));
        if (!inviteConsumed) {
            throw genericConflict();
        }

        userAccountService.createPendingUser(toPendingUserRegistration(request, emailNormalized));
    }

    /**
     * 被拒账号重新提交审核资料，并回到待审核状态。
     *
     * @param userId 当前用户主键
     * @param request 重新提交审核请求
     * @author LJD
     */
    @Transactional
    public void reapply(UUID userId, ReapplyRequest request) {
        admissionRateLimiter.checkReapply(userId);
        if (!userAccountService.reapplyRejectedAccount(userId, toReapplyProfile(request))) {
            throw forbidden();
        }
    }

    private PendingUserRegistration toPendingUserRegistration(
            RegisterRequest request, String emailNormalized) {
        return new PendingUserRegistration(
                request.realName(),
                request.nickname(),
                emailNormalized,
                passwordEncoder.encode(request.password()),
                toGraduationYear(request.graduationYear()),
                request.className(),
                request.major());
    }

    private static UserReapplyProfile toReapplyProfile(ReapplyRequest request) {
        return new UserReapplyProfile(
                request.realName(),
                request.nickname(),
                toGraduationYear(request.graduationYear()),
                request.className(),
                request.major());
    }

    private static Short toGraduationYear(Integer graduationYear) {
        return graduationYear == null ? null : graduationYear.shortValue();
    }

    private static void validatePassword(String password) {
        if (password == null || password.length() < MIN_PASSWORD_LENGTH) {
            throw new BusinessException(ApiResultCode.BAD_REQUEST);
        }
    }

    private static String normalizeEmail(String email) {
        if (email == null || email.trim().isEmpty()) {
            throw new BusinessException(ApiResultCode.BAD_REQUEST, "邮箱不能为空");
        }
        return email.trim().toLowerCase(Locale.ROOT);
    }

    private static BusinessException genericConflict() {
        return new BusinessException(ApiResultCode.CONFLICT);
    }

    private static BusinessException forbidden() {
        return new BusinessException(ApiResultCode.FORBIDDEN);
    }
}
