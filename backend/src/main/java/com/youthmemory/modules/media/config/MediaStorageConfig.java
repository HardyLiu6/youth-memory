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
    @Bean
    public MinioClient minioClient(MediaProperties properties) {
        return MinioClient.builder().endpoint(properties.getEndpoint())
                .credentials(properties.getAccessKey(), properties.getSecretKey()).build();
    }
}
