package com.youthmemory.modules.user.repository;

import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.youthmemory.modules.user.entity.UserEntity;
import java.sql.Statement;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.ConnectionCallback;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.support.TransactionSynchronizationManager;

/**
 * 用户仓储，封装 MyBatis-Plus 查询细节。
 *
 * @author LJD
 */
@Repository
public class UserRepository {

    private static final long INITIAL_ADMIN_LOCK_ID = 2026071001L;

    private final UserMapper userMapper;
    private final JdbcTemplate jdbcTemplate;

    /**
     * 创建用户仓储。
     *
     * @param userMapper 用户表 Mapper
     * @param jdbcTemplate JDBC 查询组件
     * @author LJD
     */
    public UserRepository(UserMapper userMapper, JdbcTemplate jdbcTemplate) {
        this.userMapper = userMapper;
        this.jdbcTemplate = jdbcTemplate;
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
     * 判断系统中是否已有未删除管理员账号。
     *
     * @return 已有管理员时返回 true
     * @author LJD
     */
    public boolean existsUndeletedAdmin() {
        Long count = userMapper.selectCount(
                Wrappers.lambdaQuery(UserEntity.class)
                        .eq(UserEntity::getRole, "ADMIN")
                        .isNull(UserEntity::getDeletedAt));
        return count != null && count > 0;
    }

    /**
     * 在数据库事务锁保护下仅于系统没有管理员时创建初始管理员。
     *
     * @param admin 待创建的初始管理员实体
     * @return 实际创建管理员时返回 true，已有管理员或目标邮箱已被占用时返回 false
     * @author LJD
     */
    public boolean createInitialAdminIfAbsent(UserEntity admin) {
        lockInitialAdminBootstrap();
        if (existsUndeletedAdmin()) {
            return false;
        }
        if (existsUndeletedByEmailNormalized(admin.getEmailNormalized())) {
            return false;
        }
        userMapper.insert(admin);
        return true;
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
     * 锁定未删除用户行并仅返回账号状态，供事务内敏感写操作二次确认。
     *
     * @param userId 用户主键
     * @return 用户不存在或已删除时为空，否则返回账号状态
     * @author LJD
     */
    public Optional<String> lockAccountStatusById(UUID userId) {
        List<String> statuses = jdbcTemplate.query(
                "SELECT account_status FROM users WHERE id = ? AND deleted_at IS NULL FOR UPDATE",
                (resultSet, rowNum) -> resultSet.getString(1),
                userId);
        return statuses.stream().findFirst();
    }

    /**
     * 更新用户本人可维护的资料与隐私白名单字段。
     *
     * @param userId 用户主键
     * @param command 仅包含本人可维护字段的仓储命令
     * @param actorId 操作用户主键
     * @param now 更新时间
     * @return 成功更新一行时返回 true
     * @author LJD
     */
    public boolean updateProfile(
            UUID userId,
            UserProfileUpdateCommand command,
            UUID actorId,
            OffsetDateTime now) {
        int updatedRows = userMapper.update(
                null,
                Wrappers.lambdaUpdate(UserEntity.class)
                        .eq(UserEntity::getId, userId)
                        .eq(UserEntity::getAccountStatus, "ACTIVE")
                        .isNull(UserEntity::getDeletedAt)
                        .set(UserEntity::getNickname, command.nickname())
                        .set(UserEntity::getRealName, command.realName())
                        .set(UserEntity::getClassName, command.className())
                        .set(UserEntity::getMajor, command.major())
                        .set(UserEntity::getGraduationYear, command.graduationYear())
                        .set(UserEntity::getCurrentCityCode, command.currentCityCode())
                        .set(UserEntity::getCurrentStatus, command.currentStatus())
                        .set(UserEntity::getBio, command.bio())
                        .set(UserEntity::getDirectoryVisible, command.directoryVisible())
                        .set(UserEntity::getShowRealName, command.showRealName())
                        .set(UserEntity::getShowAvatar, command.showAvatar())
                        .set(UserEntity::getUpdatedBy, actorId)
                        .set(UserEntity::getUpdatedAt, now));
        return updatedRows == 1;
    }

    /**
     * 分页查询后台用户治理列表。
     *
     * @param status 账号状态筛选，为空时返回全部未删除账号
     * @param page 当前页码
     * @param pageSize 每页数量
     * @return 用户实体分页
     * @author LJD
     */
    public Page<UserEntity> pageForAdmin(String status, int page, int pageSize) {
        return userMapper.selectPage(
                Page.of(page, pageSize),
                Wrappers.lambdaQuery(UserEntity.class)
                        .isNull(UserEntity::getDeletedAt)
                        .eq(status != null, UserEntity::getAccountStatus, status)
                        .orderByDesc(UserEntity::getCreatedAt)
                        .orderByDesc(UserEntity::getId));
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

    /**
     * 仅将待审核账号审核通过，并清理拒绝和禁用字段。
     *
     * @param userId 用户主键
     * @param adminId 管理员主键
     * @param now 当前时间
     * @return 成功更新一行时返回 true
     * @author LJD
     */
    public boolean approvePendingUser(UUID userId, UUID adminId, OffsetDateTime now) {
        int updatedRows = userMapper.update(
                null,
                Wrappers.lambdaUpdate(UserEntity.class)
                        .eq(UserEntity::getId, userId)
                        .eq(UserEntity::getAccountStatus, "PENDING")
                        .isNull(UserEntity::getDeletedAt)
                        .set(UserEntity::getAccountStatus, "ACTIVE")
                        .set(UserEntity::getApprovedAt, now)
                        .set(UserEntity::getApprovedBy, adminId)
                        .set(UserEntity::getRejectionReason, null)
                        .set(UserEntity::getDisabledAt, null)
                        .set(UserEntity::getDisabledBy, null)
                        .set(UserEntity::getUpdatedBy, adminId)
                        .set(UserEntity::getUpdatedAt, now));
        return updatedRows == 1;
    }

    /**
     * 仅将待审核账号拒绝，并清理通过和禁用字段。
     *
     * @param userId 用户主键
     * @param adminId 管理员主键
     * @param reason 拒绝原因
     * @param now 当前时间
     * @return 成功更新一行时返回 true
     * @author LJD
     */
    public boolean rejectPendingUser(UUID userId, UUID adminId, String reason, OffsetDateTime now) {
        int updatedRows = userMapper.update(
                null,
                Wrappers.lambdaUpdate(UserEntity.class)
                        .eq(UserEntity::getId, userId)
                        .eq(UserEntity::getAccountStatus, "PENDING")
                        .isNull(UserEntity::getDeletedAt)
                        .set(UserEntity::getAccountStatus, "REJECTED")
                        .set(UserEntity::getRejectionReason, reason)
                        .set(UserEntity::getApprovedAt, null)
                        .set(UserEntity::getApprovedBy, null)
                        .set(UserEntity::getDisabledAt, null)
                        .set(UserEntity::getDisabledBy, null)
                        .set(UserEntity::getUpdatedBy, adminId)
                        .set(UserEntity::getUpdatedAt, now));
        return updatedRows == 1;
    }

    /**
     * 将可治理的非删除账号禁用。
     *
     * @param userId 用户主键
     * @param adminId 管理员主键
     * @param now 当前时间
     * @return 成功更新一行时返回 true
     * @author LJD
     */
    public boolean disableUsableUser(UUID userId, UUID adminId, OffsetDateTime now) {
        int updatedRows = userMapper.update(
                null,
                Wrappers.lambdaUpdate(UserEntity.class)
                        .eq(UserEntity::getId, userId)
                        .in(UserEntity::getAccountStatus, List.of("ACTIVE", "PENDING", "REJECTED"))
                        .isNull(UserEntity::getDeletedAt)
                        .set(UserEntity::getAccountStatus, "DISABLED")
                        .setSql("disabled_previous_status = account_status")
                        .set(UserEntity::getDisabledAt, now)
                        .set(UserEntity::getDisabledBy, adminId)
                        .set(UserEntity::getUpdatedBy, adminId)
                        .set(UserEntity::getUpdatedAt, now));
        return updatedRows == 1;
    }

    /**
     * 仅将已禁用账号恢复为禁用前的账号状态，并清理禁用字段。
     *
     * @param userId 用户主键
     * @param adminId 管理员主键
     * @param now 当前时间
     * @return 成功更新一行时返回 true
     * @author LJD
     */
    public boolean enableDisabledUser(UUID userId, UUID adminId, OffsetDateTime now) {
        int updatedRows = userMapper.update(
                null,
                Wrappers.lambdaUpdate(UserEntity.class)
                        .eq(UserEntity::getId, userId)
                        .eq(UserEntity::getAccountStatus, "DISABLED")
                        .isNotNull(UserEntity::getDisabledPreviousStatus)
                        .isNull(UserEntity::getDeletedAt)
                        .setSql("account_status = disabled_previous_status")
                        .set(UserEntity::getDisabledAt, null)
                        .set(UserEntity::getDisabledBy, null)
                        .set(UserEntity::getDisabledPreviousStatus, null)
                        .set(UserEntity::getUpdatedBy, adminId)
                        .set(UserEntity::getUpdatedAt, now));
        return updatedRows == 1;
    }

    private void lockInitialAdminBootstrap() {
        if (!TransactionSynchronizationManager.isActualTransactionActive()) {
            throw new IllegalStateException("创建初始管理员必须在事务中执行");
        }
        jdbcTemplate.execute((ConnectionCallback<Void>) connection -> {
            if ("PostgreSQL".equalsIgnoreCase(connection.getMetaData().getDatabaseProductName())) {
                try (Statement statement = connection.createStatement()) {
                    statement.execute("SELECT pg_advisory_xact_lock(" + INITIAL_ADMIN_LOCK_ID + ")");
                }
            }
            return null;
        });
    }
}
