package com.youthmemory.modules.user.repository;

import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import com.youthmemory.modules.user.entity.UserEntity;
import java.time.OffsetDateTime;
import java.util.Optional;
import java.util.UUID;
import org.springframework.stereotype.Repository;

/**
 * 用户仓储，封装 MyBatis-Plus 查询细节。
 *
 * @author LJD
 */
@Repository
public class UserRepository {

    private final UserMapper userMapper;

    /**
     * 创建用户仓储。
     *
     * @param userMapper 用户表 Mapper
     * @author LJD
     */
    public UserRepository(UserMapper userMapper) {
        this.userMapper = userMapper;
    }

    /**
     * 插入用户实体。
     *
     * @param user 用户实体
     * @author LJD
     */
    public void insert(UserEntity user) {
        userMapper.insert(user);
    }

    /**
     * 按规范化邮箱查询未删除用户。
     *
     * @param emailNormalized 规范化后的登录邮箱
     * @return 用户实体
     * @author LJD
     */
    public Optional<UserEntity> findByEmailNormalized(String emailNormalized) {
        UserEntity user = userMapper.selectOne(
                Wrappers.lambdaQuery(UserEntity.class)
                        .eq(UserEntity::getEmailNormalized, emailNormalized)
                        .isNull(UserEntity::getDeletedAt)
                        .last("LIMIT 1"));
        return Optional.ofNullable(user);
    }

    /**
     * 判断规范化邮箱是否已被未软删除用户占用。
     *
     * @param emailNormalized 规范化后的登录邮箱
     * @return 已占用时返回 true
     * @author LJD
     */
    public boolean existsUndeletedByEmailNormalized(String emailNormalized) {
        Long count = userMapper.selectCount(
                Wrappers.lambdaQuery(UserEntity.class)
                        .eq(UserEntity::getEmailNormalized, emailNormalized)
                        .isNull(UserEntity::getDeletedAt));
        return count != null && count > 0;
    }

    /**
     * 按用户主键查询未删除用户。
     *
     * @param userId 用户主键
     * @return 用户实体
     * @author LJD
     */
    public Optional<UserEntity> findById(UUID userId) {
        UserEntity user = userMapper.selectOne(
                Wrappers.lambdaQuery(UserEntity.class)
                        .eq(UserEntity::getId, userId)
                        .isNull(UserEntity::getDeletedAt)
                        .last("LIMIT 1"));
        return Optional.ofNullable(user);
    }

    /**
     * 仅当账号仍为被拒状态时，原子更新重新提交审核资料并切回待审核状态。
     *
     * @param userId 用户主键
     * @param realName 真实姓名
     * @param nickname 昵称
     * @param graduationYear 毕业年份
     * @param className 班级名称
     * @param major 专业名称
     * @param now 当前时间
     * @return 成功更新一行时返回 true
     * @author LJD
     */
    public boolean updateRejectedAuditProfileForReapply(
            UUID userId,
            String realName,
            String nickname,
            Short graduationYear,
            String className,
            String major,
            OffsetDateTime now) {
        int updatedRows = userMapper.update(
                null,
                Wrappers.lambdaUpdate(UserEntity.class)
                        .eq(UserEntity::getId, userId)
                        .eq(UserEntity::getAccountStatus, "REJECTED")
                        .isNull(UserEntity::getDeletedAt)
                        .set(UserEntity::getRealName, realName)
                        .set(UserEntity::getNickname, nickname)
                        .set(UserEntity::getGraduationYear, graduationYear)
                        .set(UserEntity::getClassName, className)
                        .set(UserEntity::getMajor, major)
                        .set(UserEntity::getAccountStatus, "PENDING")
                        .setSql("reapply_count = COALESCE(reapply_count, 0) + 1")
                        .set(UserEntity::getRejectionReason, null)
                        .set(UserEntity::getApprovedAt, null)
                        .set(UserEntity::getApprovedBy, null)
                        .set(UserEntity::getDisabledAt, null)
                        .set(UserEntity::getDisabledBy, null)
                        .set(UserEntity::getUpdatedAt, now));
        return updatedRows == 1;
    }
}
