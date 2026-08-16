package com.youthmemory.modules.media;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.clearInvocations;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.youthmemory.common.security.CurrentUserService;
import com.youthmemory.modules.media.config.MediaProperties;
import com.youthmemory.modules.media.controller.MediaController;
import com.youthmemory.modules.media.entity.MediaAssetEntity;
import com.youthmemory.modules.media.repository.MediaAssetRepository;
import com.youthmemory.modules.media.service.MediaAccessPolicy;
import com.youthmemory.modules.media.service.MediaImageProcessor;
import com.youthmemory.modules.media.service.MediaPurpose;
import com.youthmemory.modules.media.service.MediaService;
import com.youthmemory.modules.media.storage.MediaStorageGateway;
import java.awt.Color;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.net.URI;
import java.time.Duration;
import java.util.Optional;
import java.util.UUID;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.NullAndEmptySource;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;

@WebMvcTest(MediaController.class)
@Import({MediaService.class, MediaImageProcessor.class, MediaControllerTest.MediaTestConfig.class})
@SuppressWarnings("null") // JDT cannot infer non-null Spring Security test post-processors.
class MediaControllerTest {

    private static final UUID OWNER_ID = UUID.fromString("10000000-0000-0000-0000-000000000001");
    private static final UUID VIEWER_ID = UUID.fromString("10000000-0000-0000-0000-000000000002");

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private CurrentUserService currentUsers;

    @MockitoBean
    private MediaStorageGateway storage;

    @MockitoBean
    private MediaAssetRepository repository;

    @MockitoBean
    private MediaAccessPolicy accessPolicy;

    @BeforeEach
    void persistInsertedAsset() {
        when(repository.insert(any())).thenAnswer(invocation -> invocation.getArgument(0));
        when(repository.activateTemporary(any())).thenReturn(true);
    }

    @Test
    void uploadsAvatarWhenBytesMimeAndExtensionMatch() throws Exception {
        byte[] png = image("png", 8, 6);
        MockMultipartFile file = new MockMultipartFile(
                "file", "private-name.png", "image/png", png);

        mockMvc.perform(multipart("/api/v1/media")
                        .file(file)
                        .param("purpose", "AVATAR")
                        .with(jwt().jwt(token -> token.subject(OWNER_ID.toString()))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value(0))
                .andExpect(jsonPath("$.data.purpose").value("AVATAR"))
                .andExpect(jsonPath("$.data.contentType").value("image/png"))
                .andExpect(jsonPath("$.data.width").value(8))
                .andExpect(jsonPath("$.data.height").value(6))
                .andExpect(jsonPath("$.data.objectKey").doesNotExist())
                .andExpect(jsonPath("$.data.url").doesNotExist());

        verify(currentUsers).requireActive(OWNER_ID);
        ArgumentCaptor<MediaAssetEntity> asset = ArgumentCaptor.forClass(MediaAssetEntity.class);
        verify(repository).insert(asset.capture());
        assertThat(asset.getValue().getStatus()).isEqualTo("TEMPORARY");
        assertThat(asset.getValue().getObjectKey()).startsWith("avatars/").endsWith(".png")
                .doesNotContain("private-name")
                .doesNotContain(OWNER_ID.toString());
        verify(repository).activateTemporary(asset.getValue().getId());
    }

    @Test
    void uploadsSiteImageAndReturnsServerMeasuredSize() throws Exception {
        byte[] jpeg = image("jpg", 12, 7);
        MockMultipartFile file = new MockMultipartFile(
                "file", "site.jpg", "image/jpeg", jpeg);

        mockMvc.perform(multipart("/api/v1/media")
                        .file(file)
                        .param("purpose", "SITE_IMAGE")
                        .with(jwt().jwt(token -> token.subject(OWNER_ID.toString()))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.purpose").value("SITE_IMAGE"))
                .andExpect(jsonPath("$.data.contentType").value("image/jpeg"))
                .andExpect(jsonPath("$.data.sizeBytes").isNumber())
                .andExpect(jsonPath("$.data.width").value(12))
                .andExpect(jsonPath("$.data.height").value(7));
    }

    @Test
    void rejectsOversizedAvatarBeforeStorage() throws Exception {
        MockMultipartFile file = new MockMultipartFile(
                "file", "large.png", "image/png", new byte[101]);

        mockMvc.perform(multipart("/api/v1/media")
                        .file(file)
                        .param("purpose", "AVATAR")
                        .with(jwt().jwt(token -> token.subject(OWNER_ID.toString()))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("头像图片不能超过 100 字节"));

        verify(storage, never()).put(any(), any(), any(), any());
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "payload.exe", "vector.svg", "no-extension", "../avatar.jpg", "folder\\avatar.png", "avatar.jpg.exe"
    })
    void rejectsUnsupportedOrMissingOriginalExtension(String filename) throws Exception {
        MockMultipartFile file = new MockMultipartFile(
                "file", filename, "image/png", image("png", 8, 6));

        mockMvc.perform(multipart("/api/v1/media")
                        .file(file)
                        .param("purpose", "AVATAR")
                        .with(jwt().jwt(token -> token.subject(OWNER_ID.toString()))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("仅支持 JPG、JPEG、PNG 或 WebP 文件扩展名"));

        verify(storage, never()).put(any(), any(), any(), any());
    }

    @ParameterizedTest(name = "{0}")
    @CsvSource({
            "avatar.jpg,image/jpeg,jpg",
            "avatar.JPEG,image/jpeg,jpg",
            "avatar.png,image/png,png",
            "avatar.webp,image/webp,webp"
    })
    void acceptsMatchingBytesMimeAndExtension(String filename, String contentType, String imageFormat)
            throws Exception {
        MockMultipartFile file = new MockMultipartFile(
                "file", filename, contentType, image(imageFormat, 8, 6));

        mockMvc.perform(multipart("/api/v1/media")
                        .file(file)
                        .param("purpose", "SITE_IMAGE")
                        .with(jwt().jwt(token -> token.subject(OWNER_ID.toString()))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.contentType").value(contentType));
    }

    @ParameterizedTest(name = "{0}")
    @CsvSource({
            "private-name.jpg,image/png,png",
            "private-name.png,image/jpeg,jpg",
            "private-name.webp,image/png,png"
    })
    void rejectsExtensionMismatchWithoutLeakingOriginalFilename(
            String filename, String contentType, String imageFormat) throws Exception {
        MockMultipartFile file = new MockMultipartFile(
                "file", filename, contentType, image(imageFormat, 8, 6));

        mockMvc.perform(multipart("/api/v1/media")
                        .file(file)
                        .param("purpose", "SITE_IMAGE")
                        .with(jwt().jwt(token -> token.subject(OWNER_ID.toString()))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value(40000))
                .andExpect(jsonPath("$.message").value("图片文件扩展名与真实格式不一致"))
                .andExpect(result -> assertThat(result.getResponse().getContentAsString())
                        .doesNotContain(filename)
                        .doesNotContain("avatars-private")
                        .doesNotContain("java."));

        verify(repository, never()).insert(any());
        verify(storage, never()).put(any(), any(), any(), any());
    }

    @Test
    void rejectsForgedMimeWithoutLeakingOriginalFilename() throws Exception {
        String filename = "private-name.png";
        MockMultipartFile file = new MockMultipartFile(
                "file", filename, "image/jpeg", image("png", 8, 6));

        mockMvc.perform(multipart("/api/v1/media")
                        .file(file)
                        .param("purpose", "SITE_IMAGE")
                        .with(jwt().jwt(token -> token.subject(OWNER_ID.toString()))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value(40000))
                .andExpect(jsonPath("$.message").value("图片声明类型与真实格式不一致"))
                .andExpect(result -> assertThat(result.getResponse().getContentAsString())
                        .doesNotContain(filename)
                        .doesNotContain("java."));

        verify(repository, never()).insert(any());
        verify(storage, never()).put(any(), any(), any(), any());
    }

    @Test
    void rejectsFakeImageWithoutLeakingOriginalFilenameOrInternals() throws Exception {
        String filename = "private-name.png";
        MockMultipartFile file = new MockMultipartFile(
                "file", filename, "image/png", "not-an-image".getBytes(java.nio.charset.StandardCharsets.UTF_8));

        mockMvc.perform(multipart("/api/v1/media")
                        .file(file)
                        .param("purpose", "SITE_IMAGE")
                        .with(jwt().jwt(token -> token.subject(OWNER_ID.toString()))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value(40000))
                .andExpect(jsonPath("$.message").value("仅支持 JPG、PNG 或 WebP 图片"))
                .andExpect(result -> assertThat(result.getResponse().getContentAsString())
                        .doesNotContain(filename)
                        .doesNotContain("java.")
                        .doesNotContain("not-an-image"));

        verify(repository, never()).insert(any());
        verify(storage, never()).put(any(), any(), any(), any());
    }

    @ParameterizedTest(name = "declared MIME [{0}]")
    @NullAndEmptySource
    @ValueSource(strings = {"application/octet-stream", "image/jpg"})
    void rejectsMissingUnsupportedOrNonCanonicalMime(String contentType) throws Exception {
        MockMultipartFile file = new MockMultipartFile(
                "file", "private-name.jpg", contentType, image("jpg", 8, 6));

        mockMvc.perform(multipart("/api/v1/media")
                        .file(file)
                        .param("purpose", "SITE_IMAGE")
                        .with(jwt().jwt(token -> token.subject(OWNER_ID.toString()))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value(40000))
                .andExpect(jsonPath("$.message").value("图片声明类型与真实格式不一致"))
                .andExpect(result -> assertThat(result.getResponse().getContentAsString())
                        .doesNotContain("private-name.jpg")
                        .doesNotContain("java."));

        verify(repository, never()).insert(any());
        verify(storage, never()).put(any(), any(), any(), any());
    }

    @Test
    void ownerReceivesPrivateAccessUrlWithAtMostFiveMinuteTtl() throws Exception {
        UUID assetId = UUID.randomUUID();
        MediaAssetEntity asset = activeAsset(assetId, OWNER_ID);
        when(repository.findActiveById(assetId)).thenReturn(Optional.of(asset));
        when(repository.findActiveByIdForShare(assetId)).thenReturn(Optional.of(asset));
        when(accessPolicy.canAccess(OWNER_ID, asset)).thenReturn(true);
        when(storage.presignGet("avatars-private", "avatars/random.jpg", Duration.ofMinutes(5)))
                .thenReturn(URI.create("https://storage.invalid/signed-owner"));

        mockMvc.perform(get("/api/v1/media/{id}/access-url", assetId)
                        .with(jwt().jwt(token -> token.subject(OWNER_ID.toString()))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.url").value("https://storage.invalid/signed-owner"))
                .andExpect(jsonPath("$.data.expiresInSeconds").value(300));
    }

    @Test
    void businessVisibleAssetCanBeAccessedButUnauthorizedAssetLooksMissing() throws Exception {
        UUID visibleId = UUID.randomUUID();
        MediaAssetEntity visible = activeAsset(visibleId, OWNER_ID);
        when(repository.findActiveById(visibleId)).thenReturn(Optional.of(visible));
        when(repository.findActiveByIdForShare(visibleId)).thenReturn(Optional.of(visible));
        when(accessPolicy.canAccess(VIEWER_ID, visible)).thenReturn(true);
        when(storage.presignGet("avatars-private", "avatars/random.jpg", Duration.ofMinutes(5)))
                .thenReturn(URI.create("https://storage.invalid/signed-visible"));

        mockMvc.perform(get("/api/v1/media/{id}/access-url", visibleId)
                        .with(jwt().jwt(token -> token.subject(VIEWER_ID.toString()))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.url").value("https://storage.invalid/signed-visible"));
        clearInvocations(storage);

        UUID hiddenId = UUID.randomUUID();
        MediaAssetEntity hidden = activeAsset(hiddenId, OWNER_ID);
        when(repository.findActiveById(hiddenId)).thenReturn(Optional.of(hidden));
        when(accessPolicy.canAccess(VIEWER_ID, hidden)).thenReturn(false);

        mockMvc.perform(get("/api/v1/media/{id}/access-url", hiddenId)
                        .with(jwt().jwt(token -> token.subject(VIEWER_ID.toString()))))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.data").doesNotExist());

        verify(storage, never()).presignGet(hidden.getBucketName(), hidden.getObjectKey(), Duration.ofMinutes(5));
    }

    private static MediaAssetEntity activeAsset(UUID id, UUID ownerId) {
        MediaAssetEntity asset = new MediaAssetEntity();
        asset.setId(id);
        asset.setOwnerId(ownerId);
        asset.setBucketName("avatars-private");
        asset.setObjectKey("avatars/random.jpg");
        asset.setPurpose(MediaPurpose.AVATAR.name());
        asset.setStatus("ACTIVE");
        return asset;
    }

    private static byte[] image(String format, int width, int height) throws Exception {
        BufferedImage image = new BufferedImage(width, height, BufferedImage.TYPE_INT_RGB);
        image.setRGB(0, 0, Color.RED.getRGB());
        ByteArrayOutputStream output = new ByteArrayOutputStream();
        ImageIO.write(image, format, output);
        return output.toByteArray();
    }

    @TestConfiguration
    static class MediaTestConfig {

        @Bean
        MediaProperties mediaProperties() {
            MediaProperties properties = new MediaProperties();
            properties.setAvatarBucket("avatars-private");
            properties.setSiteImageBucket("site-private");
            properties.setAvatarMaxBytes(100);
            properties.setSiteImageMaxBytes(10_000);
            properties.setMaxPixels(1000);
            properties.setAccessUrlTtl(Duration.ofMinutes(5));
            return properties;
        }
    }
}
