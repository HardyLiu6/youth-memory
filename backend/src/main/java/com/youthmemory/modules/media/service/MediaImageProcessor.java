package com.youthmemory.modules.media.service;

import com.youthmemory.common.api.ApiResultCode;
import com.youthmemory.common.exception.BusinessException;
import com.youthmemory.modules.media.config.MediaProperties;
import java.awt.Graphics2D;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import javax.imageio.ImageIO;
import org.springframework.stereotype.Component;

/**
 * 基于真实文件内容校验并重新编码图片，以移除 EXIF 等附加元数据。
 *
 * @author LJD
 */
@Component
public class MediaImageProcessor {
    private final MediaProperties properties;

    /** @param properties 媒体限制配置 @author LJD */
    public MediaImageProcessor(MediaProperties properties) { this.properties = properties; }

    /**
     * 校验图片大小、魔数、解码结果和像素数，并输出无元数据的新图片。
     *
     * @param bytes 原始文件
     * @param claimedContentType 客户端声明类型，仅用于审计边界，不作为判定依据
     * @param purpose 媒体用途
     * @return 净化后的图片及服务端元数据
     * @author LJD
     */
    public ProcessedImage process(byte[] bytes, String claimedContentType, MediaPurpose purpose) {
        long limit = purpose == MediaPurpose.AVATAR ? properties.getAvatarMaxBytes() : properties.getSiteImageMaxBytes();
        if (bytes == null || bytes.length == 0) throw bad("图片文件不能为空");
        if (bytes.length > limit) {
            String label = purpose == MediaPurpose.AVATAR ? "头像图片" : "站点图片";
            throw bad(label + "不能超过 " + limit + " 字节");
        }
        ImageFormat format = ImageFormat.detect(bytes);
        if (format == null) throw bad("仅支持 JPG、PNG 或 WebP 图片");
        try {
            BufferedImage decoded = ImageIO.read(new ByteArrayInputStream(bytes));
            if (decoded == null) throw bad("图片内容无法解码");
            long pixels = Math.multiplyExact((long) decoded.getWidth(), decoded.getHeight());
            if (pixels > properties.getMaxPixels()) throw bad("图片像素尺寸超过限制");
            if (format == ImageFormat.WEBP) {
                byte[] sanitized = stripWebpMetadata(bytes);
                if (ImageIO.read(new ByteArrayInputStream(sanitized)) == null) throw bad("图片内容无法解码");
                return new ProcessedImage(sanitized, format.contentType, format.extension,
                        decoded.getWidth(), decoded.getHeight(), sha256(sanitized));
            }
            BufferedImage clean = normalized(decoded, format);
            ByteArrayOutputStream output = new ByteArrayOutputStream();
            if (!ImageIO.write(clean, format.writer, output)) throw bad("图片格式暂不支持安全处理");
            byte[] sanitized = output.toByteArray();
            return new ProcessedImage(sanitized, format.contentType, format.extension,
                    decoded.getWidth(), decoded.getHeight(), sha256(sanitized));
        } catch (BusinessException exception) {
            throw exception;
        } catch (Exception exception) {
            throw bad("图片内容无法安全处理");
        }
    }

    private static BufferedImage normalized(BufferedImage source, ImageFormat format) {
        int type = format == ImageFormat.PNG ? BufferedImage.TYPE_INT_ARGB : BufferedImage.TYPE_INT_RGB;
        BufferedImage target = new BufferedImage(source.getWidth(), source.getHeight(), type);
        Graphics2D graphics = target.createGraphics();
        graphics.drawImage(source, 0, 0, null);
        graphics.dispose();
        return target;
    }

    private static String sha256(byte[] bytes) {
        try { return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes)); }
        catch (NoSuchAlgorithmException impossible) { throw new IllegalStateException(impossible); }
    }

    private static byte[] stripWebpMetadata(byte[] source) {
        try {
            ByteArrayOutputStream output = new ByteArrayOutputStream(source.length);
            output.write(source, 0, 12);
            int offset = 12;
            while (offset + 8 <= source.length) {
                String type = new String(source, offset, 4, java.nio.charset.StandardCharsets.US_ASCII);
                int size = ByteBuffer.wrap(source, offset + 4, 4).order(ByteOrder.LITTLE_ENDIAN).getInt();
                int paddedSize = size + (size & 1);
                if (size < 0 || offset + 8L + paddedSize > source.length) throw bad("图片内容无法解码");
                if (!type.equals("EXIF") && !type.equals("XMP ") && !type.equals("ICCP")) {
                    byte[] chunk = java.util.Arrays.copyOfRange(source, offset, offset + 8 + paddedSize);
                    if (type.equals("VP8X") && size >= 1) chunk[8] = (byte) (chunk[8] & ~0x2c);
                    output.write(chunk);
                }
                offset += 8 + paddedSize;
            }
            if (offset != source.length) throw bad("图片内容无法解码");
            byte[] result = output.toByteArray();
            ByteBuffer.wrap(result, 4, 4).order(ByteOrder.LITTLE_ENDIAN).putInt(result.length - 8);
            return result;
        } catch (BusinessException exception) {
            throw exception;
        } catch (Exception exception) {
            throw bad("图片内容无法安全处理");
        }
    }

    private static BusinessException bad(String message) {
        return new BusinessException(ApiResultCode.BAD_REQUEST, message);
    }

    /**
     * 净化图片结果，不包含对象存储定位信息。
     *
     * @author LJD
     */
    public record ProcessedImage(byte[] bytes, String contentType, String extension,
            int width, int height, String sha256) { }

    private enum ImageFormat {
        JPEG("image/jpeg", "jpg", "jpg"), PNG("image/png", "png", "png"), WEBP("image/webp", "webp", "webp");
        private final String contentType; private final String extension; private final String writer;
        ImageFormat(String contentType, String extension, String writer) {
            this.contentType = contentType; this.extension = extension; this.writer = writer;
        }
        private static ImageFormat detect(byte[] b) {
            if (b.length >= 3 && (b[0] & 255) == 0xff && (b[1] & 255) == 0xd8 && (b[2] & 255) == 0xff) return JPEG;
            if (b.length >= 8 && (b[0] & 255) == 0x89 && b[1] == 0x50 && b[2] == 0x4e && b[3] == 0x47
                    && b[4] == 0x0d && b[5] == 0x0a && b[6] == 0x1a && b[7] == 0x0a) return PNG;
            if (b.length >= 12 && b[0] == 'R' && b[1] == 'I' && b[2] == 'F' && b[3] == 'F'
                    && b[8] == 'W' && b[9] == 'E' && b[10] == 'B' && b[11] == 'P') return WEBP;
            return null;
        }
    }
}
