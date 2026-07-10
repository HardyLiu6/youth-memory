package com.youthmemory.modules.user.service;

import com.youthmemory.modules.user.entity.UserEntity;
import com.youthmemory.modules.user.repository.UserRepository;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.Optional;
import java.util.UUID;
import org.springframework.stereotype.Service;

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
     * 创建待审核用户账号。
     *
     * @param user 待审核用户实体
     * @author LJD
     */
    public void createPendingUser(UserEntity user) {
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
