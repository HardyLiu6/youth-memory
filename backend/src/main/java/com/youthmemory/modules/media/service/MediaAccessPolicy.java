package com.youthmemory.modules.media.service;

import com.youthmemory.modules.media.entity.MediaAssetEntity;
import com.youthmemory.modules.user.service.UserMediaVisibilityService;
import java.util.UUID;
import org.springframework.stereotype.Service;

/**
 * 媒体资源归属与业务可见性策略。
 *
 * @author LJD
 */
@Service
public class MediaAccessPolicy {
    private final UserMediaVisibilityService userMediaVisibilityService;

    /**
     * 创建媒体访问策略。
     *
     * @param userMediaVisibilityService 用户模块公开的媒体可见性服务
     * @author LJD
     */
    public MediaAccessPolicy(UserMediaVisibilityService userMediaVisibilityService) {
        this.userMediaVisibilityService = userMediaVisibilityService;
    }

    /**
     * 判断查看者是否可获得指定媒体的短时链接。
     *
     * @param viewerId 查看者用户主键
     * @param asset 媒体内部实体
     * @return 允许签发链接时返回 true
     * @author LJD
     */
    public boolean canAccess(UUID viewerId, MediaAssetEntity asset) {
        if (!userMediaVisibilityService.lockActiveParticipants(viewerId, asset.getOwnerId())) {
            return false;
        }
        if (viewerId.equals(asset.getOwnerId())) {
            return true;
        }
        MediaPurpose purpose;
        try {
            purpose = MediaPurpose.valueOf(asset.getPurpose());
        } catch (IllegalArgumentException | NullPointerException exception) {
            return false;
        }
        return switch (purpose) {
            case AVATAR -> userMediaVisibilityService.isAvatarVisible(asset.getOwnerId(), asset.getId());
            case PROFILE_CARD_BACKGROUND -> userMediaVisibilityService.isCurrentPublicCardBackground(
                    asset.getOwnerId(), asset.getId());
            case SITE_IMAGE -> false;
        };
    }
}
