package com.youthmemory.modules.media.config;

import java.time.Duration;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.validation.annotation.Validated;

/**
 * 媒体上传限制、私有 Bucket 与短时访问配置。
 *
 * @author LJD
 */
@ConfigurationProperties("app.media")
@Validated
public class MediaProperties {
    private String endpoint;
    private String publicEndpoint;
    @NotBlank
    private String region = "us-east-1";
    private String accessKey;
    private String secretKey;
    private String avatarBucket = "youth-memory-avatar";
    private String siteImageBucket = "youth-memory-site";
    @NotBlank
    private String cardBackgroundBucket = "youth-memory-card-background";
    private long avatarMaxBytes = 2L * 1024 * 1024;
    private long siteImageMaxBytes = 10L * 1024 * 1024;
    @Min(1)
    private long cardBackgroundMaxBytes = 10L * 1024 * 1024;
    private long maxPixels = 20_000_000;
    @Min(1)
    private long cardBackgroundMaxPixels = 20_000_000;
    private Duration accessUrlTtl = Duration.ofMinutes(5);
    private Duration temporaryRetention = Duration.ofHours(24);
    @Min(1)
    @Max(1000)
    private int cleanupBatchSize = 100;
    private Duration cleanupInterval = Duration.ofMinutes(15);
    private Duration cleanupInitialDelay = Duration.ofMinutes(15);

    /**
     * 获取 MinIO 端点。
     *
     * @return MinIO 端点
     * @author LJD
     */
    public String getEndpoint() { return endpoint; }
    /**
     * 设置 MinIO 端点。
     *
     * @param endpoint MinIO 端点
     * @author LJD
     */
    public void setEndpoint(String endpoint) { this.endpoint = endpoint; }
    /**
     * 获取写入预签名 URL 的外部可达 MinIO 端点。
     *
     * <p>未单独配置时回退内部存取端点，保持本地开发与既有部署兼容。</p>
     *
     * @return 预签名 URL 端点
     * @author LJD
     */
    public String getPublicEndpoint() {
        return publicEndpoint == null || publicEndpoint.isBlank() ? endpoint : publicEndpoint;
    }
    /**
     * 设置写入预签名 URL 的外部可达 MinIO 端点。
     *
     * @param publicEndpoint 外部可达端点
     * @author LJD
     */
    public void setPublicEndpoint(String publicEndpoint) { this.publicEndpoint = publicEndpoint; }
    /**
     * 获取用于签名及存取请求的受控 MinIO region。
     *
     * @return MinIO region
     * @author LJD
     */
    public String getRegion() { return region; }
    /**
     * 设置用于签名及存取请求的受控 MinIO region。
     *
     * @param region MinIO region
     * @author LJD
     */
    public void setRegion(String region) { this.region = region; }
    /**
     * 获取 MinIO 访问密钥标识。
     *
     * @return MinIO 访问密钥标识
     * @author LJD
     */
    public String getAccessKey() { return accessKey; }
    /**
     * 设置 MinIO 访问密钥标识。
     *
     * @param accessKey MinIO 访问密钥标识
     * @author LJD
     */
    public void setAccessKey(String accessKey) { this.accessKey = accessKey; }
    /**
     * 获取 MinIO 私密密钥。
     *
     * @return MinIO 私密密钥
     * @author LJD
     */
    public String getSecretKey() { return secretKey; }
    /**
     * 设置 MinIO 私密密钥。
     *
     * @param secretKey MinIO 私密密钥
     * @author LJD
     */
    public void setSecretKey(String secretKey) { this.secretKey = secretKey; }
    /**
     * 获取头像私有 Bucket。
     *
     * @return 头像私有 Bucket
     * @author LJD
     */
    public String getAvatarBucket() { return avatarBucket; }
    /**
     * 设置头像私有 Bucket。
     *
     * @param avatarBucket 头像私有 Bucket
     * @author LJD
     */
    public void setAvatarBucket(String avatarBucket) { this.avatarBucket = avatarBucket; }
    /**
     * 获取站点图片私有 Bucket。
     *
     * @return 站点图片私有 Bucket
     * @author LJD
     */
    public String getSiteImageBucket() { return siteImageBucket; }
    /**
     * 设置站点图片私有 Bucket。
     *
     * @param siteImageBucket 站点图片私有 Bucket
     * @author LJD
     */
    public void setSiteImageBucket(String siteImageBucket) { this.siteImageBucket = siteImageBucket; }
    /**
     * 获取名片背景私有 Bucket。
     *
     * @return 名片背景私有 Bucket
     * @author LJD
     */
    public String getCardBackgroundBucket() { return cardBackgroundBucket; }
    /**
     * 设置名片背景私有 Bucket。
     *
     * @param cardBackgroundBucket 名片背景私有 Bucket
     * @author LJD
     */
    public void setCardBackgroundBucket(String cardBackgroundBucket) {
        this.cardBackgroundBucket = cardBackgroundBucket;
    }
    /**
     * 获取头像最大字节数。
     *
     * @return 头像最大字节数
     * @author LJD
     */
    public long getAvatarMaxBytes() { return avatarMaxBytes; }
    /**
     * 设置头像最大字节数。
     *
     * @param avatarMaxBytes 头像最大字节数
     * @author LJD
     */
    public void setAvatarMaxBytes(long avatarMaxBytes) { this.avatarMaxBytes = avatarMaxBytes; }
    /**
     * 获取站点图片最大字节数。
     *
     * @return 站点图片最大字节数
     * @author LJD
     */
    public long getSiteImageMaxBytes() { return siteImageMaxBytes; }
    /**
     * 设置站点图片最大字节数。
     *
     * @param siteImageMaxBytes 站点图片最大字节数
     * @author LJD
     */
    public void setSiteImageMaxBytes(long siteImageMaxBytes) { this.siteImageMaxBytes = siteImageMaxBytes; }
    /**
     * 获取名片背景最大字节数。
     *
     * @return 名片背景最大字节数
     * @author LJD
     */
    public long getCardBackgroundMaxBytes() { return cardBackgroundMaxBytes; }
    /**
     * 设置名片背景最大字节数。
     *
     * @param cardBackgroundMaxBytes 名片背景最大字节数
     * @author LJD
     */
    public void setCardBackgroundMaxBytes(long cardBackgroundMaxBytes) {
        this.cardBackgroundMaxBytes = cardBackgroundMaxBytes;
    }
    /**
     * 获取图片最大像素数。
     *
     * @return 图片最大像素数
     * @author LJD
     */
    public long getMaxPixels() { return maxPixels; }
    /**
     * 设置图片最大像素数。
     *
     * @param maxPixels 图片最大像素数
     * @author LJD
     */
    public void setMaxPixels(long maxPixels) { this.maxPixels = maxPixels; }
    /**
     * 获取名片背景最大像素数。
     *
     * @return 名片背景最大像素数
     * @author LJD
     */
    public long getCardBackgroundMaxPixels() { return cardBackgroundMaxPixels; }
    /**
     * 设置名片背景最大像素数。
     *
     * @param cardBackgroundMaxPixels 名片背景最大像素数
     * @author LJD
     */
    public void setCardBackgroundMaxPixels(long cardBackgroundMaxPixels) {
        this.cardBackgroundMaxPixels = cardBackgroundMaxPixels;
    }
    /**
     * 获取预签名访问链接有效期。
     *
     * @return 预签名访问链接有效期
     * @author LJD
     */
    public Duration getAccessUrlTtl() { return accessUrlTtl; }
    /**
     * 设置预签名访问链接有效期。
     *
     * @param accessUrlTtl 预签名访问链接有效期
     * @author LJD
     */
    public void setAccessUrlTtl(Duration accessUrlTtl) { this.accessUrlTtl = accessUrlTtl; }
    /**
     * 获取临时媒体保留时长。
     *
     * @return 临时媒体保留时长
     * @author LJD
     */
    public Duration getTemporaryRetention() { return temporaryRetention; }
    /**
     * 设置临时媒体保留时长。
     *
     * @param value 大于零的保留时长
     * @author LJD
     */
    public void setTemporaryRetention(Duration value) {
        temporaryRetention = requirePositive(value, "temporary-retention");
    }
    /**
     * 获取单次清理批量上限。
     *
     * @return 单次清理批量上限
     * @author LJD
     */
    public int getCleanupBatchSize() { return cleanupBatchSize; }
    /**
     * 设置单次清理批量上限。
     *
     * @param value 单次清理批量上限
     * @author LJD
     */
    public void setCleanupBatchSize(int value) { cleanupBatchSize = value; }
    /**
     * 获取清理任务执行间隔。
     *
     * @return 清理任务执行间隔
     * @author LJD
     */
    public Duration getCleanupInterval() { return cleanupInterval; }
    /**
     * 设置清理任务执行间隔。
     *
     * @param value 大于零的执行间隔
     * @author LJD
     */
    public void setCleanupInterval(Duration value) {
        cleanupInterval = requirePositive(value, "cleanup-interval");
    }
    /**
     * 获取清理任务首次延迟。
     *
     * @return 清理任务首次延迟
     * @author LJD
     */
    public Duration getCleanupInitialDelay() { return cleanupInitialDelay; }
    /**
     * 设置清理任务首次延迟。
     *
     * @param value 非负首次延迟
     * @author LJD
     */
    public void setCleanupInitialDelay(Duration value) {
        if (value == null || value.isNegative()) {
            throw new IllegalArgumentException("cleanup-initial-delay must not be negative");
        }
        cleanupInitialDelay = value;
    }

    private static Duration requirePositive(Duration value, String propertyName) {
        if (value == null || value.isZero() || value.isNegative()) {
            throw new IllegalArgumentException(propertyName + " must be positive");
        }
        return value;
    }
}
