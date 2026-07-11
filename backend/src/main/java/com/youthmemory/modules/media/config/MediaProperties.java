package com.youthmemory.modules.media.config;

import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * 媒体上传限制、私有 Bucket 与短时访问配置。
 *
 * @author LJD
 */
@ConfigurationProperties("app.media")
public class MediaProperties {
    private String endpoint;
    private String accessKey;
    private String secretKey;
    private String avatarBucket = "youth-memory-avatar";
    private String siteImageBucket = "youth-memory-site";
    private long avatarMaxBytes = 2L * 1024 * 1024;
    private long siteImageMaxBytes = 10L * 1024 * 1024;
    private long maxPixels = 20_000_000;
    private Duration accessUrlTtl = Duration.ofMinutes(5);

    public String getEndpoint() { return endpoint; }
    public void setEndpoint(String endpoint) { this.endpoint = endpoint; }
    public String getAccessKey() { return accessKey; }
    public void setAccessKey(String accessKey) { this.accessKey = accessKey; }
    public String getSecretKey() { return secretKey; }
    public void setSecretKey(String secretKey) { this.secretKey = secretKey; }
    public String getAvatarBucket() { return avatarBucket; }
    public void setAvatarBucket(String avatarBucket) { this.avatarBucket = avatarBucket; }
    public String getSiteImageBucket() { return siteImageBucket; }
    public void setSiteImageBucket(String siteImageBucket) { this.siteImageBucket = siteImageBucket; }
    public long getAvatarMaxBytes() { return avatarMaxBytes; }
    public void setAvatarMaxBytes(long avatarMaxBytes) { this.avatarMaxBytes = avatarMaxBytes; }
    public long getSiteImageMaxBytes() { return siteImageMaxBytes; }
    public void setSiteImageMaxBytes(long siteImageMaxBytes) { this.siteImageMaxBytes = siteImageMaxBytes; }
    public long getMaxPixels() { return maxPixels; }
    public void setMaxPixels(long maxPixels) { this.maxPixels = maxPixels; }
    public Duration getAccessUrlTtl() { return accessUrlTtl; }
    public void setAccessUrlTtl(Duration accessUrlTtl) { this.accessUrlTtl = accessUrlTtl; }
}
