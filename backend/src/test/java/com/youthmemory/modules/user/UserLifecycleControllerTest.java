package com.youthmemory.modules.user;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.youthmemory.modules.media.dto.MediaUploadResponse;
import com.youthmemory.modules.media.service.MediaPurpose;
import com.youthmemory.modules.user.controller.UserController;
import com.youthmemory.modules.user.card.CardAccent;
import com.youthmemory.modules.user.card.CardAvatarShape;
import com.youthmemory.modules.user.card.CardBackground;
import com.youthmemory.modules.user.card.CardStyleResponse;
import com.youthmemory.modules.user.card.UserCardStyleService;
import com.youthmemory.modules.user.service.DirectoryService;
import com.youthmemory.modules.user.service.UserLifecycleService;
import com.youthmemory.modules.user.service.UserProfileService;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

@WebMvcTest(UserController.class)
@SuppressWarnings("null") // JDT cannot infer non-null Spring Security test post-processors.
class UserLifecycleControllerTest {
    private static final UUID USER_ID = UUID.randomUUID();
    private static final UUID ASSET_ID = UUID.randomUUID();

    @Autowired private MockMvc mockMvc;
    @MockitoBean private UserProfileService profiles;
    @MockitoBean private DirectoryService directory;
    @MockitoBean private UserLifecycleService lifecycle;
    @MockitoBean private UserCardStyleService cardStyles;

    @Test
    void avatarRouteAcceptsMultipartAndReturnsSafeBoundAssetResponse() throws Exception {
        byte[] bytes = {1, 2, 3};
        when(lifecycle.uploadAvatar(any(), any(), any(), any())).thenReturn(
                new MediaUploadResponse(ASSET_ID, MediaPurpose.AVATAR, "image/png", 3, 1, 1));

        mockMvc.perform(multipart("/api/v1/users/me/avatar")
                        .file(new MockMultipartFile("file", "avatar.png", "image/png", bytes))
                        .with(jwt().jwt(token -> token.subject(USER_ID.toString()))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.id").value(ASSET_ID.toString()))
                .andExpect(jsonPath("$.data.purpose").value("AVATAR"))
                .andExpect(jsonPath("$.data.objectKey").doesNotExist())
                .andExpect(jsonPath("$.data.url").doesNotExist());

        verify(lifecycle).uploadAvatar(USER_ID, bytes, "avatar.png", "image/png");
    }

    @Test
    void deletionRequestRouteDelegatesAuthenticatedUserAndReturnsStableSuccess() throws Exception {
        mockMvc.perform(post("/api/v1/users/me/deletion-request")
                        .with(jwt().jwt(token -> token.subject(USER_ID.toString()))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value(0));

        verify(lifecycle).requestDeletion(USER_ID);
    }

    @Test
    void cardBackgroundRouteAcceptsMultipartAndReturnsOnlyTheSafeBinding() throws Exception {
        byte[] bytes = {1, 2, 3};
        when(cardStyles.replaceBackground(any(), any(), any(), any())).thenReturn(
                new CardStyleResponse(
                        CardBackground.CUSTOM, ASSET_ID, CardAccent.DEFAULT, CardAvatarShape.CIRCLE,
                        true, true, true, true, true, true, true));

        mockMvc.perform(multipart("/api/v1/users/me/card-background")
                        .file(new MockMultipartFile("file", "background.png", "image/png", bytes))
                        .with(jwt().jwt(token -> token.subject(USER_ID.toString()))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.background").value("CUSTOM"))
                .andExpect(jsonPath("$.data.backgroundAssetId").value(ASSET_ID.toString()))
                .andExpect(jsonPath("$.data.objectKey").doesNotExist())
                .andExpect(jsonPath("$.data.bucketName").doesNotExist());

        verify(cardStyles).replaceBackground(USER_ID, bytes, "background.png", "image/png");
    }
}
