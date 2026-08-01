package com.youthmemory.modules.activity.repository;

import com.youthmemory.modules.activity.dto.MemberActivity;
import com.youthmemory.modules.activity.service.MemberActivityScope;
import com.youthmemory.modules.activity.service.MemberActivityType;
import com.youthmemory.modules.foodmap.config.FoodMapProperties;
import java.util.List;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

/**
 * 成员动态 JDBC 仓储，集中维护读取时可见性与永久抑制规则。
 *
 * @author LJD
 */
@Repository
public class MemberActivityRepository {

    private final JdbcTemplate jdbcTemplate;
    private final FoodMapProperties foodMapProperties;

    /**
     * 创建成员动态仓储。
     *
     * @param jdbcTemplate JDBC 访问组件
     * @param foodMapProperties 当前地图隐私协议配置
     * @author LJD
     */
    public MemberActivityRepository(JdbcTemplate jdbcTemplate, FoodMapProperties foodMapProperties) {
        this.jdbcTemplate = jdbcTemplate;
        this.foodMapProperties = foodMapProperties;
    }

    /**
     * 读取当前仍在公开表面可见的成员动态。
     *
     * @param page 页码
     * @param pageSize 每页数量
     * @return 安全动态投影与真实总数
     * @author LJD
     */
    public ActivityPage pageVisible(int page, int pageSize) {
        String visibility = """
                e.suppressed_at IS NULL
                AND u.account_status = 'ACTIVE' AND u.deleted_at IS NULL
                AND (
                    e.activity_type <> 'CONTACTS_UPDATED'
                    OR EXISTS (
                        SELECT 1 FROM user_contacts uc
                        WHERE uc.user_id = u.id
                          AND uc.visible_to_active_users = true
                          AND uc.deleted_at IS NULL
                    )
                )
                AND (
                    e.activity_type <> 'AVATAR_UPDATED'
                    OR (u.show_avatar = true AND u.avatar_asset_id IS NOT NULL)
                )
                AND (
                    (e.visibility_scope = 'DIRECTORY' AND u.directory_visible = true)
                    OR (
                        e.visibility_scope = 'FOOD_MAP'
                        AND p.visible = true AND p.moderation_status = 'NORMAL'
                        AND p.deleted_at IS NULL AND p.privacy_policy_version = ?
                    )
                    OR (
                        e.visibility_scope = 'ANY_MEMBER_SURFACE'
                        AND (
                            u.directory_visible = true
                            OR (
                                p.visible = true AND p.moderation_status = 'NORMAL'
                                AND p.deleted_at IS NULL AND p.privacy_policy_version = ?
                            )
                        )
                    )
                )
                """;
        String from = """
                 FROM member_activity_events e
                 JOIN users u ON u.id = e.actor_user_id
                 LEFT JOIN food_map_profiles p ON p.user_id = u.id AND p.deleted_at IS NULL
                 LEFT JOIN city_catalog c ON c.city_code = CASE
                     WHEN e.visibility_scope = 'FOOD_MAP' THEN p.city_code
                     WHEN e.visibility_scope = 'DIRECTORY' THEN u.current_city_code
                     WHEN p.visible = true AND p.moderation_status = 'NORMAL'
                          AND p.privacy_policy_version = ? THEN p.city_code
                     ELSE u.current_city_code
                 END
                 WHERE
                """ + visibility;
        Object[] visibilityArgs = {
            foodMapProperties.privacyPolicyVersion(),
            foodMapProperties.privacyPolicyVersion(),
            foodMapProperties.privacyPolicyVersion()
        };
        Long total = jdbcTemplate.queryForObject("SELECT count(*)" + from, Long.class, visibilityArgs);
        List<MemberActivity> items = jdbcTemplate.query("""
                SELECT e.id,e.activity_type,
                       COALESCE(NULLIF(u.nickname, ''), CASE WHEN u.show_real_name THEN u.real_name END, '同学'),
                       c.city_name,
                       CASE WHEN e.visibility_scope IN ('FOOD_MAP','ANY_MEMBER_SURFACE')
                            AND p.visible = true AND p.moderation_status = 'NORMAL'
                            AND p.privacy_policy_version = ? THEN p.availability_status END,
                       e.created_at
                """ + from + " ORDER BY e.created_at DESC,e.id DESC LIMIT ? OFFSET ?",
                (rs, rowNum) -> new MemberActivity(
                        rs.getObject(1, UUID.class),
                        MemberActivityType.valueOf(rs.getString(2)),
                        rs.getString(3),
                        rs.getString(4),
                        rs.getString(5),
                        rs.getObject(6, java.time.OffsetDateTime.class)),
                foodMapProperties.privacyPolicyVersion(),
                visibilityArgs[0], visibilityArgs[1], visibilityArgs[2],
                pageSize, Math.multiplyExact((long) page - 1, pageSize));
        return new ActivityPage(items, total == null ? 0 : total);
    }

    /**
     * 仅在事件对应的公开表面当前真实可见时写入事件。
     *
     * @param actorUserId 事件成员
     * @param type 受控事件类型
     * @param scope 可见范围
     * @return 成功产生事件时返回 true
     * @author LJD
     */
    public boolean recordIfVisible(UUID actorUserId, MemberActivityType type, MemberActivityScope scope) {
        String predicate = switch (scope) {
            case DIRECTORY -> "u.directory_visible = true";
            case FOOD_MAP -> """
                    EXISTS (
                        SELECT 1 FROM food_map_profiles p
                        WHERE p.user_id = u.id AND p.visible = true
                          AND p.moderation_status = 'NORMAL' AND p.deleted_at IS NULL
                          AND p.privacy_policy_version = ?
                    )
                    """;
            case ANY_MEMBER_SURFACE -> """
                    u.directory_visible = true OR EXISTS (
                        SELECT 1 FROM food_map_profiles p
                        WHERE p.user_id = u.id AND p.visible = true
                          AND p.moderation_status = 'NORMAL' AND p.deleted_at IS NULL
                          AND p.privacy_policy_version = ?
                    )
                    """;
        };
        String sql = """
                INSERT INTO member_activity_events (
                    id,actor_user_id,activity_type,visibility_scope
                )
                SELECT ?,u.id,?,? FROM users u
                WHERE u.id = ? AND u.account_status = 'ACTIVE' AND u.deleted_at IS NULL
                  AND (
                """ + predicate + ")"
                + (type == MemberActivityType.AVATAR_UPDATED
                    ? " AND u.show_avatar = true AND u.avatar_asset_id IS NOT NULL"
                    : "")
                + (type == MemberActivityType.CONTACTS_UPDATED
                    ? " AND EXISTS (SELECT 1 FROM user_contacts uc WHERE uc.user_id = u.id"
                        + " AND uc.visible_to_active_users = true AND uc.deleted_at IS NULL)"
                    : "");
        if (scope == MemberActivityScope.DIRECTORY) {
            return jdbcTemplate.update(sql, UUID.randomUUID(), type.name(), scope.name(), actorUserId) == 1;
        }
        return jdbcTemplate.update(sql, UUID.randomUUID(), type.name(), scope.name(), actorUserId,
                foodMapProperties.privacyPolicyVersion()) == 1;
    }

    /**
     * 永久抑制同学录专属事件；只有地图表面也不可见时才抑制跨表面事件。
     *
     * @param actorUserId 成员 ID
     * @author LJD
     */
    public void suppressDirectoryEvents(UUID actorUserId) {
        jdbcTemplate.update("""
                UPDATE member_activity_events e SET suppressed_at = current_timestamp
                WHERE e.actor_user_id = ? AND e.suppressed_at IS NULL
                  AND (
                    e.visibility_scope = 'DIRECTORY'
                    OR (
                        e.visibility_scope = 'ANY_MEMBER_SURFACE'
                        AND NOT EXISTS (
                            SELECT 1 FROM food_map_profiles p
                            WHERE p.user_id = e.actor_user_id
                              AND p.visible = true
                              AND p.moderation_status = 'NORMAL'
                              AND p.deleted_at IS NULL
                              AND p.privacy_policy_version = ?
                        )
                    )
                  )
                """, actorUserId, foodMapProperties.privacyPolicyVersion());
    }

    /**
     * 永久抑制地图专属事件；只有同学录表面也不可见时才抑制跨表面事件。
     *
     * @param actorUserId 成员 ID
     * @author LJD
     */
    public void suppressFoodMapEvents(UUID actorUserId) {
        jdbcTemplate.update("""
                UPDATE member_activity_events e SET suppressed_at = current_timestamp
                WHERE e.actor_user_id = ? AND e.suppressed_at IS NULL
                  AND (
                    e.visibility_scope = 'FOOD_MAP'
                    OR (
                        e.visibility_scope = 'ANY_MEMBER_SURFACE'
                        AND NOT EXISTS (
                            SELECT 1 FROM users u
                            WHERE u.id = e.actor_user_id
                              AND u.account_status = 'ACTIVE'
                              AND u.directory_visible = true
                              AND u.deleted_at IS NULL
                        )
                    )
                  )
                """, actorUserId);
    }

    /** @param actorUserId 成员 ID @author LJD */
    public void suppressAllEvents(UUID actorUserId) {
        suppress(actorUserId, "true");
    }

    /**
     * 永久抑制指定类型的旧事件。
     *
     * @param actorUserId 成员 ID
     * @param type 事件类型
     * @author LJD
     */
    public void suppressType(UUID actorUserId, MemberActivityType type) {
        jdbcTemplate.update("""
                UPDATE member_activity_events SET suppressed_at = current_timestamp
                WHERE actor_user_id = ? AND activity_type = ? AND suppressed_at IS NULL
                """, actorUserId, type.name());
    }

    private void suppress(UUID actorUserId, String scopePredicate) {
        jdbcTemplate.update("""
                UPDATE member_activity_events SET suppressed_at = current_timestamp
                WHERE actor_user_id = ? AND suppressed_at IS NULL AND
                """ + scopePredicate, actorUserId);
    }

    /** 成员动态分页仓储结果。 @author LJD */
    public record ActivityPage(List<MemberActivity> items, long total) {
    }
}
