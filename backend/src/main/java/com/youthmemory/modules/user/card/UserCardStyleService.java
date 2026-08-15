package com.youthmemory.modules.user.card;

import com.youthmemory.common.api.ApiResultCode;
import com.youthmemory.common.exception.BusinessException;
import com.youthmemory.common.security.CurrentUserService;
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
