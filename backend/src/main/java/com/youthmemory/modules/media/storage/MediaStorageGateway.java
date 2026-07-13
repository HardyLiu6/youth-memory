package com.youthmemory.modules.media.storage;

import java.net.URI;
import java.time.Duration;

/**
 * 私有对象存储边界。
 *
 * @author LJD
 */
public interface MediaStorageGateway {
    /**
     * 写入私有对象。
     *
     * @param bucket 私有 Bucket
     * @param objectKey 随机对象 Key
     * @param bytes 净化后的内容
     * @param contentType 服务端识别的 MIME 类型
     * @author LJD
     */
    void put(String bucket, String objectKey, byte[] bytes, String contentType);

    /**
     * 删除补偿流程中的私有对象。
     *
     * @param bucket 私有 Bucket
     * @param objectKey 随机对象 Key
     * @author LJD
     */
    void delete(String bucket, String objectKey);

    /**
     * 生成私有对象的短时读取链接。
     *
     * @param bucket 私有 Bucket
     * @param objectKey 随机对象 Key
     * @param ttl 链接有效期
     * @return 预签名链接
     * @author LJD
     */
    URI presignGet(String bucket, String objectKey, Duration ttl);
}
