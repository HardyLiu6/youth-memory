package com.youthmemory.modules.media.entity;

import com.baomidou.mybatisplus.annotation.TableName;
import com.youthmemory.common.persistence.BaseEntity;
import java.util.UUID;

/**
 * 媒体资源持久化实体，内部对象定位字段不得映射至 API DTO。
 *
 * @author LJD
 */
@TableName("media_assets")
public class MediaAssetEntity extends BaseEntity {
    private UUID ownerId; private String bucketName; private String objectKey; private String contentType;
    private Long sizeBytes; private Integer width; private Integer height; private String sha256;
    private String purpose; private String status;
    public UUID getOwnerId() { return ownerId; } public void setOwnerId(UUID v) { ownerId = v; }
    public String getBucketName() { return bucketName; } public void setBucketName(String v) { bucketName = v; }
    public String getObjectKey() { return objectKey; } public void setObjectKey(String v) { objectKey = v; }
    public String getContentType() { return contentType; } public void setContentType(String v) { contentType = v; }
    public Long getSizeBytes() { return sizeBytes; } public void setSizeBytes(Long v) { sizeBytes = v; }
    public Integer getWidth() { return width; } public void setWidth(Integer v) { width = v; }
    public Integer getHeight() { return height; } public void setHeight(Integer v) { height = v; }
    public String getSha256() { return sha256; } public void setSha256(String v) { sha256 = v; }
    public String getPurpose() { return purpose; } public void setPurpose(String v) { purpose = v; }
    public String getStatus() { return status; } public void setStatus(String v) { status = v; }
}
