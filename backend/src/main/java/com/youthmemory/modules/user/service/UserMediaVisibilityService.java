package com.youthmemory.modules.user.service;

import com.youthmemory.common.api.ApiResultCode;
import com.youthmemory.common.exception.BusinessException;
import com.youthmemory.modules.user.repository.UserRepository;
import com.youthmemory.modules.user.card.UserCardStyleRepository;
import java.util.Map;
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
    private final UserCardStyleRepository cardStyleRepository;

    /**
     * 创建用户媒体可见性服务。
     *
     * @param userRepository 用户仓储
     * @param cardStyleRepository 名片样式仓储
     * @author LJD
     */
    public UserMediaVisibilityService(
            UserRepository userRepository,
            UserCardStyleRepository cardStyleRepository) {
        this.userRepository = userRepository;
        this.cardStyleRepository = cardStyleRepository;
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

    /**
     * 判断媒体是否为目标 ACTIVE 用户当前且同学录可见的名片背景。
     *
     * @param ownerId 背景所有者主键
     * @param assetId 媒体资源主键
     * @return 当前公开绑定匹配时返回 true
     * @author LJD
     */
    public boolean isCurrentPublicCardBackground(UUID ownerId, UUID assetId) {
        cardStyleRepository.lockByUserId(ownerId);
        return cardStyleRepository.isCurrentPublicBackground(ownerId, assetId);
    }

    /**
     * 按 UUID 稳定顺序锁定查看者与所有者，并重验两者的 ACTIVE 状态。
     *
     * <p>查看者已失效时保留 403 语义；所有者已失效时返回 false，由媒体策略隐藏资源存在性。</p>
     *
     * @param viewerId 查看者用户主键
     * @param ownerId 媒体所有者主键
     * @return 所有者仍为 ACTIVE 时返回 true
     * @author LJD
     */
    public boolean lockActiveParticipants(UUID viewerId, UUID ownerId) {
        Map<UUID, String> statuses = userRepository.lockAccountStatusesInStableOrder(viewerId, ownerId);
        if (!"ACTIVE".equals(statuses.get(viewerId))) {
            throw new BusinessException(ApiResultCode.ACCOUNT_NOT_ACTIVE);
        }
        return "ACTIVE".equals(statuses.get(ownerId));
    }
}
