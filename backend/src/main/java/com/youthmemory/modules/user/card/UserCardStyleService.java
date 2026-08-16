package com.youthmemory.modules.user.card;

import com.youthmemory.common.api.ApiResultCode;
import com.youthmemory.common.exception.BusinessException;
import com.youthmemory.common.security.CurrentUserService;
import com.youthmemory.modules.media.dto.MediaUploadResponse;
import com.youthmemory.modules.media.service.MediaService;
import com.youthmemory.modules.user.repository.UserRepository;
import java.time.Clock;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 用户名片样式应用服务，负责默认读取、完整替换、并发保护和旧背景回收调度。
 *
 * @author LJD
 */
@Service
public class UserCardStyleService {

    private final CurrentUserService currentUserService;
    private final UserRepository userRepository;
    private final UserCardStyleRepository repository;
    private final MediaService mediaService;
    private final Clock clock;

    /**
     * 创建用户名片样式服务。
     *
     * @param currentUserService 当前用户状态校验服务
     * @param userRepository 用户仓储
     * @param repository 名片样式仓储
     * @param mediaService 媒体公开应用服务
     * @param clock 应用时钟
     * @author LJD
     */
    public UserCardStyleService(
            CurrentUserService currentUserService,
            UserRepository userRepository,
            UserCardStyleRepository repository,
            MediaService mediaService,
            Clock clock) {
        this.currentUserService = currentUserService;
        this.userRepository = userRepository;
        this.repository = repository;
        this.mediaService = mediaService;
        this.clock = clock;
    }

    /**
     * 读取指定用户的服务端样式；无记录时只返回固定默认值，不写数据库。
     *
     * @param userId 用户主键
     * @return 已保存样式或固定默认样式
     * @author LJD
     */
    @Transactional(readOnly = true)
    public CardStyleResponse get(UUID userId) {
        return repository.findByUserId(userId)
                .map(UserCardStyleRepository.StoredCardStyle::style)
                .orElseGet(CardStyleResponse::defaults);
    }

    /**
     * 为当前 ACTIVE 用户完整替换受控样式。
     *
     * <p>CUSTOM 请求只能保留服务端当前绑定，不能从请求任意绑定资源主键；切回内置背景后，
     * 已分离资源通过媒体模块公开服务进入回收流程。</p>
     *
     * @param userId 当前用户主键
     * @param request 完整样式请求
     * @return 更新后的权威样式
     * @author LJD
     */
    @Transactional
    public CardStyleResponse update(UUID userId, UpdateCardStyleRequest request) {
        validate(request);
        currentUserService.requireActive(userId);
        String status = userRepository.lockAccountStatusById(userId)
                .orElseThrow(() -> new BusinessException(ApiResultCode.NOT_FOUND));
        if (!"ACTIVE".equals(status)) {
            throw new BusinessException(ApiResultCode.ACCOUNT_NOT_ACTIVE);
        }

        UserCardStyleRepository.StoredCardStyle stored = repository.lockByUserId(userId).orElse(null);
        Integer expectedVersion = stored == null ? null : stored.version();
        UUID boundAssetId = stored == null ? null : stored.style().backgroundAssetId();
        OffsetDateTime now = OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC);

        boolean updated;
        CardStyleResponse response;
        if (request.background() == CardBackground.CUSTOM) {
            if (boundAssetId == null || expectedVersion == null) {
                throw new BusinessException(ApiResultCode.BAD_REQUEST);
            }
            updated = repository.updateCustom(
                    userId, request, boundAssetId, expectedVersion, userId, now);
            response = response(request, boundAssetId);
        } else {
            updated = repository.upsertBuiltIn(
                    userId, request, expectedVersion, userId, now);
            response = response(request, null);
        }
        if (!updated) {
            throw new BusinessException(ApiResultCode.CONFLICT);
        }
        if (boundAssetId != null && request.background() != CardBackground.CUSTOM) {
            mediaService.scheduleDeletion(userId, boundAssetId);
        }
        return response;
    }

    /**
     * 净化、暂存并原子替换当前 ACTIVE 用户的名片背景。
     *
     * <p>媒体元数据以独立事务暂存；名片绑定、新媒体激活和旧媒体删除调度在同一
     * 用户事务内完成。后三步任一失败时回滚旧绑定，新媒体保持 TEMPORARY 供定时清理。</p>
     *
     * @param userId 当前用户主键
     * @param bytes 原始图片内容
     * @param originalFilename 原始文件名
     * @param claimedContentType 客户端声明的 MIME 类型
     * @return 包含服务端当前背景绑定的权威名片样式
     * @author LJD
     */
    @Transactional
    public CardStyleResponse replaceBackground(
            UUID userId,
            byte[] bytes,
            String originalFilename,
            String claimedContentType) {
        MediaUploadResponse staged = mediaService.stageTemporaryCardBackground(
                userId, bytes, originalFilename, claimedContentType);
        String status = userRepository.lockAccountStatusById(userId)
                .orElseThrow(() -> new BusinessException(ApiResultCode.NOT_FOUND));
        if (!"ACTIVE".equals(status)) {
            throw new BusinessException(ApiResultCode.ACCOUNT_NOT_ACTIVE);
        }

        UserCardStyleRepository.StoredCardStyle stored = repository.lockByUserId(userId).orElse(null);
        Integer expectedVersion = stored == null ? null : stored.version();
        CardStyleResponse existing = stored == null ? CardStyleResponse.defaults() : stored.style();
        UUID oldAssetId = existing.backgroundAssetId();
        OffsetDateTime now = OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC);

        if (!repository.bindCustom(userId, staged.id(), expectedVersion, userId, now)) {
            throw new BusinessException(ApiResultCode.INTERNAL_ERROR, "名片背景绑定失败");
        }
        mediaService.activateStagedCardBackground(userId, staged.id());
        if (oldAssetId != null) {
            mediaService.scheduleDeletion(userId, oldAssetId);
        }
        return new CardStyleResponse(
                CardBackground.CUSTOM,
                staged.id(),
                existing.accent(),
                existing.avatarShape(),
                existing.showAvatar(),
                existing.showRealNameBadge(),
                existing.showBio(),
                existing.showCity(),
                existing.showGraduationYear(),
                existing.showClassName(),
                existing.showCurrentStatus());
    }

    /**
     * 在账号删除事务内撤销当前名片背景绑定。
     *
     * @param userId 被删除的用户主键
     * @param actorId 操作人主键
     * @param now 撤销时间
     * @author LJD
     */
    @Transactional
    public void detachBackgroundForAccountDeletion(UUID userId, UUID actorId, OffsetDateTime now) {
        UserCardStyleRepository.StoredCardStyle stored = repository.lockByUserId(userId).orElse(null);
        if (stored == null || stored.style().backgroundAssetId() == null) {
            return;
        }
        if (!repository.clearBindingIfMatches(userId, stored.style().backgroundAssetId(),
                stored.version(), actorId, now)) {
            throw new BusinessException(ApiResultCode.INTERNAL_ERROR, "名片背景撤销失败");
        }
    }

    /**
     * 在管理员媒体删除事务内撤销仍匹配的名片背景绑定。
     *
     * @param assetId 待删除媒体主键
     * @param actorId 管理员主键
     * @author LJD
     */
    @Transactional
    public void detachBackgroundForMediaDeletion(UUID assetId, UUID actorId) {
        UserCardStyleRepository.BackgroundBinding binding = repository.lockByBackgroundAssetId(assetId)
                .orElse(null);
        if (binding == null) {
            return;
        }
        OffsetDateTime now = OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC);
        if (!repository.clearBindingIfMatches(
                binding.userId(), binding.assetId(), binding.version(), actorId, now)) {
            throw new BusinessException(ApiResultCode.INTERNAL_ERROR, "名片背景撤销失败");
        }
    }

    private static CardStyleResponse response(UpdateCardStyleRequest request, UUID backgroundAssetId) {
        return new CardStyleResponse(
                request.background(), backgroundAssetId, request.accent(), request.avatarShape(),
                request.showAvatar(), request.showRealNameBadge(), request.showBio(), request.showCity(),
                request.showGraduationYear(), request.showClassName(), request.showCurrentStatus());
    }

    private static void validate(UpdateCardStyleRequest request) {
        if (request == null
                || request.background() == null
                || request.accent() == null
                || request.avatarShape() == null
                || request.showAvatar() == null
                || request.showRealNameBadge() == null
                || request.showBio() == null
                || request.showCity() == null
                || request.showGraduationYear() == null
                || request.showClassName() == null
                || request.showCurrentStatus() == null) {
            throw new BusinessException(ApiResultCode.BAD_REQUEST);
        }
    }
}
