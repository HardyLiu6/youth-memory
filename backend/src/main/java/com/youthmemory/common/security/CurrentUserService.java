package com.youthmemory.common.security;

import com.youthmemory.common.api.ApiResultCode;
import com.youthmemory.common.exception.BusinessException;
import com.youthmemory.modules.user.service.UserAccountService;
import com.youthmemory.modules.user.service.UserAccountSnapshot;
import java.util.Set;
import java.util.UUID;
import org.springframework.stereotype.Service;

/**
 * 当前用户校验服务，确保受保护业务接口按数据库最新账号状态裁决权限。
 *
 * @author LJD
 */
@Service
public class CurrentUserService {

    private static final String ACTIVE_STATUS = "ACTIVE";
    private static final Set<String> SELF_PROFILE_STATUSES = Set.of("ACTIVE", "PENDING", "REJECTED");

    private final UserAccountService userAccountService;

    /**
     * 创建当前用户校验服务。
     *
     * @param userAccountService 用户账号查询服务
     * @author LJD
     */
    public CurrentUserService(UserAccountService userAccountService) {
        this.userAccountService = userAccountService;
    }

    /**
     * 要求当前用户处于 ACTIVE 状态。
     *
     * @param userId 当前用户主键
     * @return 当前用户快照
     * @author LJD
     */
    public CurrentUser requireActive(UUID userId) {
        UserAccountSnapshot account = userAccountService.findById(userId)
                .orElseThrow(() -> new BusinessException(ApiResultCode.UNAUTHORIZED));
        if (!ACTIVE_STATUS.equals(account.accountStatus())) {
            throw new BusinessException(ApiResultCode.ACCOUNT_NOT_ACTIVE);
        }
        return toCurrentUser(account);
    }

    /**
     * 要求当前用户处于允许读取和修改本人资料的账号状态。
     *
     * @param userId 当前用户主键
     * @return 当前用户快照
     * @author LJD
     */
    public CurrentUser requireSelfProfileAccess(UUID userId) {
        UserAccountSnapshot account = userAccountService.findById(userId)
                .orElseThrow(() -> new BusinessException(ApiResultCode.UNAUTHORIZED));
        if (!SELF_PROFILE_STATUSES.contains(account.accountStatus())) {
            throw new BusinessException(ApiResultCode.ACCOUNT_NOT_ACTIVE);
        }
        return toCurrentUser(account);
    }

    /**
     * 要求当前用户是 ACTIVE 管理员。
     *
     * @param userId 当前用户主键
     * @return 当前管理员快照
     * @author LJD
     */
    public CurrentUser requireAdmin(UUID userId) {
        CurrentUser currentUser = requireActive(userId);
        if (!currentUser.admin()) {
            throw new BusinessException(ApiResultCode.FORBIDDEN);
        }
        return currentUser;
    }

    private static CurrentUser toCurrentUser(UserAccountSnapshot account) {
        return new CurrentUser(account.id(), account.role(), account.accountStatus());
    }
}
