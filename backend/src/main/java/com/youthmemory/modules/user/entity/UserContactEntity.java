package com.youthmemory.modules.user.entity;

import com.baomidou.mybatisplus.annotation.TableName;
import com.youthmemory.common.persistence.BaseEntity;
import com.youthmemory.modules.user.service.ContactType;
import java.util.Arrays;
import java.util.UUID;

/**
 * 用户加密联系方式持久化实体。
 *
 * @author LJD
 */
@TableName("user_contacts")
public class UserContactEntity extends BaseEntity {

    private UUID userId;
    private ContactType contactType;
    private byte[] encryptedValue;
    private String encryptionKeyId;
    private Boolean visibleToActiveUsers;

    /** 创建供 MyBatis 映射使用的空实体。 @author LJD */
    public UserContactEntity() {
    }

    /** @return 所属用户主键 @author LJD */
    public UUID getUserId() {
        return userId;
    }

    /** @param userId 所属用户主键 @author LJD */
    public void setUserId(UUID userId) {
        this.userId = userId;
    }

    /** @return 联系方式类型 @author LJD */
    public ContactType getContactType() {
        return contactType;
    }

    /** @param contactType 联系方式类型 @author LJD */
    public void setContactType(ContactType contactType) {
        this.contactType = contactType;
    }

    /** @return 密文字节的防御性副本 @author LJD */
    public byte[] getEncryptedValue() {
        return encryptedValue == null ? null : Arrays.copyOf(encryptedValue, encryptedValue.length);
    }

    /** @param encryptedValue 密文字节 @author LJD */
    public void setEncryptedValue(byte[] encryptedValue) {
        this.encryptedValue = encryptedValue == null ? null : Arrays.copyOf(encryptedValue, encryptedValue.length);
    }

    /** @return 加密密钥标识 @author LJD */
    public String getEncryptionKeyId() {
        return encryptionKeyId;
    }

    /** @param encryptionKeyId 加密密钥标识 @author LJD */
    public void setEncryptionKeyId(String encryptionKeyId) {
        this.encryptionKeyId = encryptionKeyId;
    }

    /** @return 是否对活跃用户可见 @author LJD */
    public Boolean getVisibleToActiveUsers() {
        return visibleToActiveUsers;
    }

    /** @param visibleToActiveUsers 是否对活跃用户可见 @author LJD */
    public void setVisibleToActiveUsers(Boolean visibleToActiveUsers) {
        this.visibleToActiveUsers = visibleToActiveUsers;
    }

    /** @return 不包含密文的安全描述 @author LJD */
    @Override
    public String toString() {
        return "UserContactEntity[id=" + getId() + ", userId=" + userId + ", contactType=" + contactType
                + ", encryptedValue=<redacted>, visibleToActiveUsers=" + visibleToActiveUsers + "]";
    }
}
