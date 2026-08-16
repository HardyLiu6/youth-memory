package com.youthmemory.modules.user.service;

import com.youthmemory.common.api.ApiResultCode;
import com.youthmemory.common.exception.BusinessException;
import com.youthmemory.common.security.CurrentUserService;
import com.youthmemory.modules.activity.service.MemberActivityScope;
import com.youthmemory.modules.activity.service.MemberActivityService;
import com.youthmemory.modules.activity.service.MemberActivityType;
import com.youthmemory.modules.media.dto.MediaUploadResponse;
import com.youthmemory.modules.media.service.MediaService;
import com.youthmemory.modules.user.repository.UserAvatarBinding;
import com.youthmemory.modules.user.repository.UserRepository;
import com.youthmemory.modules.user.card.UserCardStyleService;
import java.time.Clock;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

/**
 * 用户头像绑定与账号删除申请应用服务。
 *
 * @author LJD
 */
@Service
public class UserLifecycleService {
    private final CurrentUserService currentUsers;
    private final UserRepository users;
    private final MediaService media;
    private final UserCardStyleService cardStyleService;
    private final Clock clock;
    private final MemberActivityService activityService;

    /**
     * 创建用户生命周期服务。
     *
     * @param currentUsers 当前用户校验服务
     * @param users 用户仓储
     * @param media 媒体公开应用服务
     * @param cardStyleService 名片样式公开应用服务
     * @param clock 应用时钟
     * @param activityService 成员动态服务
     * @author LJD
     */
    public UserLifecycleService(CurrentUserService currentUsers, UserRepository users, MediaService media,
            UserCardStyleService cardStyleService, Clock clock, MemberActivityService activityService) {
        this.currentUsers = currentUsers;
        this.users = users;
        this.media = media;
        this.cardStyleService = cardStyleService;
        this.clock = clock;
        this.activityService = activityService;
    }

    /**
     * 上传并条件绑定当前 ACTIVE 用户的新头像。
     * 用户绑定、新头像激活与旧头像待删除转换在同一事务内完成；失败时仅保留 TEMPORARY 暂存媒体。
     *
     * @param userId 当前用户主键
     * @param bytes 原始图片内容
     * @param filename 原始文件名
     * @param contentType 客户端声明的内容类型
     * @return 安全的头像媒体响应
     * @author LJD
     */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public MediaUploadResponse uploadAvatar(UUID userId, byte[] bytes, String filename, String contentType) {
        currentUsers.requireActive(userId);
        UserAvatarBinding binding = users.lockActiveAvatarBinding(userId)
                .orElseThrow(() -> new BusinessException(ApiResultCode.ACCOUNT_NOT_ACTIVE));
        UUID oldAssetId = binding.avatarAssetId();
        MediaUploadResponse uploaded = media.stageTemporaryAvatar(userId, bytes, filename, contentType);
        OffsetDateTime now = OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC);
        if (!users.replaceAvatar(userId, oldAssetId, uploaded.id(), userId, now)) {
            throw new BusinessException(ApiResultCode.INTERNAL_ERROR, "头像绑定失败");
        }
        media.activateStagedAvatar(userId, uploaded.id());
        if (oldAssetId != null) {
            media.scheduleDeletion(userId, oldAssetId);
        }
        activityService.record(userId, MemberActivityType.AVATAR_UPDATED,
                MemberActivityScope.ANY_MEMBER_SURFACE);
        return uploaded;
    }

    /**
     * 立即关闭当前可用账号及其全部用户可见入口；DELETED 账号重复申请保持成功语义。
     * DISABLED 账号不得使用既有令牌发起删除请求。
     * 首次申请会在同一事务内将用户全部 ACTIVE 媒体转为等待删除。
     *
     * @param userId 当前用户主键
     * @author LJD
     */
    @Transactional
    public void requestDeletion(UUID userId) {
        OffsetDateTime now = OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC);
        if (users.requestDeletion(userId, userId, now)) {
            cardStyleService.detachBackgroundForAccountDeletion(userId, userId, now);
            media.scheduleOwnerMediaDeletion(userId, now);
            activityService.suppressAllEvents(userId);
            return;
        }
        String status = users.findAccountStatusById(userId).orElse(null);
        if ("DELETED".equals(status)) {
            return;
        }
        if ("DISABLED".equals(status)) {
            throw new BusinessException(ApiResultCode.ACCOUNT_NOT_ACTIVE);
        }
        throw new BusinessException(ApiResultCode.UNAUTHORIZED);
    }
}
