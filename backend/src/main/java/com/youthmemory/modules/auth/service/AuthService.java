package com.youthmemory.modules.auth.service;

import com.youthmemory.common.api.ApiResultCode;
import com.youthmemory.common.exception.BusinessException;
import com.youthmemory.modules.auth.dto.CurrentAccountResponse;
import com.youthmemory.modules.auth.dto.LoginRequest;
import com.youthmemory.modules.auth.dto.LoginResponse;
import com.youthmemory.modules.user.service.UserAccountService;
import com.youthmemory.modules.user.service.UserAccountSnapshot;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;

/**
 * 认证应用服务，负责登录校验、账号状态判断和当前账号能力计算。
 *
 * @author LJD
 */
@Service
public class AuthService {

    private static final String ACTIVE_STATUS = "ACTIVE";
    private static final String ADMIN_ROLE = "ADMIN";
    private static final List<String> ACTIVE_USER_CAPABILITIES = List.of("food-map", "classmates", "profile");
    private static final Set<String> UNAVAILABLE_STATUSES = Set.of("DISABLED", "DELETED");

    private final UserAccountService userAccountService;
    private final PasswordEncoder passwordEncoder;
    private final JwtTokenService jwtTokenService;
    private final AdmissionRateLimiter admissionRateLimiter;

    /**
     * 创建认证应用服务。
     *
     * @param userAccountService 用户账号查询服务
     * @param passwordEncoder 密码编码器
     * @param jwtTokenService JWT 签发服务
     * @param admissionRateLimiter 准入限流服务
     * @author LJD
     */
    public AuthService(
            UserAccountService userAccountService,
            PasswordEncoder passwordEncoder,
            JwtTokenService jwtTokenService,
            AdmissionRateLimiter admissionRateLimiter) {
        this.userAccountService = userAccountService;
        this.passwordEncoder = passwordEncoder;
        this.jwtTokenService = jwtTokenService;
        this.admissionRateLimiter = admissionRateLimiter;
    }

    /**
     * 校验邮箱密码并签发访问令牌。
     *
     * @param request 登录请求
     * @return 登录响应
     * @author LJD
     */
    public LoginResponse login(LoginRequest request) {
        String emailNormalized = normalizeEmail(request.email());
        admissionRateLimiter.checkLogin(emailNormalized, null);
        UserAccountSnapshot account = userAccountService.findByEmailNormalized(emailNormalized)
                .filter(candidate -> passwordEncoder.matches(request.password(), candidate.passwordHash()))
                .orElseThrow(() -> new BusinessException(ApiResultCode.INVALID_CREDENTIALS));

        requireAvailable(account);
        return jwtTokenService.issueToken(account);
    }

    /**
     * 查询当前账号信息，并按账号状态返回可用能力。
     *
     * @param userId 当前用户主键
     * @return 当前账号响应
     */
    public CurrentAccountResponse currentAccount(UUID userId) {
        UserAccountSnapshot account = userAccountService.findById(userId)
                .orElseThrow(() -> new BusinessException(ApiResultCode.UNAUTHORIZED));
        requireAvailable(account);
        return new CurrentAccountResponse(
                account.id(),
                account.role(),
                account.accountStatus(),
                account.rejectionReason(),
                capabilitiesFor(account));
    }

    private static String normalizeEmail(String email) {
        return email.trim().toLowerCase(Locale.ROOT);
    }

    private static void requireAvailable(UserAccountSnapshot account) {
        if (UNAVAILABLE_STATUSES.contains(account.accountStatus())) {
            throw new BusinessException(ApiResultCode.ACCOUNT_NOT_ACTIVE);
        }
    }

    private static List<String> capabilitiesFor(UserAccountSnapshot account) {
        if (!ACTIVE_STATUS.equals(account.accountStatus())) {
            return List.of();
        }
        if (ADMIN_ROLE.equals(account.role())) {
            return List.of("food-map", "classmates", "profile", "admin");
        }
        return ACTIVE_USER_CAPABILITIES;
    }
}
