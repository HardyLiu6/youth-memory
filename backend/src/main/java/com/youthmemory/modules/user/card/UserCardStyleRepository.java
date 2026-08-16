package com.youthmemory.modules.user.card;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

/**
 * 用户名片样式仓储，集中维护软删除过滤、行锁和版本条件更新。
 *
 * @author LJD
 */
@Repository
public class UserCardStyleRepository {

    private final JdbcTemplate jdbcTemplate;

    /**
     * 创建用户名片样式仓储。
     *
     * @param jdbcTemplate JDBC 查询组件
     * @author LJD
     */
    public UserCardStyleRepository(JdbcTemplate jdbcTemplate) {
        this.jdbcTemplate = jdbcTemplate;
    }

    /**
     * 按用户主键读取未软删除样式。
     *
     * @param userId 用户主键
     * @return 样式及其乐观锁版本
     * @author LJD
     */
    public Optional<StoredCardStyle> findByUserId(UUID userId) {
        return query(userId, "");
    }

    /**
     * 对未软删除样式加排他行锁并读取当前值。
     *
     * @param userId 用户主键
     * @return 样式及其乐观锁版本
     * @author LJD
     */
    public Optional<StoredCardStyle> lockByUserId(UUID userId) {
        return query(userId, " FOR UPDATE");
    }

    /**
     * 按当前自定义背景资源锁定名片绑定，供媒体治理原子撤销。
     *
     * @param assetId 名片背景媒体主键
     * @return 匹配的用户、资源和版本快照
     * @author LJD
     */
    public Optional<BackgroundBinding> lockByBackgroundAssetId(UUID assetId) {
        List<BackgroundBinding> bindings = jdbcTemplate.query(
                """
                SELECT user_id, background_asset_id, version
                FROM user_card_styles
                WHERE background = 'CUSTOM' AND background_asset_id = ? AND deleted_at IS NULL
                FOR UPDATE
                """,
                (resultSet, rowNumber) -> new BackgroundBinding(
                        resultSet.getObject("user_id", UUID.class),
                        resultSet.getObject("background_asset_id", UUID.class),
                        resultSet.getInt("version")),
                assetId);
        return bindings.stream().findFirst();
    }

    /**
     * 判断资源是否为 ACTIVE 且开启同学录展示用户的当前名片背景。
     * 媒体资源本身的 ACTIVE 状态由媒体模块在调用本谓词前校验。
     *
     * @param ownerId 背景所有者主键
     * @param assetId 媒体资源主键
     * @return 当前公开绑定匹配时返回 true
     * @author LJD
     */
    public boolean isCurrentPublicBackground(UUID ownerId, UUID assetId) {
        Integer count = jdbcTemplate.queryForObject(
                """
                SELECT count(*)
                FROM user_card_styles card
                JOIN users owner ON owner.id = card.user_id
                WHERE card.user_id = ?
                  AND card.background = 'CUSTOM'
                  AND card.background_asset_id = ?
                  AND card.deleted_at IS NULL
                  AND owner.account_status = 'ACTIVE'
                  AND owner.directory_visible = true
                  AND owner.deleted_at IS NULL
                """,
                Integer.class,
                ownerId,
                assetId);
        return count != null && count > 0;
    }

    /**
     * 新建或按预期版本完整替换内置名片样式。
     *
     * <p>无预期版本时只允许首次插入；已有（包括软删除）同用户记录不会被复活。</p>
     *
     * @param userId 用户主键
     * @param request 完整样式请求，背景必须为内置背景
     * @param expectedVersion 预期版本；首次创建时为空
     * @param actorId 操作者主键
     * @param now 更新时间
     * @return 条件写入成功时返回 true
     * @author LJD
     */
    public boolean upsertBuiltIn(
            UUID userId,
            UpdateCardStyleRequest request,
            Integer expectedVersion,
            UUID actorId,
            OffsetDateTime now) {
        if (request.background() == CardBackground.CUSTOM) {
            throw new IllegalArgumentException("Built-in style cannot use CUSTOM background");
        }
        if (expectedVersion == null) {
            return insert(userId, request, null, actorId, now) == 1;
        }
        return update(userId, request, null, expectedVersion, actorId, now) == 1;
    }

    /**
     * 按预期版本完整替换自定义背景样式，同时仅保留服务端已有绑定。
     *
     * @param userId 用户主键
     * @param request 完整样式请求，背景必须为 CUSTOM
     * @param backgroundAssetId 已由服务端绑定的背景资源主键
     * @param expectedVersion 预期版本
     * @param actorId 操作者主键
     * @param now 更新时间
     * @return 条件写入成功时返回 true
     * @author LJD
     */
    public boolean updateCustom(
            UUID userId,
            UpdateCardStyleRequest request,
            UUID backgroundAssetId,
            int expectedVersion,
            UUID actorId,
            OffsetDateTime now) {
        if (request.background() != CardBackground.CUSTOM || backgroundAssetId == null) {
            throw new IllegalArgumentException("Custom style requires a server-bound asset");
        }
        return update(userId, request, backgroundAssetId, expectedVersion, actorId, now) == 1;
    }

    /**
     * 首次创建或按预期版本绑定服务端已校验的自定义背景。
     *
     * <p>本方法不校验媒体状态；调用方必须通过媒体模块公开服务完成 owner/purpose/status 校验。</p>
     *
     * @param userId 用户主键
     * @param backgroundAssetId 自定义背景资源主键
     * @param expectedVersion 预期版本；首次创建时为空
     * @param actorId 操作者主键
     * @param now 更新时间
     * @return 条件绑定成功时返回 true
     * @author LJD
     */
    public boolean bindCustom(
            UUID userId,
            UUID backgroundAssetId,
            Integer expectedVersion,
            UUID actorId,
            OffsetDateTime now) {
        if (expectedVersion == null) {
            CardStyleResponse defaults = CardStyleResponse.defaults();
            UpdateCardStyleRequest request = new UpdateCardStyleRequest(
                    CardBackground.CUSTOM,
                    defaults.accent(),
                    defaults.avatarShape(),
                    defaults.showAvatar(),
                    defaults.showRealNameBadge(),
                    defaults.showBio(),
                    defaults.showCity(),
                    defaults.showGraduationYear(),
                    defaults.showClassName(),
                    defaults.showCurrentStatus());
            return insert(userId, request, backgroundAssetId, actorId, now) == 1;
        }
        return jdbcTemplate.update(
                """
                UPDATE user_card_styles
                SET background = 'CUSTOM', background_asset_id = ?, updated_by = ?, updated_at = ?,
                    version = version + 1
                WHERE user_id = ? AND version = ? AND deleted_at IS NULL
                """,
                backgroundAssetId, actorId, now, userId, expectedVersion) == 1;
    }

    /**
     * 仅当资源和版本仍匹配时清除自定义绑定并恢复安全默认背景。
     *
     * @param userId 用户主键
     * @param backgroundAssetId 预期仍绑定的资源主键
     * @param expectedVersion 预期版本
     * @param actorId 操作者主键
     * @param now 更新时间
     * @return 条件清理成功时返回 true
     * @author LJD
     */
    public boolean clearBindingIfMatches(
            UUID userId,
            UUID backgroundAssetId,
            int expectedVersion,
            UUID actorId,
            OffsetDateTime now) {
        return jdbcTemplate.update(
                """
                UPDATE user_card_styles
                SET background = 'GRAIN', background_asset_id = NULL, updated_by = ?, updated_at = ?,
                    version = version + 1
                WHERE user_id = ? AND background = 'CUSTOM' AND background_asset_id = ?
                  AND version = ? AND deleted_at IS NULL
                """,
                actorId, now, userId, backgroundAssetId, expectedVersion) == 1;
    }

    private Optional<StoredCardStyle> query(UUID userId, String lockClause) {
        List<StoredCardStyle> rows = jdbcTemplate.query(
                """
                SELECT background, background_asset_id, accent, avatar_shape,
                       show_avatar, show_real_name_badge, show_bio, show_city,
                       show_graduation_year, show_class_name, show_current_status, version
                FROM user_card_styles
                WHERE user_id = ? AND deleted_at IS NULL
                """ + lockClause,
                UserCardStyleRepository::map,
                userId);
        return rows.stream().findFirst();
    }

    private int insert(
            UUID userId,
            UpdateCardStyleRequest request,
            UUID backgroundAssetId,
            UUID actorId,
            OffsetDateTime now) {
        return jdbcTemplate.update(
                """
                INSERT INTO user_card_styles (
                    id, user_id, background, background_asset_id, accent, avatar_shape,
                    show_avatar, show_real_name_badge, show_bio, show_city,
                    show_graduation_year, show_class_name, show_current_status,
                    created_at, updated_at, created_by, updated_by, version
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
                ON CONFLICT (user_id) DO NOTHING
                """,
                UUID.randomUUID(), userId, request.background().name(), backgroundAssetId,
                request.accent().name(), request.avatarShape().name(),
                request.showAvatar(), request.showRealNameBadge(), request.showBio(), request.showCity(),
                request.showGraduationYear(), request.showClassName(), request.showCurrentStatus(),
                now, now, actorId, actorId);
    }

    private int update(
            UUID userId,
            UpdateCardStyleRequest request,
            UUID backgroundAssetId,
            int expectedVersion,
            UUID actorId,
            OffsetDateTime now) {
        return jdbcTemplate.update(
                """
                UPDATE user_card_styles
                SET background = ?, background_asset_id = ?, accent = ?, avatar_shape = ?,
                    show_avatar = ?, show_real_name_badge = ?, show_bio = ?, show_city = ?,
                    show_graduation_year = ?, show_class_name = ?, show_current_status = ?,
                    updated_at = ?, updated_by = ?, version = version + 1
                WHERE user_id = ? AND version = ? AND deleted_at IS NULL
                """,
                request.background().name(), backgroundAssetId, request.accent().name(),
                request.avatarShape().name(), request.showAvatar(), request.showRealNameBadge(),
                request.showBio(), request.showCity(), request.showGraduationYear(),
                request.showClassName(), request.showCurrentStatus(), now, actorId, userId, expectedVersion);
    }

    private static StoredCardStyle map(ResultSet resultSet, int rowNumber) throws SQLException {
        CardStyleResponse response = new CardStyleResponse(
                CardBackground.valueOf(resultSet.getString("background")),
                resultSet.getObject("background_asset_id", UUID.class),
                CardAccent.valueOf(resultSet.getString("accent")),
                CardAvatarShape.valueOf(resultSet.getString("avatar_shape")),
                resultSet.getBoolean("show_avatar"),
                resultSet.getBoolean("show_real_name_badge"),
                resultSet.getBoolean("show_bio"),
                resultSet.getBoolean("show_city"),
                resultSet.getBoolean("show_graduation_year"),
                resultSet.getBoolean("show_class_name"),
                resultSet.getBoolean("show_current_status"));
        return new StoredCardStyle(response, resultSet.getInt("version"));
    }

    /**
     * 持久化名片样式及乐观锁版本的不可变快照。
     *
     * @param style 样式响应
     * @param version 乐观锁版本
     * @author LJD
     */
    public record StoredCardStyle(CardStyleResponse style, int version) {
    }

    /**
     * 当前自定义背景绑定的锁定快照。
     *
     * @param userId 用户主键
     * @param assetId 背景媒体主键
     * @param version 名片版本
     * @author LJD
     */
    public record BackgroundBinding(UUID userId, UUID assetId, int version) {
    }
}
