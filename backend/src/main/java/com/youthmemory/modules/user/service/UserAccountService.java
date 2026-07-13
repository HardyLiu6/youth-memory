package com.youthmemory.modules.user.service;

import com.youthmemory.modules.user.entity.UserEntity;
import com.youthmemory.modules.user.repository.UserRepository;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.Optional;
import java.util.UUID;
import com.youthmemory.common.api.ApiResultCode;
import com.youthmemory.common.exception.BusinessException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 用户账号查询服务，为认证模块提供账号快照，避免跨模块直接访问用户仓储。
 *
 * @author LJD
 */
@Service
public class UserAccountService {

    private final UserRepository userRepository;

    /**
     * 创建用户账号服务。
     *
     * @param userRepository 用户仓储
     * @author LJD
     */
    public UserAccountService(UserRepository userRepository) {
        this.userRepository = userRepository;
    }

    /**
     * 按规范化邮箱查询账号快照。
     *
     * @param emailNormalized 规范化后的登录邮箱
     * @return 账号快照
     * @author LJD
     */
    public Optional<UserAccountSnapshot> findByEmailNormalized(String emailNormalized) {
        return userRepository.findByEmailNormalized(emailNormalized).map(this::toSnapshot);
    }

    /**
     * 按用户主键查询账号快照。
     *
     * @param userId 用户主键
     * @return 账号快照
     * @author LJD
     */
    public Optional<UserAccountSnapshot> findById(UUID userId) {
        return userRepository.findById(userId).map(this::toSnapshot);
    }

    /**
     * 判断规范化邮箱是否已被未软删除账号占用，包含待审核、已启用、已禁用和删除申请中账号。
     *
     * @param emailNormalized 规范化后的登录邮箱
     * @return 已占用时返回 true
     * @author LJD
     */
    public boolean emailOccupiedByUndeletedUser(String emailNormalized) {
        return userRepository.existsUndeletedByEmailNormalized(emailNormalized);
    }

    /**
     * 对账号行加写锁并确认账号仍为 ACTIVE，供跨模块资料写入遵循统一锁顺序。
     *
     * @param userId 用户主键
     * @throws BusinessException 账号不存在或不处于 ACTIVE 状态
     * @author LJD
     */
    public void lockActiveAccount(UUID userId) {
        String status = userRepository.lockAccountStatusById(userId)
                .orElseThrow(() -> new BusinessException(ApiResultCode.NOT_FOUND, "用户不存在"));
        if (!"ACTIVE".equals(status)) {
            throw new BusinessException(ApiResultCode.ACCOUNT_NOT_ACTIVE, "账号当前不可执行此操作");
        }
    }

    /**
     * 在同一事务内检查并创建系统首次初始化使用的 ACTIVE 管理员账号。
     *
     * @param emailNormalized 规范化后的管理员登录邮箱
     * @param passwordHash 已编码的管理员密码
     * @return 实际创建管理员时返回 true，已有管理员或配置邮箱已被占用时返回 false
     * @author LJD
     */
    @Transactional
    public boolean bootstrapInitialAdmin(String emailNormalized, String passwordHash) {
        UserEntity admin = new UserEntity();
        admin.setId(UUID.randomUUID());
        admin.setRealName("系统管理员");
        admin.setNickname("管理员");
        admin.setEmailNormalized(emailNormalized);
        admin.setPasswordHash(passwordHash);
        admin.setRole("ADMIN");
        admin.setAccountStatus("ACTIVE");
        admin.setApprovedAt(OffsetDateTime.now(ZoneOffset.UTC));
        admin.setDirectoryVisible(false);
        admin.setShowRealName(false);
        admin.setShowAvatar(false);
        admin.setReapplyCount(0);
        return userRepository.createInitialAdminIfAbsent(admin);
    }

    /**
     * 创建待审核用户账号。
     *
     * @param registration 待审核用户注册资料
     * @author LJD
     */
    public void createPendingUser(PendingUserRegistration registration) {
        UserEntity user = new UserEntity();
        user.setId(UUID.randomUUID());
        user.setRealName(registration.realName());
        user.setNickname(registration.nickname());
        user.setEmailNormalized(registration.emailNormalized());
        user.setPasswordHash(registration.passwordHash());
        user.setRole("USER");
        user.setAccountStatus("PENDING");
        user.setGraduationYear(registration.graduationYear());
        user.setClassName(registration.className());
        user.setMajor(registration.major());
        user.setDirectoryVisible(false);
        user.setShowRealName(false);
        user.setShowAvatar(false);
        user.setReapplyCount(0);
        userRepository.insert(user);
    }

    /**
     * 将被拒账号的审核资料原子更新为重新提交内容，并切回待审核状态。
     *
     * @param userId 用户主键
     * @param profile 重新提交审核资料
     * @return 成功更新被拒账号时返回 true
     * @author LJD
     */
    public boolean reapplyRejectedAccount(UUID userId, UserReapplyProfile profile) {
        return userRepository.updateRejectedAuditProfileForReapply(
                userId,
                profile.realName(),
                profile.nickname(),
                profile.graduationYear(),
                profile.className(),
                profile.major(),
                OffsetDateTime.now(ZoneOffset.UTC));
    }

    private UserAccountSnapshot toSnapshot(UserEntity entity) {
        return new UserAccountSnapshot(
                entity.getId(),
                entity.getPasswordHash(),
                entity.getRole(),
                entity.getAccountStatus(),
                entity.getRejectionReason());
    }
}
