package com.youthmemory.modules.media;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.youthmemory.common.api.ApiResultCode;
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
import java.util.stream.Stream;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;

class MediaImageProcessorTest {

    @Test
    void webpImageIoSpiProvidesReaderAndWriter() {
        assertThat(ImageIO.getImageReadersByFormatName("webp")).hasNext();
        assertThat(ImageIO.getImageWritersByFormatName("webp")).hasNext();
    }

    private final MediaImageProcessor processor = new MediaImageProcessor(properties());

    @Test
    void rejectsPngBytesClaimedAsJpeg() throws Exception {
        byte[] png = image("png", 8, 6);

        assertThatThrownBy(() -> processor.process(png, "image/jpeg", MediaPurpose.AVATAR))
                .isInstanceOfSatisfying(BusinessException.class, exception -> {
                    assertThat(exception.getResultCode()).isEqualTo(ApiResultCode.BAD_REQUEST);
                    assertThat(exception).hasMessage("图片声明类型与真实格式不一致");
                });
    }

    @ParameterizedTest(name = "{0}")
    @MethodSource("invalidClaimedContentTypes")
    void rejectsEmptyUnsupportedOrNonCanonicalClaimedContentType(String scenario, String claimedContentType)
            throws Exception {
        byte[] jpeg = image("jpg", 8, 6);

        assertThatThrownBy(() -> processor.process(jpeg, claimedContentType, MediaPurpose.SITE_IMAGE))
                .isInstanceOfSatisfying(BusinessException.class, exception -> {
                    assertThat(exception.getResultCode()).isEqualTo(ApiResultCode.BAD_REQUEST);
                    assertThat(exception).hasMessage("图片声明类型与真实格式不一致");
                });
    }

    @Test
    void acceptsCanonicalClaimedContentTypeCaseInsensitively() throws Exception {
        byte[] png = image("png", 8, 6);

        var result = processor.process(png, " IMAGE/PNG ", MediaPurpose.AVATAR);

        assertThat(result.contentType()).isEqualTo("image/png");
        assertThat(result.width()).isEqualTo(8);
        assertThat(result.height()).isEqualTo(6);
    }

    @Test
    void rejectsInvalidMagicBytes() {
        assertThatThrownBy(() -> processor.process("not-an-image".getBytes(), "image/png", MediaPurpose.AVATAR))
                .isInstanceOf(BusinessException.class)
                .hasMessage("仅支持 JPG、PNG 或 WebP 图片");
    }

    @ParameterizedTest(name = "{0}")
    @MethodSource("invalidImageSignatures")
    void rejectsTruncatedOrCorruptedImageSignatures(String scenario, byte[] bytes) {
        assertThatThrownBy(() -> processor.process(bytes, "application/octet-stream", MediaPurpose.SITE_IMAGE))
                .isInstanceOfSatisfying(BusinessException.class, exception -> {
                    assertThat(exception.getResultCode()).isEqualTo(ApiResultCode.BAD_REQUEST);
                    assertThat(exception).hasMessage("仅支持 JPG、PNG 或 WebP 图片");
                });
    }

    @ParameterizedTest(name = "{0}")
    @MethodSource("emptyImages")
    void rejectsNullOrEmptyImages(String scenario, byte[] bytes) {
        assertThatThrownBy(() -> processor.process(bytes, "image/png", MediaPurpose.AVATAR))
                .isInstanceOfSatisfying(BusinessException.class, exception -> {
                    assertThat(exception.getResultCode()).isEqualTo(ApiResultCode.BAD_REQUEST);
                    assertThat(exception).hasMessage("图片文件不能为空");
                });
    }

    @Test
    void rejectsSiteImageLargerThanConfiguredLimit() {
        assertThatThrownBy(() -> processor.process(new byte[10_001], "image/png", MediaPurpose.SITE_IMAGE))
                .isInstanceOfSatisfying(BusinessException.class, exception -> {
                    assertThat(exception.getResultCode()).isEqualTo(ApiResultCode.BAD_REQUEST);
                    assertThat(exception).hasMessage("站点图片不能超过 10000 字节");
                });
    }

    @Test
    void rejectsRecognizedMagicWhenImageIoCannotDecodeContent() {
        byte[] headerOnlyWebp = ascii("RIFF0000WEBP");

        assertThatThrownBy(() -> processor.process(headerOnlyWebp, "image/webp", MediaPurpose.SITE_IMAGE))
                .isInstanceOfSatisfying(BusinessException.class, exception -> {
                    assertThat(exception.getResultCode()).isEqualTo(ApiResultCode.BAD_REQUEST);
                    assertThat(exception).hasMessage("图片内容无法解码");
                });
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

        var result = processor.process(webp, "image/webp", MediaPurpose.SITE_IMAGE);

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

    @Test
    void rejectsAnimatedWebpWithAnmfFrameChunk() {
        byte[] animated = appendRiffChunk(validWebp(), "ANMF", new byte[16]);

        assertThatThrownBy(() -> processor.process(animated, "image/webp", MediaPurpose.SITE_IMAGE))
                .isInstanceOfSatisfying(BusinessException.class, exception -> {
                    assertThat(exception.getResultCode()).isEqualTo(ApiResultCode.BAD_REQUEST);
                    assertThat(exception).hasMessage("不支持动画 WebP 图片");
                });
    }

    @Test
    void ignoresWebpChunkWhoseDeclaredLengthExceedsAvailableBytes() {
        byte[] webp = validWebp();
        byte[] malformedChunk = java.util.Arrays.copyOf(webp, webp.length + 8);
        System.arraycopy("TEST".getBytes(StandardCharsets.US_ASCII), 0, malformedChunk, webp.length, 4);
        ByteBuffer.wrap(malformedChunk, webp.length + 4, 4).order(ByteOrder.LITTLE_ENDIAN).putInt(1024);
        ByteBuffer.wrap(malformedChunk, 4, 4).order(ByteOrder.LITTLE_ENDIAN).putInt(malformedChunk.length - 8);

        var result = processor.process(malformedChunk, "image/webp", MediaPurpose.SITE_IMAGE);

        assertThat(result.contentType()).isEqualTo("image/webp");
        assertThat(result.bytes()).isNotEmpty();
        assertThat(new String(result.bytes(), StandardCharsets.ISO_8859_1)).doesNotContain("TEST");
        assertThat(result.bytes()).isNotEqualTo(malformedChunk);
    }

    private static Stream<Arguments> invalidImageSignatures() {
        return Stream.of(
                Arguments.of("JPEG 仅首字节", bytes(0xff)),
                Arguments.of("JPEG 仅前两字节", bytes(0xff, 0xd8)),
                Arguments.of("JPEG 第二字节错误", bytes(0xff, 0x00, 0xff)),
                Arguments.of("JPEG 第三字节错误", bytes(0xff, 0xd8, 0x00)),
                Arguments.of("PNG 长度 3", bytes(0x89, 0x50, 0x4e)),
                Arguments.of("PNG 长度 4", bytes(0x89, 0x50, 0x4e, 0x47)),
                Arguments.of("PNG 长度 5", bytes(0x89, 0x50, 0x4e, 0x47, 0x0d)),
                Arguments.of("PNG 长度 6", bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a)),
                Arguments.of("PNG 长度 7", bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a)),
                Arguments.of("PNG 首字节错误", bytes(0x00, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)),
                Arguments.of("PNG 第二字节错误", bytes(0x89, 0x00, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)),
                Arguments.of("PNG 第三字节错误", bytes(0x89, 0x50, 0x00, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)),
                Arguments.of("PNG 第四字节错误", bytes(0x89, 0x50, 0x4e, 0x00, 0x0d, 0x0a, 0x1a, 0x0a)),
                Arguments.of("PNG 第五字节错误", bytes(0x89, 0x50, 0x4e, 0x47, 0x00, 0x0a, 0x1a, 0x0a)),
                Arguments.of("PNG 中段签名字节错误", bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x00, 0x1a, 0x0a)),
                Arguments.of("PNG 第七字节错误", bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x00, 0x0a)),
                Arguments.of("PNG 尾字节错误", bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x00)),
                Arguments.of("WebP 长度 8", ascii("RIFF0000")),
                Arguments.of("WebP 长度 9", ascii("RIFF0000W")),
                Arguments.of("WebP 长度 10", ascii("RIFF0000WE")),
                Arguments.of("WebP 长度 11", ascii("RIFF0000WEB")),
                Arguments.of("WebP RIFF 首字节错误", ascii("XIFF0000WEBP")),
                Arguments.of("WebP RIFF 第二字节错误", ascii("RXFF0000WEBP")),
                Arguments.of("WebP RIFF 第三字节错误", ascii("RIXF0000WEBP")),
                Arguments.of("WebP RIFF 尾字节错误", ascii("RIFX0000WEBP")),
                Arguments.of("WebP WEBP 首字节错误", ascii("RIFF0000XEBP")),
                Arguments.of("WebP WEBP 第二字节错误", ascii("RIFF0000WXBP")),
                Arguments.of("WebP WEBP 中段字节错误", ascii("RIFF0000WEXP")),
                Arguments.of("WebP WEBP 尾字节错误", ascii("RIFF0000WEBX")));
    }

    private static Stream<Arguments> emptyImages() {
        return Stream.of(Arguments.of("null bytes", null), Arguments.of("empty bytes", new byte[0]));
    }

    private static Stream<Arguments> invalidClaimedContentTypes() {
        return Stream.of(
                Arguments.of("null MIME", null),
                Arguments.of("blank MIME", "  "),
                Arguments.of("unsupported MIME", "application/octet-stream"),
                Arguments.of("non-canonical JPEG MIME", "image/jpg"));
    }

    private static byte[] bytes(int... values) {
        byte[] result = new byte[values.length];
        for (int index = 0; index < values.length; index++) result[index] = (byte) values[index];
        return result;
    }

    private static byte[] ascii(String value) {
        return value.getBytes(StandardCharsets.US_ASCII);
    }

    private static byte[] validWebp() {
        byte[] webp = Base64.getDecoder().decode("UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAA==");
        return java.util.Arrays.copyOf(webp, 42);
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
