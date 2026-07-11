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

        assertThat(policy.canAccess(ownerId, asset(ownerId, MediaPurpose.AVATAR))).isTrue();

        verifyNoInteractions(userVisibility);
    }

    @Test
    void nonOwnerAvatarUsesPublicUserVisibilityService() {
        UUID ownerId = UUID.randomUUID();
        UUID assetId = UUID.randomUUID();
        MediaAssetEntity asset = asset(ownerId, MediaPurpose.AVATAR);
        asset.setId(assetId);
        when(userVisibility.isAvatarVisible(ownerId, assetId)).thenReturn(true);

        assertThat(policy.canAccess(UUID.randomUUID(), asset)).isTrue();

        verify(userVisibility).isAvatarVisible(ownerId, assetId);
    }

    @Test
    void nonOwnerSiteImageIsNotVisibleInP0() {
        UUID ownerId = UUID.randomUUID();

        assertThat(policy.canAccess(UUID.randomUUID(), asset(ownerId, MediaPurpose.SITE_IMAGE))).isFalse();

        verifyNoInteractions(userVisibility);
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
