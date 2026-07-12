package com.youthmemory.modules.media;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.youthmemory.common.exception.BusinessException;
import com.youthmemory.modules.media.config.MediaProperties;
import com.youthmemory.modules.media.service.MediaImageProcessor;
import com.youthmemory.modules.media.service.MediaPurpose;
import java.awt.Color;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.Test;

class MediaImageProcessorTest {

    @Test
    void webpImageIoSpiProvidesReaderAndWriter() {
        assertThat(ImageIO.getImageReadersByFormatName("webp")).hasNext();
        assertThat(ImageIO.getImageWritersByFormatName("webp")).hasNext();
    }

    private final MediaImageProcessor processor = new MediaImageProcessor(properties());

    @Test
    void detectsImageFromBytesInsteadOfClaimedContentType() throws Exception {
        byte[] png = image("png", 8, 6);

        var result = processor.process(png, "image/jpeg", MediaPurpose.AVATAR);

        assertThat(result.contentType()).isEqualTo("image/png");
        assertThat(result.width()).isEqualTo(8);
        assertThat(result.height()).isEqualTo(6);
        assertThat(result.bytes()).isNotEmpty();
    }

    @Test
    void rejectsInvalidMagicBytes() {
        assertThatThrownBy(() -> processor.process("not-an-image".getBytes(), "image/png", MediaPurpose.AVATAR))
                .isInstanceOf(BusinessException.class)
                .hasMessage("仅支持 JPG、PNG 或 WebP 图片");
    }

    @Test
    void rejectsAvatarLargerThanConfiguredLimit() {
        assertThatThrownBy(() -> processor.process(new byte[101], "image/png", MediaPurpose.AVATAR))
                .isInstanceOf(BusinessException.class)
                .hasMessage("头像图片不能超过 100 字节");
    }

    @Test
    void rejectsImagesExceedingPixelLimit() throws Exception {
        byte[] png = image("png", 11, 10);

        assertThatThrownBy(() -> processor.process(png, "image/png", MediaPurpose.SITE_IMAGE))
                .isInstanceOf(BusinessException.class)
                .hasMessage("图片像素尺寸超过限制");
    }

    @Test
    void acceptsDecodableWebpFromItsRealMagicBytes() {
        byte[] webp = Base64.getDecoder().decode("UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAA==");
        webp = java.util.Arrays.copyOf(webp, 42);

        var result = processor.process(webp, "application/octet-stream", MediaPurpose.SITE_IMAGE);

        assertThat(result.contentType()).isEqualTo("image/webp");
        assertThat(result.width()).isEqualTo(1);
        assertThat(result.height()).isEqualTo(1);
    }

    @Test
    void reencodesWebpInsteadOfCopyingUnknownRiffChunks() {
        byte[] webp = Base64.getDecoder().decode("UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAA==");
        webp = java.util.Arrays.copyOf(webp, 42);
        byte[] withPrivateChunk = appendRiffChunk(webp, "TEST", "private-metadata".getBytes(StandardCharsets.US_ASCII));

        var result = processor.process(withPrivateChunk, "image/webp", MediaPurpose.SITE_IMAGE);

        assertThat(new String(result.bytes(), StandardCharsets.ISO_8859_1)).doesNotContain("TEST");
        assertThat(result.bytes()).isNotEqualTo(webp);
        assertThat(ImageIO.getImageWritersByFormatName("webp")).hasNext();
    }

    @Test
    void rejectsAnimatedWebpBeforeReencoding() {
        byte[] webp = Base64.getDecoder().decode("UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAA==");
        webp = java.util.Arrays.copyOf(webp, 42);
        byte[] animated = appendRiffChunk(webp, "ANIM", new byte[6]);

        assertThatThrownBy(() -> processor.process(animated, "image/webp", MediaPurpose.SITE_IMAGE))
                .isInstanceOf(BusinessException.class)
                .hasMessage("不支持动画 WebP 图片");
    }

    private static byte[] appendRiffChunk(byte[] source, String type, byte[] payload) {
        int paddedLength = payload.length + (payload.length & 1);
        byte[] result = java.util.Arrays.copyOf(source, source.length + 8 + paddedLength);
        int offset = source.length;
        System.arraycopy(type.getBytes(StandardCharsets.US_ASCII), 0, result, offset, 4);
        ByteBuffer.wrap(result, offset + 4, 4).order(ByteOrder.LITTLE_ENDIAN).putInt(payload.length);
        System.arraycopy(payload, 0, result, offset + 8, payload.length);
        ByteBuffer.wrap(result, 4, 4).order(ByteOrder.LITTLE_ENDIAN).putInt(result.length - 8);
        return result;
    }

    private static MediaProperties properties() {
        MediaProperties properties = new MediaProperties();
        properties.setAvatarMaxBytes(100);
        properties.setSiteImageMaxBytes(10_000);
        properties.setMaxPixels(100);
        return properties;
    }

    private static byte[] image(String format, int width, int height) throws Exception {
        BufferedImage image = new BufferedImage(width, height, BufferedImage.TYPE_INT_RGB);
        image.setRGB(0, 0, Color.RED.getRGB());
        ByteArrayOutputStream output = new ByteArrayOutputStream();
        ImageIO.write(image, format, output);
        return output.toByteArray();
    }
}
