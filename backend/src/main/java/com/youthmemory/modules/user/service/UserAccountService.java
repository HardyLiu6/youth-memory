package com.youthmemory.modules.user.service;

import com.youthmemory.modules.user.entity.UserEntity;
import com.youthmemory.modules.user.repository.UserRepository;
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

    public UserAccountService(UserRepository userRepository) {
        this.userRepository = userRepository;
    }

    /**
     * 按规范化邮箱查询账号快照。
     *
     * @param emailNormalized 规范化后的登录邮箱
     * @return 账号快照
     */
    public Optional<UserAccountSnapshot> findByEmailNormalized(String emailNormalized) {
        return userRepository.findByEmailNormalized(emailNormalized).map(this::toSnapshot);
    }

    /**
     * 按用户主键查询账号快照。
     *
     * @param userId 用户主键
     * @return 账号快照
     */
    public Optional<UserAccountSnapshot> findById(UUID userId) {
        return userRepository.findById(userId).map(this::toSnapshot);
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
