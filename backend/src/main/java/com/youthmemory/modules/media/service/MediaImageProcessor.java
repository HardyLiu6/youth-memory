package com.youthmemory.modules.media.service;

import com.youthmemory.common.api.ApiResultCode;
import com.youthmemory.common.exception.BusinessException;
import com.youthmemory.modules.media.config.MediaProperties;
import java.awt.Graphics2D;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.Iterator;
import java.util.Locale;
import javax.imageio.ImageIO;
import javax.imageio.ImageReader;
import javax.imageio.stream.ImageInputStream;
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
     * @param claimedContentType 客户端声明类型，必须与服务端识别出的真实格式一致
     * @param purpose 媒体用途
     * @return 净化后的图片及服务端元数据
     * @author LJD
     */
    public ProcessedImage process(byte[] bytes, String claimedContentType, MediaPurpose purpose) {
        long limit = switch (purpose) {
            case AVATAR -> properties.getAvatarMaxBytes();
            case SITE_IMAGE -> properties.getSiteImageMaxBytes();
            case PROFILE_CARD_BACKGROUND -> properties.getCardBackgroundMaxBytes();
        };
        if (bytes == null || bytes.length == 0) throw bad("图片文件不能为空");
        if (bytes.length > limit) {
            String label = switch (purpose) {
                case AVATAR -> "头像图片";
                case SITE_IMAGE -> "站点图片";
                case PROFILE_CARD_BACKGROUND -> "名片背景图片";
            };
            throw bad(label + "不能超过 " + limit + " 字节");
        }
        ImageFormat format = ImageFormat.detect(bytes);
        if (format == null) throw bad("仅支持 JPG、PNG 或 WebP 图片");
        if (!format.matchesClaimedContentType(claimedContentType)) {
            throw bad("图片声明类型与真实格式不一致");
        }
        try {
            long pixelLimit = purpose == MediaPurpose.PROFILE_CARD_BACKGROUND
                    ? properties.getCardBackgroundMaxPixels()
                    : properties.getMaxPixels();
            BufferedImage decoded = decodeWithinPixelLimit(bytes, format, pixelLimit);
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

    private static BufferedImage decodeWithinPixelLimit(byte[] bytes, ImageFormat format, long pixelLimit)
            throws java.io.IOException {
        try (ImageInputStream input = ImageIO.createImageInputStream(new ByteArrayInputStream(bytes))) {
            if (input == null) throw bad("图片内容无法解码");
            Iterator<ImageReader> readers = ImageIO.getImageReaders(input);
            if (!readers.hasNext()) throw bad("图片内容无法解码");
            ImageReader reader = readers.next();
            try {
                reader.setInput(input, false, true);
                int width = reader.getWidth(0);
                int height = reader.getHeight(0);
                if (width <= 0 || height <= 0 || Math.multiplyExact((long) width, height) > pixelLimit) {
                    throw bad("图片像素尺寸超过限制");
                }
                if (format == ImageFormat.WEBP && containsWebpAnimation(bytes)) {
                    throw bad("不支持动画 WebP 图片");
                }
                BufferedImage decoded = reader.read(0);
                if (decoded == null) throw bad("图片内容无法解码");
                return decoded;
            } catch (BusinessException exception) {
                throw exception;
            } catch (java.io.IOException exception) {
                throw bad("图片内容无法解码");
            } finally {
                reader.dispose();
            }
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

    private static boolean containsWebpAnimation(byte[] source) {
        int offset = 12;
        while (offset + 8 <= source.length) {
            String type = new String(source, offset, 4, java.nio.charset.StandardCharsets.US_ASCII);
            if (type.equals("ANIM") || type.equals("ANMF")) return true;
            long size = Integer.toUnsignedLong((source[offset + 4] & 0xff)
                    | ((source[offset + 5] & 0xff) << 8)
                    | ((source[offset + 6] & 0xff) << 16)
                    | ((source[offset + 7] & 0xff) << 24));
            long next = offset + 8L + size + (size & 1L);
            if (next > source.length) return false;
            offset = (int) next;
        }
        return false;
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
        private boolean matchesClaimedContentType(String claimedContentType) {
            return claimedContentType != null
                    && contentType.equals(claimedContentType.trim().toLowerCase(Locale.ROOT));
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
