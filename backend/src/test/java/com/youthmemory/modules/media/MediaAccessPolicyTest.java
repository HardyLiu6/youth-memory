package com.youthmemory.modules.media;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.youthmemory.modules.media.entity.MediaAssetEntity;
import com.youthmemory.modules.media.service.MediaAccessPolicy;
import com.youthmemory.modules.media.service.MediaPurpose;
import com.youthmemory.modules.user.service.UserMediaVisibilityService;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class MediaAccessPolicyTest {

    private final UserMediaVisibilityService userVisibility = mock(UserMediaVisibilityService.class);
    private final MediaAccessPolicy policy = new MediaAccessPolicy(userVisibility);

    @Test
    void ownerCanAccessWithoutCrossModuleVisibilityLookup() {
        UUID ownerId = UUID.randomUUID();
        when(userVisibility.lockActiveParticipants(ownerId, ownerId)).thenReturn(true);

        assertThat(policy.canAccess(ownerId, asset(ownerId, MediaPurpose.AVATAR))).isTrue();

        verify(userVisibility).lockActiveParticipants(ownerId, ownerId);
    }

    @Test
    void nonOwnerAvatarUsesPublicUserVisibilityService() {
        UUID ownerId = UUID.randomUUID();
        UUID assetId = UUID.randomUUID();
        MediaAssetEntity asset = asset(ownerId, MediaPurpose.AVATAR);
        asset.setId(assetId);
        UUID viewerId = UUID.randomUUID();
        when(userVisibility.lockActiveParticipants(viewerId, ownerId)).thenReturn(true);
        when(userVisibility.isAvatarVisible(ownerId, assetId)).thenReturn(true);

        assertThat(policy.canAccess(viewerId, asset)).isTrue();

        verify(userVisibility).isAvatarVisible(ownerId, assetId);
    }

    @Test
    void nonOwnerSiteImageIsNotVisibleInP0() {
        UUID ownerId = UUID.randomUUID();
        UUID viewerId = UUID.randomUUID();
        when(userVisibility.lockActiveParticipants(viewerId, ownerId)).thenReturn(true);

        assertThat(policy.canAccess(viewerId, asset(ownerId, MediaPurpose.SITE_IMAGE))).isFalse();

        verify(userVisibility).lockActiveParticipants(viewerId, ownerId);
    }

    @Test
    void nonOwnerCardBackgroundRequiresTheCurrentPublicBinding() {
        UUID ownerId = UUID.randomUUID();
        UUID assetId = UUID.randomUUID();
        MediaAssetEntity asset = asset(ownerId, MediaPurpose.PROFILE_CARD_BACKGROUND);
        asset.setId(assetId);
        UUID viewerId = UUID.randomUUID();
        when(userVisibility.lockActiveParticipants(viewerId, ownerId)).thenReturn(true);
        when(userVisibility.isCurrentPublicCardBackground(ownerId, assetId)).thenReturn(true);

        assertThat(policy.canAccess(viewerId, asset)).isTrue();

        verify(userVisibility).isCurrentPublicCardBackground(ownerId, assetId);
    }

    @Test
    void nonOwnerCannotAccessDetachedCardBackground() {
        UUID ownerId = UUID.randomUUID();
        UUID assetId = UUID.randomUUID();
        MediaAssetEntity asset = asset(ownerId, MediaPurpose.PROFILE_CARD_BACKGROUND);
        asset.setId(assetId);
        UUID viewerId = UUID.randomUUID();
        when(userVisibility.lockActiveParticipants(viewerId, ownerId)).thenReturn(true);
        when(userVisibility.isCurrentPublicCardBackground(ownerId, assetId)).thenReturn(false);

        assertThat(policy.canAccess(viewerId, asset)).isFalse();

        verify(userVisibility).isCurrentPublicCardBackground(ownerId, assetId);
    }

    @Test
    void inactiveOwnerFailsClosedBeforeBindingLookup() {
        UUID ownerId = UUID.randomUUID();
        UUID viewerId = UUID.randomUUID();
        MediaAssetEntity asset = asset(ownerId, MediaPurpose.PROFILE_CARD_BACKGROUND);
        when(userVisibility.lockActiveParticipants(viewerId, ownerId)).thenReturn(false);

        assertThat(policy.canAccess(viewerId, asset)).isFalse();

        verify(userVisibility).lockActiveParticipants(viewerId, ownerId);
        verify(userVisibility, org.mockito.Mockito.never())
                .isCurrentPublicCardBackground(org.mockito.ArgumentMatchers.any(), org.mockito.ArgumentMatchers.any());
    }

    private static MediaAssetEntity asset(UUID ownerId, MediaPurpose purpose) {
        MediaAssetEntity asset = new MediaAssetEntity();
        asset.setId(UUID.randomUUID());
        asset.setOwnerId(ownerId);
        asset.setPurpose(purpose.name());
        asset.setStatus("ACTIVE");
        return asset;
    }
}
