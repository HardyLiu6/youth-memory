package com.youthmemory.modules.media.dto;

import com.youthmemory.modules.media.service.MediaPurpose;
import java.util.UUID;

/**
 * 上传成功响应，不包含对象 Key 或访问链接。
 *
 * @param id 媒体资源主键
 * @param purpose 媒体用途
 * @param contentType 服务端按真实内容识别的 MIME 类型
 * @param sizeBytes 净化后对象大小
 * @param width 图片宽度
 * @param height 图片高度
 * @author LJD
 */
public record MediaUploadResponse(
        UUID id,
        MediaPurpose purpose,
        String contentType,
        long sizeBytes,
        int width,
        int height) {
}
