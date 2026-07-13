package com.youthmemory.modules.user.service;

import com.youthmemory.modules.user.repository.UserRepository;
import java.util.UUID;
import org.springframework.stereotype.Service;

/**
 * 用户媒体可见性公开应用服务，供其他模块在不访问用户仓储的情况下裁决展示权限。
 *
 * @author LJD
 */
@Service
public class UserMediaVisibilityService {

    private final UserRepository userRepository;

    /**
     * 创建用户媒体可见性服务。
     *
     * @param userRepository 用户仓储
     * @author LJD
     */
    public UserMediaVisibilityService(UserRepository userRepository) {
        this.userRepository = userRepository;
    }

    /**
     * 判断媒体是否为目标 ACTIVE 用户主动开启展示的当前头像。
     *
     * @param ownerId 头像所有者主键
     * @param assetId 媒体资源主键
     * @return 当前头像可见时返回 true
     * @author LJD
     */
    public boolean isAvatarVisible(UUID ownerId, UUID assetId) {
        return userRepository.isVisibleAvatar(ownerId, assetId);
    }
}
