package com.youthmemory.modules.user;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.youthmemory.common.api.ApiResultCode;
import com.youthmemory.common.exception.BusinessException;
import com.youthmemory.common.security.CurrentUserService;
import com.youthmemory.modules.media.service.MediaService;
import com.youthmemory.modules.media.dto.MediaUploadResponse;
import com.youthmemory.modules.media.service.MediaPurpose;
import com.youthmemory.modules.user.card.CardAccent;
import com.youthmemory.modules.user.card.CardAvatarShape;
import com.youthmemory.modules.user.card.CardBackground;
import com.youthmemory.modules.user.card.CardStyleResponse;
import com.youthmemory.modules.user.card.UpdateCardStyleRequest;
import com.youthmemory.modules.user.card.UserCardStyleRepository;
import com.youthmemory.modules.user.card.UserCardStyleService;
import com.youthmemory.modules.user.repository.UserRepository;
import java.time.Clock;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.InOrder;
import org.mockito.junit.jupiter.MockitoExtension;

@ExtendWith(MockitoExtension.class)
class UserCardStyleServiceTest {

    private static final UUID OWNER_ID = UUID.fromString("81000000-0000-0000-0000-000000000001");
    private static final UUID ASSET_ID = UUID.fromString("82000000-0000-0000-0000-000000000001");
    private static final OffsetDateTime NOW = OffsetDateTime.ofInstant(
            Instant.parse("2026-08-06T08:00:00Z"), ZoneOffset.UTC);

    @Mock private CurrentUserService currentUserService;
    @Mock private UserRepository userRepository;
    @Mock private UserCardStyleRepository repository;
    @Mock private MediaService mediaService;
    private UserCardStyleService service;

    @BeforeEach
    void setUp() {
        service = new UserCardStyleService(
                currentUserService, userRepository, repository, mediaService,
                Clock.fixed(NOW.toInstant(), ZoneOffset.UTC));
    }

    @Test
    void absentStyleReadsDefaultsWithoutCreatingPersistentState() {
        when(repository.findByUserId(OWNER_ID)).thenReturn(Optional.empty());

        assertThat(service.get(OWNER_ID)).isEqualTo(CardStyleResponse.defaults());

        verify(repository).findByUserId(OWNER_ID);
        verify(repository, never()).upsertBuiltIn(
                org.mockito.ArgumentMatchers.any(), org.mockito.ArgumentMatchers.any(),
                org.mockito.ArgumentMatchers.any(), org.mockito.ArgumentMatchers.any(),
                org.mockito.ArgumentMatchers.any());
        verifyNoInteractions(currentUserService, userRepository, mediaService);
    }

    @Test
    void activeOwnerCanFullyReplaceBuiltInStyle() {
        UpdateCardStyleRequest request = builtInRequest();
        when(userRepository.lockAccountStatusById(OWNER_ID)).thenReturn(Optional.of("ACTIVE"));
        when(repository.lockByUserId(OWNER_ID)).thenReturn(Optional.empty());
        when(repository.upsertBuiltIn(OWNER_ID, request, null, OWNER_ID, NOW)).thenReturn(true);

        CardStyleResponse updated = service.update(OWNER_ID, request);

        assertThat(updated).isEqualTo(new CardStyleResponse(
                CardBackground.FILMSTRIP, null, CardAccent.BLUE, CardAvatarShape.SQUIRCLE,
                true, true, false, true, false, true, false));
        verify(currentUserService).requireActive(OWNER_ID);
        verify(repository).upsertBuiltIn(OWNER_ID, request, null, OWNER_ID, NOW);
    }

    @Test
    void switchingFromCustomToBuiltInClearsBindingBeforeSchedulingDetachedAsset() {
        UpdateCardStyleRequest request = builtInRequest();
        CardStyleResponse custom = new CardStyleResponse(
                CardBackground.CUSTOM, ASSET_ID, CardAccent.FILM, CardAvatarShape.CIRCLE,
                true, true, true, true, true, true, true);
        when(userRepository.lockAccountStatusById(OWNER_ID)).thenReturn(Optional.of("ACTIVE"));
        when(repository.lockByUserId(OWNER_ID))
                .thenReturn(Optional.of(new UserCardStyleRepository.StoredCardStyle(custom, 4)));
        when(repository.upsertBuiltIn(OWNER_ID, request, 4, OWNER_ID, NOW)).thenReturn(true);

        CardStyleResponse updated = service.update(OWNER_ID, request);

        assertThat(updated.backgroundAssetId()).isNull();
        InOrder order = inOrder(repository, mediaService);
        order.verify(repository).upsertBuiltIn(OWNER_ID, request, 4, OWNER_ID, NOW);
        order.verify(mediaService).scheduleDeletion(OWNER_ID, ASSET_ID);
    }

    @Test
    void customStyleReplacementRetainsOnlyTheServerBoundAsset() {
        UpdateCardStyleRequest request = new UpdateCardStyleRequest(
                CardBackground.CUSTOM, CardAccent.GREEN, CardAvatarShape.SQUIRCLE,
                false, false, false, false, false, false, false);
        CardStyleResponse custom = new CardStyleResponse(
                CardBackground.CUSTOM, ASSET_ID, CardAccent.DEFAULT, CardAvatarShape.CIRCLE,
                true, true, true, true, true, true, true);
        when(userRepository.lockAccountStatusById(OWNER_ID)).thenReturn(Optional.of("ACTIVE"));
        when(repository.lockByUserId(OWNER_ID))
                .thenReturn(Optional.of(new UserCardStyleRepository.StoredCardStyle(custom, 2)));
        when(repository.updateCustom(OWNER_ID, request, ASSET_ID, 2, OWNER_ID, NOW)).thenReturn(true);

        CardStyleResponse updated = service.update(OWNER_ID, request);

        assertThat(updated.backgroundAssetId()).isEqualTo(ASSET_ID);
        assertThat(updated.showAvatar()).isFalse();
        verify(repository).updateCustom(OWNER_ID, request, ASSET_ID, 2, OWNER_ID, NOW);
        verifyNoInteractions(mediaService);
    }

    @Test
    void customStyleWithoutServerBindingIsRejectedBeforeWrite() {
        UpdateCardStyleRequest request = new UpdateCardStyleRequest(
                CardBackground.CUSTOM, CardAccent.DEFAULT, CardAvatarShape.CIRCLE,
                true, true, true, true, true, true, true);
        when(userRepository.lockAccountStatusById(OWNER_ID)).thenReturn(Optional.of("ACTIVE"));
        when(repository.lockByUserId(OWNER_ID)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.update(OWNER_ID, request))
                .isInstanceOfSatisfying(BusinessException.class,
                        exception -> assertThat(exception.getResultCode()).isEqualTo(ApiResultCode.BAD_REQUEST));

        verify(repository, never()).updateCustom(
                org.mockito.ArgumentMatchers.any(), org.mockito.ArgumentMatchers.any(),
                org.mockito.ArgumentMatchers.any(), org.mockito.ArgumentMatchers.anyInt(),
                org.mockito.ArgumentMatchers.any(), org.mockito.ArgumentMatchers.any());
    }

    @Test
    void replacementStagesBindsActivatesAndSchedulesThePreviousBackgroundInOrder() {
        UUID newAssetId = UUID.fromString("82000000-0000-0000-0000-000000000002");
        CardStyleResponse custom = new CardStyleResponse(
                CardBackground.CUSTOM, ASSET_ID, CardAccent.FILM, CardAvatarShape.SQUIRCLE,
                false, true, false, true, false, true, false);
        when(mediaService.stageTemporaryCardBackground(
                OWNER_ID, new byte[] {1, 2}, "new.png", "image/png"))
                .thenReturn(new MediaUploadResponse(
                        newAssetId, MediaPurpose.PROFILE_CARD_BACKGROUND, "image/png", 2, 1, 1));
        when(userRepository.lockAccountStatusById(OWNER_ID)).thenReturn(Optional.of("ACTIVE"));
        when(repository.lockByUserId(OWNER_ID))
                .thenReturn(Optional.of(new UserCardStyleRepository.StoredCardStyle(custom, 4)));
        when(repository.bindCustom(OWNER_ID, newAssetId, 4, OWNER_ID, NOW)).thenReturn(true);

        CardStyleResponse response = service.replaceBackground(
                OWNER_ID, new byte[] {1, 2}, "new.png", "image/png");

        assertThat(response).isEqualTo(new CardStyleResponse(
                CardBackground.CUSTOM, newAssetId, CardAccent.FILM, CardAvatarShape.SQUIRCLE,
                false, true, false, true, false, true, false));
        InOrder order = inOrder(repository, mediaService);
        order.verify(mediaService).stageTemporaryCardBackground(
                OWNER_ID, new byte[] {1, 2}, "new.png", "image/png");
        order.verify(repository).lockByUserId(OWNER_ID);
        order.verify(repository).bindCustom(OWNER_ID, newAssetId, 4, OWNER_ID, NOW);
        order.verify(mediaService).activateStagedCardBackground(OWNER_ID, newAssetId);
        order.verify(mediaService).scheduleDeletion(OWNER_ID, ASSET_ID);
    }

    @Test
    void bindingFailureLeavesTheNewBackgroundStagedAndTheOldBindingUntouched() {
        UUID newAssetId = UUID.fromString("82000000-0000-0000-0000-000000000002");
        CardStyleResponse custom = new CardStyleResponse(
                CardBackground.CUSTOM, ASSET_ID, CardAccent.DEFAULT, CardAvatarShape.CIRCLE,
                true, true, true, true, true, true, true);
        when(mediaService.stageTemporaryCardBackground(
                OWNER_ID, new byte[] {1}, "new.png", "image/png"))
                .thenReturn(new MediaUploadResponse(
                        newAssetId, MediaPurpose.PROFILE_CARD_BACKGROUND, "image/png", 1, 1, 1));
        when(userRepository.lockAccountStatusById(OWNER_ID)).thenReturn(Optional.of("ACTIVE"));
        when(repository.lockByUserId(OWNER_ID))
                .thenReturn(Optional.of(new UserCardStyleRepository.StoredCardStyle(custom, 2)));
        when(repository.bindCustom(OWNER_ID, newAssetId, 2, OWNER_ID, NOW)).thenReturn(false);

        assertThatThrownBy(() -> service.replaceBackground(
                OWNER_ID, new byte[] {1}, "new.png", "image/png"))
                .isInstanceOfSatisfying(BusinessException.class,
                        exception -> assertThat(exception.getResultCode())
                                .isEqualTo(ApiResultCode.INTERNAL_ERROR));

        verify(mediaService, never()).activateStagedCardBackground(any(), any());
        verify(mediaService, never()).scheduleDeletion(any(), any());
    }

    @Test
    void staleVersionFailsAsConflictWithoutDeletingCurrentBinding() {
        CardStyleResponse custom = new CardStyleResponse(
                CardBackground.CUSTOM, ASSET_ID, CardAccent.DEFAULT, CardAvatarShape.CIRCLE,
                true, true, true, true, true, true, true);
        UpdateCardStyleRequest request = builtInRequest();
        when(userRepository.lockAccountStatusById(OWNER_ID)).thenReturn(Optional.of("ACTIVE"));
        when(repository.lockByUserId(OWNER_ID))
                .thenReturn(Optional.of(new UserCardStyleRepository.StoredCardStyle(custom, 6)));
        when(repository.upsertBuiltIn(OWNER_ID, request, 6, OWNER_ID, NOW)).thenReturn(false);

        assertThatThrownBy(() -> service.update(OWNER_ID, request))
                .isInstanceOfSatisfying(BusinessException.class,
                        exception -> assertThat(exception.getResultCode()).isEqualTo(ApiResultCode.CONFLICT));

        verifyNoInteractions(mediaService);
    }

    @Test
    void lockedNonActiveOwnerAndNullableSwitchesNeverReachCardWrite() {
        when(userRepository.lockAccountStatusById(OWNER_ID)).thenReturn(Optional.of("DISABLED"));
        assertThatThrownBy(() -> service.update(OWNER_ID, builtInRequest()))
                .isInstanceOfSatisfying(BusinessException.class,
                        exception -> assertThat(exception.getResultCode())
                                .isEqualTo(ApiResultCode.ACCOUNT_NOT_ACTIVE));

        UpdateCardStyleRequest nullable = new UpdateCardStyleRequest(
                CardBackground.GRAIN, CardAccent.DEFAULT, CardAvatarShape.CIRCLE,
                null, true, true, true, true, true, true);
        assertThatThrownBy(() -> service.update(OWNER_ID, nullable))
                .isInstanceOfSatisfying(BusinessException.class,
                        exception -> assertThat(exception.getResultCode()).isEqualTo(ApiResultCode.BAD_REQUEST));

        verifyNoInteractions(repository, mediaService);
    }

    private static UpdateCardStyleRequest builtInRequest() {
        return new UpdateCardStyleRequest(
                CardBackground.FILMSTRIP, CardAccent.BLUE, CardAvatarShape.SQUIRCLE,
                true, true, false, true, false, true, false);
    }
}
