package com.youthmemory.modules.user;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.youthmemory.common.api.ApiResultCode;
import com.youthmemory.common.exception.BusinessException;
import com.youthmemory.common.security.CurrentUserService;
import com.youthmemory.modules.activity.service.MemberActivityService;
import com.youthmemory.modules.media.dto.MediaUploadResponse;
import com.youthmemory.modules.media.service.MediaPurpose;
import com.youthmemory.modules.media.service.MediaService;
import com.youthmemory.modules.user.repository.UserRepository;
import com.youthmemory.modules.user.repository.UserAvatarBinding;
import com.youthmemory.modules.user.card.UserCardStyleService;
import com.youthmemory.modules.user.service.UserLifecycleService;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

@ExtendWith(MockitoExtension.class)
class UserLifecycleServiceTest {
    private static final UUID USER_ID = UUID.randomUUID();
    private static final UUID OLD_ASSET_ID = UUID.randomUUID();
    private static final UUID NEW_ASSET_ID = UUID.randomUUID();
    private static final Instant NOW = Instant.parse("2026-07-13T08:00:00Z");

    @Mock private CurrentUserService currentUsers;
    @Mock private UserRepository users;
    @Mock private MediaService media;
    @Mock private UserCardStyleService cardStyleService;
    @Mock private MemberActivityService activityService;
    private UserLifecycleService service;

    @BeforeEach
    void setUp() {
        service = new UserLifecycleService(
                currentUsers, users, media, cardStyleService,
                Clock.fixed(NOW, ZoneOffset.UTC), activityService);
    }

    @Test
    void uploadAvatarBindsNewAssetAndSchedulesOldAssetDeletion() {
        byte[] bytes = {1, 2, 3};
        when(users.lockActiveAvatarBinding(USER_ID)).thenReturn(Optional.of(new UserAvatarBinding(OLD_ASSET_ID)));
        when(media.stageTemporaryAvatar(USER_ID, bytes, "avatar.png", "image/png"))
                .thenReturn(uploadResponse());
        when(users.replaceAvatar(USER_ID, OLD_ASSET_ID, NEW_ASSET_ID, USER_ID,
                NOW.atOffset(ZoneOffset.UTC))).thenReturn(true);

        MediaUploadResponse response = service.uploadAvatar(USER_ID, bytes, "avatar.png", "image/png");

        assertThat(response.id()).isEqualTo(NEW_ASSET_ID);
        verify(media).activateStagedAvatar(USER_ID, NEW_ASSET_ID);
        verify(media).scheduleDeletion(USER_ID, OLD_ASSET_ID);
    }

    @Test
    void failedBindingLeavesStagedAssetForTransactionalRollbackAndCleanup() {
        when(users.lockActiveAvatarBinding(USER_ID)).thenReturn(Optional.of(new UserAvatarBinding(OLD_ASSET_ID)));
        when(media.stageTemporaryAvatar(USER_ID, new byte[] {1}, "avatar.png", "image/png"))
                .thenReturn(uploadResponse());
        when(users.replaceAvatar(USER_ID, OLD_ASSET_ID, NEW_ASSET_ID, USER_ID,
                NOW.atOffset(ZoneOffset.UTC))).thenReturn(false);

        assertThatThrownBy(() -> service.uploadAvatar(USER_ID, new byte[] {1}, "avatar.png", "image/png"))
                .isInstanceOf(BusinessException.class)
                .extracting(error -> ((BusinessException) error).getResultCode())
                .isEqualTo(ApiResultCode.INTERNAL_ERROR);
        verify(media, never()).activateStagedAvatar(USER_ID, NEW_ASSET_ID);
        verify(media, never()).scheduleDeletion(USER_ID, OLD_ASSET_ID);
    }

    @Test
    void mediaUploadFailureNeverAttemptsBinding() {
        when(users.lockActiveAvatarBinding(USER_ID)).thenReturn(Optional.of(new UserAvatarBinding(null)));
        when(media.stageTemporaryAvatar(USER_ID, new byte[] {1}, "bad.exe", "image/png"))
                .thenThrow(new BusinessException(ApiResultCode.BAD_REQUEST));

        assertThatThrownBy(() -> service.uploadAvatar(USER_ID, new byte[] {1}, "bad.exe", "image/png"))
                .isInstanceOf(BusinessException.class);
        verify(users, never()).replaceAvatar(org.mockito.ArgumentMatchers.any(),
                org.mockito.ArgumentMatchers.any(), org.mockito.ArgumentMatchers.any(),
                org.mockito.ArgumentMatchers.any(), org.mockito.ArgumentMatchers.any());
    }

    @Test
    void activationFailurePropagatesWithoutSchedulingOldAsset() {
        when(users.lockActiveAvatarBinding(USER_ID)).thenReturn(Optional.of(new UserAvatarBinding(OLD_ASSET_ID)));
        when(media.stageTemporaryAvatar(USER_ID, new byte[] {1}, "avatar.png", "image/png"))
                .thenReturn(uploadResponse());
        when(users.replaceAvatar(USER_ID, OLD_ASSET_ID, NEW_ASSET_ID, USER_ID,
                NOW.atOffset(ZoneOffset.UTC))).thenReturn(true);
        org.mockito.Mockito.doThrow(new BusinessException(ApiResultCode.INTERNAL_ERROR))
                .when(media).activateStagedAvatar(USER_ID, NEW_ASSET_ID);

        assertThatThrownBy(() -> service.uploadAvatar(USER_ID, new byte[] {1}, "avatar.png", "image/png"))
                .isInstanceOf(BusinessException.class);
        verify(media, never()).scheduleDeletion(USER_ID, OLD_ASSET_ID);
    }

    @Test
    void oldAssetDeletionFailurePropagatesAfterStagedActivation() {
        when(users.lockActiveAvatarBinding(USER_ID)).thenReturn(Optional.of(new UserAvatarBinding(OLD_ASSET_ID)));
        when(media.stageTemporaryAvatar(USER_ID, new byte[] {1}, "avatar.png", "image/png"))
                .thenReturn(uploadResponse());
        when(users.replaceAvatar(USER_ID, OLD_ASSET_ID, NEW_ASSET_ID, USER_ID,
                NOW.atOffset(ZoneOffset.UTC))).thenReturn(true);
        org.mockito.Mockito.doThrow(new BusinessException(ApiResultCode.INTERNAL_ERROR))
                .when(media).scheduleDeletion(USER_ID, OLD_ASSET_ID);

        assertThatThrownBy(() -> service.uploadAvatar(USER_ID, new byte[] {1}, "avatar.png", "image/png"))
                .isInstanceOf(BusinessException.class);
        verify(media).activateStagedAvatar(USER_ID, NEW_ASSET_ID);
    }

    @Test
    void deletionRequestIsStableForAlreadyDeletedAccount() {
        when(users.requestDeletion(USER_ID, USER_ID, NOW.atOffset(ZoneOffset.UTC))).thenReturn(false);
        when(users.findAccountStatusById(USER_ID)).thenReturn(Optional.of("DELETED"));

        service.requestDeletion(USER_ID);

        verify(users).requestDeletion(USER_ID, USER_ID, NOW.atOffset(ZoneOffset.UTC));
    }

    @Test
    void deletionRequestRejectsDisabledOldTokenWithoutSchedulingMedia() {
        when(users.requestDeletion(USER_ID, USER_ID, NOW.atOffset(ZoneOffset.UTC))).thenReturn(false);
        when(users.findAccountStatusById(USER_ID)).thenReturn(Optional.of("DISABLED"));

        assertThatThrownBy(() -> service.requestDeletion(USER_ID))
                .isInstanceOf(BusinessException.class)
                .extracting(error -> ((BusinessException) error).getResultCode())
                .isEqualTo(ApiResultCode.ACCOUNT_NOT_ACTIVE);

        verify(media, never()).scheduleOwnerMediaDeletion(USER_ID, NOW.atOffset(ZoneOffset.UTC));
    }

    @Test
    void deletionRequestSchedulesAllOwnedActiveMediaAfterAccountTransition() {
        when(users.requestDeletion(USER_ID, USER_ID, NOW.atOffset(ZoneOffset.UTC))).thenReturn(true);

        service.requestDeletion(USER_ID);

        verify(cardStyleService).detachBackgroundForAccountDeletion(
                USER_ID, USER_ID, NOW.atOffset(ZoneOffset.UTC));
        verify(media).scheduleOwnerMediaDeletion(USER_ID, NOW.atOffset(ZoneOffset.UTC));
    }

    private static MediaUploadResponse uploadResponse() {
        return new MediaUploadResponse(NEW_ASSET_ID, MediaPurpose.AVATAR, "image/png", 3, 1, 1);
    }
}
