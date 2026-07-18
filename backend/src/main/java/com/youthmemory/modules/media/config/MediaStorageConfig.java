package com.youthmemory.modules.media.config;

import io.minio.MinioClient;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * 私有 MinIO 客户端配置。
 *
 * @author LJD
 */
@Configuration
@EnableConfigurationProperties(MediaProperties.class)
public class MediaStorageConfig {
    /**
     * 创建仅供后端存储适配器使用的 MinIO 客户端。
     *
     * @param properties 媒体存储配置
     * @return MinIO 客户端
     * @author LJD
     */
    @Bean("minioStorageClient")
    public MinioClient minioStorageClient(MediaProperties properties) {
        return client(properties.getEndpoint(), properties);
    }

    /**
     * 创建仅用于生成浏览器可达预签名 URL 的 MinIO 客户端。
     *
     * @param properties 媒体存储配置
     * @return 预签名客户端
     * @author LJD
     */
    @Bean("minioPresignClient")
    public MinioClient minioPresignClient(MediaProperties properties) {
        return client(properties.getPublicEndpoint(), properties);
    }

    private static MinioClient client(String endpoint, MediaProperties properties) {
        return MinioClient.builder().endpoint(endpoint).region(properties.getRegion())
                .credentials(properties.getAccessKey(), properties.getSecretKey()).build();
    }
}
