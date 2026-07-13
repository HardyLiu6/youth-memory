package com.youthmemory.modules.user.repository;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.youthmemory.modules.user.entity.UserContactEntity;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Param;

/**
 * 用户联系方式 MyBatis-Plus Mapper。
 *
 * @author LJD
 */
@Mapper
public interface UserContactMapper extends BaseMapper<UserContactEntity> {

    /**
     * 原子插入或更新同一用户、同一类型的活跃联系方式。
     *
     * @param contact 加密联系方式实体
     * @return 受影响行数
     * @author LJD
     */
    @Insert("""
            INSERT INTO user_contacts (
                id, user_id, contact_type, encrypted_value, encryption_key_id,
                visible_to_active_users, created_at, updated_at, created_by, updated_by
            ) VALUES (
                #{contact.id}, #{contact.userId}, #{contact.contactType}, #{contact.encryptedValue},
                #{contact.encryptionKeyId}, #{contact.visibleToActiveUsers},
                #{contact.createdAt}, #{contact.updatedAt}, #{contact.createdBy}, #{contact.updatedBy}
            )
            ON CONFLICT (user_id, contact_type) WHERE deleted_at IS NULL
            DO UPDATE SET
                encrypted_value = EXCLUDED.encrypted_value,
                encryption_key_id = EXCLUDED.encryption_key_id,
                visible_to_active_users = EXCLUDED.visible_to_active_users,
                updated_by = EXCLUDED.updated_by,
                updated_at = EXCLUDED.updated_at,
                version = user_contacts.version + 1
            """)
    int upsertActive(@Param("contact") UserContactEntity contact);
}
