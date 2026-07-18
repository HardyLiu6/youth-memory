package com.youthmemory.modules.media.storage;

import com.youthmemory.common.api.ApiResultCode;
import com.youthmemory.common.exception.BusinessException;
import io.minio.GetPresignedObjectUrlArgs;
import io.minio.Http.Method;
import io.minio.MinioClient;
import io.minio.PutObjectArgs;
import io.minio.RemoveObjectArgs;
import java.io.ByteArrayInputStream;
import java.net.URI;
import java.time.Duration;
import java.util.concurrent.TimeUnit;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.stereotype.Component;

/**
 * MinIO 私有对象存储适配器，异常不回显内部定位或凭据。
 *
 * @author LJD
 */
@Component
public class MinioMediaStorageGateway implements MediaStorageGateway {
    private final MinioClient storageClient;
    private final MinioClient presignClient;
    /**
     * 创建 MinIO 存储适配器。
     *
     * @param storageClient 容器网络内存取客户端
     * @param presignClient 生成浏览器可达 URL 的客户端
     * @author LJD
     */
    public MinioMediaStorageGateway(
            @Qualifier("minioStorageClient") MinioClient storageClient,
            @Qualifier("minioPresignClient") MinioClient presignClient) {
        this.storageClient = storageClient;
        this.presignClient = presignClient;
    }

    /** {@inheritDoc} */
    @Override
    public void put(String bucket, String objectKey, byte[] bytes, String contentType) {
        try {
            storageClient.putObject(PutObjectArgs.builder().bucket(bucket).object(objectKey)
                    .stream(new ByteArrayInputStream(bytes), (long) bytes.length, -1L)
                    .contentType(contentType)
                    .build());
        } catch (Exception exception) {
            throw unavailable();
        }
    }
    /** {@inheritDoc} */
    @Override
    public void delete(String bucket, String objectKey) {
        try {
            storageClient.removeObject(RemoveObjectArgs.builder().bucket(bucket).object(objectKey).build());
        } catch (Exception exception) {
            throw unavailable();
        }
    }
    /** {@inheritDoc} */
    @Override
    public URI presignGet(String bucket, String objectKey, Duration ttl) {
        try {
            return URI.create(presignClient.getPresignedObjectUrl(GetPresignedObjectUrlArgs.builder()
                    .method(Method.GET)
                    .bucket(bucket)
                    .object(objectKey)
                    .expiry(Math.toIntExact(ttl.toSeconds()), TimeUnit.SECONDS)
                    .build()));
        } catch (Exception exception) {
            throw unavailable();
        }
    }
    private static BusinessException unavailable() {
        return new BusinessException(ApiResultCode.INTERNAL_ERROR, "媒体服务暂不可用");
    }
}
