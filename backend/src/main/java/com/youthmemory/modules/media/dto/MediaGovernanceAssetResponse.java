package com.youthmemory.modules.media.dto;

import java.time.OffsetDateTime;
import java.util.UUID;

/**
 * 后台媒体治理安全投影，不包含对象定位、摘要或访问链接。
 *
 * @param id 媒体主键
 * @param ownerId 所有者主键
 * @param purpose 媒体用途
 * @param status 生命周期状态
 * @param contentType 服务端识别的内容类型
 * @param sizeBytes 文件字节数
 * @param width 图片宽度
 * @param height 图片高度
 * @param createdAt 创建时间
 * @param updatedAt 更新时间
 * @author LJD
 */
public record MediaGovernanceAssetResponse(
        UUID id, UUID ownerId, String purpose, String status, String contentType,
        Long sizeBytes, Integer width, Integer height, OffsetDateTime createdAt, OffsetDateTime updatedAt) {
}
