package com.youthmemory.modules.user.repository;

import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.youthmemory.modules.user.entity.UserEntity;
import java.sql.Statement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.ArrayList;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.LinkedHashMap;
import java.util.Map;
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
// MyBatis-Plus requires serializable getter references; JDT cannot infer their receiver nullness.
@SuppressWarnings("null")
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
     * 判断指定媒体是否为 ACTIVE 用户主动公开的当前头像。
     *
     * @param ownerId 用户主键
     * @param assetId 媒体资源主键
     * @return 当前头像对已验证成员可见时返回 true
     * @author LJD
     */
    public boolean isVisibleAvatar(UUID ownerId, UUID assetId) {
        Long count = userMapper.selectCount(
                Wrappers.lambdaQuery(UserEntity.class)
                        .eq(UserEntity::getId, ownerId)
                        .eq(UserEntity::getAvatarAssetId, assetId)
                        .eq(UserEntity::getAccountStatus, "ACTIVE")
                        .eq(UserEntity::getShowAvatar, true)
                        .isNull(UserEntity::getDeletedAt));
        return count != null && count > 0;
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
     * 以独占行锁读取未删除用户的账号状态，防止本人资料读取事务中途并发失效账号。
     *
     * @param userId 用户主键
     * @return 用户不存在或已删除时为空，否则返回账号状态
     * @author LJD
     */
    public Optional<String> lockAccountStatusForProfileRead(UUID userId) {
        List<String> statuses = jdbcTemplate.query(
                "SELECT account_status FROM users WHERE id = ? AND deleted_at IS NULL FOR UPDATE",
                (resultSet, rowNum) -> resultSet.getString(1),
                userId);
        return statuses.stream().findFirst();
    }

    /**
     * 以不阻塞媒体所有者外键写入的模式锁定 ACTIVE 用户并读取当前头像。
     *
     * @param userId 用户主键
     * @return 用户不是 ACTIVE 或不存在时为空，否则返回可含空头像的绑定快照
     * @author LJD
     */
    public Optional<UserAvatarBinding> lockActiveAvatarBinding(UUID userId) {
        List<UserAvatarBinding> bindings = jdbcTemplate.query(
                """
                SELECT avatar_asset_id FROM users
                WHERE id = ? AND account_status = 'ACTIVE' AND deleted_at IS NULL
                FOR NO KEY UPDATE
                """,
                (resultSet, rowNum) -> new UserAvatarBinding(resultSet.getObject(1, UUID.class)), userId);
        return bindings.stream().findFirst();
    }

    /**
     * 以旧头像为并发条件替换 ACTIVE 用户头像，不修改头像展示开关。
     *
     * @param userId 用户主键
     * @param expectedAssetId 预期旧头像，可为空
     * @param newAssetId 新头像资源主键
     * @param actorId 操作用户主键
     * @param now 更新时间
     * @return 条件绑定成功时返回 true
     * @author LJD
     */
    public boolean replaceAvatar(UUID userId, UUID expectedAssetId, UUID newAssetId, UUID actorId, OffsetDateTime now) {
        var update = Wrappers.lambdaUpdate(UserEntity.class)
                .eq(UserEntity::getId, userId)
                .eq(UserEntity::getAccountStatus, "ACTIVE")
                .isNull(UserEntity::getDeletedAt)
                .set(UserEntity::getAvatarAssetId, newAssetId)
                .set(UserEntity::getUpdatedBy, actorId)
                .set(UserEntity::getUpdatedAt, now);
        if (expectedAssetId == null) {
            update.isNull(UserEntity::getAvatarAssetId);
        } else {
            update.eq(UserEntity::getAvatarAssetId, expectedAssetId);
        }
        return userMapper.update(null, update) == 1;
    }

    /**
     * 将仍可使用且尚未申请删除的账号原子切换为 DELETED 并关闭全部展示开关。
     * DISABLED 账号必须保持禁用状态，使其既有令牌在下一次请求失效。
     *
     * @param userId 用户主键
     * @param actorId 操作用户主键
     * @param now 删除申请时间
     * @return 首次完成状态转换时返回 true
     * @author LJD
     */
    public boolean requestDeletion(UUID userId, UUID actorId, OffsetDateTime now) {
        return userMapper.update(null, Wrappers.lambdaUpdate(UserEntity.class)
                .eq(UserEntity::getId, userId)
                .in(UserEntity::getAccountStatus, "ACTIVE", "PENDING", "REJECTED")
                .isNull(UserEntity::getDeletedAt)
                .set(UserEntity::getAccountStatus, "DELETED")
                .set(UserEntity::getDeletionRequestedAt, now)
                .set(UserEntity::getDirectoryVisible, false)
                .set(UserEntity::getShowRealName, false)
                .set(UserEntity::getShowAvatar, false)
                .set(UserEntity::getDisabledPreviousStatus, null)
                .set(UserEntity::getDisabledAt, null)
                .set(UserEntity::getDisabledBy, null)
                .set(UserEntity::getUpdatedBy, actorId)
                .set(UserEntity::getUpdatedAt, now)) == 1;
    }

    /**
     * 查询未软删除账号状态，用于稳定识别重复删除申请。
     *
     * @param userId 用户主键
     * @return 当前账号状态
     * @author LJD
     */
    public Optional<String> findAccountStatusById(UUID userId) {
        return findById(userId).map(UserEntity::getAccountStatus);
    }

    /**
     * 按 UUID 稳定顺序锁定两个用户行，供跨用户事务避免反向获取锁造成死锁。
     * 调用返回时，事务已同时持有 viewer 与 target 的 PostgreSQL 行锁。
     *
     * @param firstUserId 参与事务的第一个用户主键
     * @param secondUserId 参与事务的第二个用户主键
     * @return 未删除且存在的用户主键到账号状态映射；缺失用户不会出现在映射中
     * @throws IllegalStateException 未在 Spring 事务中调用时抛出
     * @author LJD
     */
    public Map<UUID, String> lockAccountStatusesInStableOrder(UUID firstUserId, UUID secondUserId) {
        if (!TransactionSynchronizationManager.isActualTransactionActive()) {
            throw new IllegalStateException("User row locks require an active transaction");
        }
        List<UUID> orderedIds = java.util.stream.Stream.of(firstUserId, secondUserId)
                .distinct()
                .sorted()
                .toList();
        Map<UUID, String> statuses = new LinkedHashMap<>();
        for (UUID userId : orderedIds) {
            lockAccountStatusById(userId).ifPresent(status -> statuses.put(userId, status));
        }
        return Map.copyOf(statuses);
    }

    /**
     * 分页查询应用统一可见谓词和展示字段过滤后的同学录。
     * 查询列显式排除登录邮箱和密码哈希。
     *
     * @param keyword 昵称或允许展示的真实姓名关键字
     * @param cityCode 受控城市编码
     * @param currentStatus 当前状态
     * @param className 班级名称
     * @param graduationYear 毕业年份
     * @param page 从 1 开始的页码
     * @param pageSize 每页记录数
     * @return 当前页安全投影和过滤后的总记录数
     * @author LJD
     */
    public DirectoryPage pageDirectory(
            String keyword, String cityCode, String currentStatus, String className,
            Short graduationYear, int page, int pageSize) {
        DirectoryQuery query = directoryQuery(keyword, cityCode, currentStatus, className, graduationYear);
        Long total = jdbcTemplate.queryForObject(
                "SELECT count(*) FROM users u " + query.whereClause(), Long.class, query.arguments().toArray());
        List<Object> pageArguments = new ArrayList<>(query.arguments());
        pageArguments.add(pageSize);
        pageArguments.add(Math.multiplyExact((long) page - 1L, (long) pageSize));
        List<DirectoryUserProjection> items = jdbcTemplate.query(
                directorySelect() + query.whereClause()
                        + " ORDER BY u.updated_at DESC, u.id DESC LIMIT ? OFFSET ?",
                UserRepository::mapDirectoryUser,
                pageArguments.toArray());
        return new DirectoryPage(items, total == null ? 0 : total);
    }

    /**
     * 按主键查询应用同一可见谓词和字段过滤后的目录用户。
     *
     * @param userId 目标用户主键
     * @return 可见目录安全投影
     * @author LJD
     */
    public Optional<DirectoryUserProjection> findDirectoryById(UUID userId) {
        List<DirectoryUserProjection> users = jdbcTemplate.query(
                directorySelect()
                        + " WHERE u.id = ? AND u.account_status = 'ACTIVE'"
                        + " AND u.directory_visible = true AND u.deleted_at IS NULL",
                UserRepository::mapDirectoryUser,
                userId);
        return users.stream().findFirst();
    }

    private static DirectoryQuery directoryQuery(
            String keyword, String cityCode, String currentStatus, String className, Short graduationYear) {
        StringBuilder where = new StringBuilder(
                " WHERE u.account_status = 'ACTIVE' AND u.directory_visible = true AND u.deleted_at IS NULL");
        List<Object> arguments = new ArrayList<>();
        appendEquals(where, arguments, "u.current_city_code", normalize(cityCode));
        appendEquals(where, arguments, "u.current_status", normalize(currentStatus));
        appendEquals(where, arguments, "u.class_name", normalize(className));
        if (graduationYear != null) {
            where.append(" AND u.graduation_year = ?");
            arguments.add(graduationYear);
        }
        String normalizedKeyword = normalize(keyword);
        if (normalizedKeyword != null) {
            where.append(" AND (lower(COALESCE(u.nickname, '')) LIKE ? ESCAPE '!'")
                    .append(" OR (u.show_real_name = true AND lower(u.real_name) LIKE ? ESCAPE '!'))");
            String pattern = "%" + escapeLike(normalizedKeyword.toLowerCase(java.util.Locale.ROOT)) + "%";
            arguments.add(pattern);
            arguments.add(pattern);
        }
        return new DirectoryQuery(where.toString(), arguments);
    }

    private static void appendEquals(
            StringBuilder where, List<Object> arguments, String column, String value) {
        if (value != null) {
            where.append(" AND ").append(column).append(" = ?");
            arguments.add(value);
        }
    }

    private static String normalize(String value) {
        if (value == null || value.isBlank()) {
            return null;
        }
        return value.strip();
    }

    private static String escapeLike(String value) {
        return value.replace("!", "!!").replace("%", "!%").replace("_", "!_");
    }

    private static String directorySelect() {
        return """
                SELECT u.id, u.nickname,
                       CASE WHEN u.show_real_name THEN u.real_name ELSE NULL END AS real_name,
                       u.class_name, u.major, u.graduation_year, u.current_city_code,
                       u.current_status, u.bio,
                       CASE WHEN u.show_avatar THEN u.avatar_asset_id ELSE NULL END AS avatar_asset_id
                FROM users u
                """;
    }

    private static DirectoryUserProjection mapDirectoryUser(ResultSet resultSet, int rowNumber) throws SQLException {
        return new DirectoryUserProjection(
                resultSet.getObject("id", UUID.class),
                resultSet.getString("nickname"),
                resultSet.getString("real_name"),
                resultSet.getString("class_name"),
                resultSet.getString("major"),
                resultSet.getObject("graduation_year", Short.class),
                resultSet.getString("current_city_code"),
                resultSet.getString("current_status"),
                resultSet.getString("bio"),
                resultSet.getObject("avatar_asset_id", UUID.class));
    }

    private record DirectoryQuery(String whereClause, List<Object> arguments) {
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
                        .in(UserEntity::getAccountStatus, "ACTIVE", "PENDING", "REJECTED")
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
