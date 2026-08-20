package com.youthmemory.modules.foodmap.repository;

import com.youthmemory.modules.foodmap.dto.CityAggregationResponse;
import com.youthmemory.modules.foodmap.dto.CityCatalogResponse;
import com.youthmemory.modules.foodmap.dto.DistrictCatalogResponse;
import com.youthmemory.modules.foodmap.dto.FoodMapMemberResponse;
import com.youthmemory.modules.foodmap.dto.FoodMapGovernanceProfileResponse;
import com.youthmemory.modules.foodmap.dto.MyFoodMapProfileResponse;
import com.youthmemory.modules.foodmap.dto.PublicFoodMapProfileResponse;
import com.youthmemory.modules.foodmap.dto.UpdateFoodMapProfileRequest;
import com.youthmemory.modules.foodmap.service.AvailabilityStatus;
import com.youthmemory.modules.foodmap.service.FoodTag;
import com.youthmemory.modules.foodmap.service.LocationPrecision;
import com.youthmemory.modules.foodmap.service.ModerationStatus;
import com.youthmemory.modules.user.dto.UserContactResponse;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.time.OffsetDateTime;
import java.util.LinkedHashMap;
import java.util.Map;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.core.RowCallbackHandler;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.lang.NonNull;
import org.springframework.stereotype.Repository;

/**
 * 蹭饭地图 JDBC 仓储，集中维护统一展示谓词。
 *
 * @author LJD
 */
@Repository
public class FoodMapRepository {

    private static final String VISIBLE = """
            u.account_status='ACTIVE' AND u.deleted_at IS NULL
            AND p.visible=true AND p.moderation_status='NORMAL' AND p.deleted_at IS NULL
            AND p.privacy_policy_version=?
            AND (
                p.location_precision='CITY'
                OR EXISTS (
                    SELECT 1 FROM district_catalog d
                    WHERE d.district_code=p.district_code
                      AND d.city_code=p.city_code
                      AND d.enabled=true
                )
            )
            """;
    private final JdbcTemplate jdbcTemplate;
    private final NamedParameterJdbcTemplate namedJdbcTemplate;

    /** @param jdbcTemplate JDBC 查询组件 @author LJD */
    public FoodMapRepository(@NonNull JdbcTemplate jdbcTemplate) {
        this.jdbcTemplate = jdbcTemplate;
        this.namedJdbcTemplate = new NamedParameterJdbcTemplate(jdbcTemplate);
    }

    /** @return 启用且未删除的受控城市 @author LJD */
    public List<CityCatalogResponse> listEnabledCities() {
        return jdbcTemplate.query("""
                SELECT city_code,city_name,province_name,province_adcode,city_adcode,longitude,latitude
                FROM city_catalog WHERE enabled=true AND deleted_at IS NULL
                ORDER BY city_code
                """, (rs, n) -> new CityCatalogResponse(rs.getString(1), rs.getString(2), rs.getString(3),
                rs.getString(4), rs.getString(5), rs.getBigDecimal(6), rs.getBigDecimal(7)));
    }

    /**
     * 查询指定启用城市下的启用区县目录。
     *
     * @param cityCode 城市编码
     * @return 按区县编码排序的受控区县
     * @author LJD
     */
    public List<DistrictCatalogResponse> listEnabledDistricts(String cityCode) {
        return jdbcTemplate.query("""
                SELECT c.city_code,c.city_name,d.district_code,d.district_name
                FROM district_catalog d
                JOIN city_catalog c ON c.city_code=d.city_code
                WHERE d.city_code=? AND d.enabled=true
                  AND c.enabled=true AND c.deleted_at IS NULL
                ORDER BY d.district_code
                """, (rs, n) -> new DistrictCatalogResponse(
                rs.getString(1), rs.getString(2), rs.getString(3), rs.getString(4)), cityCode);
    }

    /**
     * 查询属于指定启用城市的启用区县，同时取得受控城市名称。
     *
     * @param cityCode 城市编码
     * @param districtCode 区县编码
     * @return 匹配的受控区县，否则为空
     * @author LJD
     */
    public java.util.Optional<DistrictCatalogResponse> findEnabledDistrict(
            String cityCode, String districtCode) {
        return jdbcTemplate.query("""
                SELECT c.city_code,c.city_name,d.district_code,d.district_name
                FROM district_catalog d
                JOIN city_catalog c ON c.city_code=d.city_code
                WHERE d.city_code=? AND d.district_code=? AND d.enabled=true
                  AND c.enabled=true AND c.deleted_at IS NULL
                """, (rs, n) -> new DistrictCatalogResponse(
                rs.getString(1), rs.getString(2), rs.getString(3), rs.getString(4)), cityCode, districtCode)
                .stream().findFirst();
    }

    /** @param cityCode 城市编码 @return 城市是否启用 @author LJD */
    public boolean enabledCityExists(String cityCode) {
        Integer count = jdbcTemplate.queryForObject(
                "SELECT count(*) FROM city_catalog WHERE city_code=? AND enabled=true AND deleted_at IS NULL",
                Integer.class, cityCode);
        return count != null && count > 0;
    }

    /** @param version 当前隐私版本 @param status 状态筛选 @param tag 标签筛选
     * @return 城市级聚合，不使用精确位置 @author LJD */
    public List<CityAggregationResponse> aggregate(String version, AvailabilityStatus status, FoodTag tag) {
        List<Object> args = new ArrayList<>();
        args.add(version);
        String filters = filters(status, tag, args);
        String sql = """
                SELECT c.city_code,c.city_name,c.province_name,c.province_adcode,c.city_adcode,
                       c.longitude,c.latitude,count(DISTINCT p.id),
                       count(DISTINCT p.id) FILTER (WHERE p.availability_status IN ('OPEN_TO_MEET','LIMITED_AVAILABILITY')),
                       count(DISTINCT p.id) FILTER (WHERE EXISTS (SELECT 1 FROM food_map_profile_tags ct
                           WHERE ct.profile_id=p.id AND ct.tag='COFFEE' AND ct.deleted_at IS NULL))
                FROM city_catalog c JOIN food_map_profiles p ON p.city_code=c.city_code
                JOIN users u ON u.id=p.user_id
                WHERE c.enabled=true AND c.deleted_at IS NULL AND
                """ + VISIBLE + filters + " GROUP BY c.id ORDER BY c.city_code";
        return jdbcTemplate.query(sql, (rs, n) -> new CityAggregationResponse(
                rs.getString(1), rs.getString(2), rs.getString(3), rs.getString(4), rs.getString(5),
                rs.getBigDecimal(6), rs.getBigDecimal(7), rs.getLong(8), rs.getLong(9), rs.getLong(10)),
                args.toArray());
    }

    /** @param version 当前隐私版本 @param cityCode 城市编码 @param keyword 安全展示名关键字
     * @param status 状态筛选 @param tag 标签筛选 @param excludedUserId 可选的排除用户
     * @param page 页码 @param pageSize 每页数
     * @return 成员页原始结果与总数 @author LJD */
    public MemberPage pageMembers(String version, String cityCode, String keyword,
            AvailabilityStatus status, FoodTag tag, UUID excludedUserId, int page, int pageSize) {
        List<Object> args = new ArrayList<>(List.of(version, cityCode));
        StringBuilder extra = new StringBuilder(" AND p.city_code=?");
        if (keyword != null && !keyword.isBlank()) {
            extra.append(" AND (u.nickname ILIKE ? ESCAPE '\\' OR (u.show_real_name=true AND u.real_name ILIKE ? ESCAPE '\\'))");
            String like = "%" + keyword.trim().replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%";
            args.add(like);
            args.add(like);
        }
        if (excludedUserId != null) {
            extra.append(" AND u.id <> ?");
            args.add(excludedUserId);
        }
        extra.append(filters(status, tag, args));
        String from = " FROM food_map_profiles p JOIN users u ON u.id=p.user_id WHERE " + VISIBLE + extra;
        Long total = jdbcTemplate.queryForObject("SELECT count(*)" + from, Long.class, args.toArray());
        List<Object> pageArgs = new ArrayList<>(args);
        pageArgs.add(pageSize);
        pageArgs.add(Math.multiplyExact((long) page - 1, pageSize));
        record MemberRow(FoodMapMemberResponse response, UUID profileId) { }
        List<MemberRow> rows = jdbcTemplate.query("""
                SELECT u.id,u.nickname,CASE WHEN u.show_real_name THEN u.real_name END,
                       CASE WHEN u.show_avatar THEN u.avatar_asset_id END,p.city_code,
                       CASE WHEN p.location_precision IN ('DISTRICT','PRECISE') THEN p.district_code END,
                       CASE WHEN p.location_precision='PRECISE' THEN p.location_lat END,
                       CASE WHEN p.location_precision='PRECISE' THEN p.location_lng END,
                       CASE WHEN p.location_precision IN ('DISTRICT','PRECISE') THEN p.location_text END,
                       p.availability_status,p.message,p.updated_at,p.id
                """ + from + " ORDER BY p.updated_at DESC,p.id DESC LIMIT ? OFFSET ?",
                (rs, n) -> new MemberRow(new FoodMapMemberResponse(rs.getObject(1, UUID.class), rs.getString(2),
                        rs.getString(3), rs.getObject(4, UUID.class), rs.getString(5), rs.getString(6),
                        rs.getBigDecimal(7), rs.getBigDecimal(8), rs.getString(9),
                        AvailabilityStatus.valueOf(rs.getString(10)), List.of(), rs.getString(11),
                        List.<UserContactResponse>of(), rs.getObject(12, java.time.OffsetDateTime.class)),
                        rs.getObject(13, UUID.class)), pageArgs.toArray());
        Map<UUID, List<FoodTag>> tags = tags(rows.stream().map(member -> member.profileId()).toList());
        List<FoodMapMemberResponse> items = rows.stream().map(row -> {
            FoodMapMemberResponse item = row.response();
            return new FoodMapMemberResponse(item.userId(), item.nickname(), item.realName(), item.avatarAssetId(),
                    item.cityCode(), item.districtCode(), item.locationLat(), item.locationLng(), item.locationText(),
                    item.availabilityStatus(), tags.getOrDefault(row.profileId(), List.of()), item.message(),
                    item.contacts(), item.updatedAt());
        }).toList();
        return new MemberPage(items, total == null ? 0 : total);
    }

    /**
     * 查询一个当前可公开的成员蹭饭资料，不关联同学录展示意愿。
     *
     * <p>与成员分页共用 {@link #VISIBLE} 谓词，保证账号、展示、治理、隐私版本、软删除和
     * V6 区县有效性规则不会漂移。
     *
     * @param userId 目标成员主键
     * @param version 当前隐私协议版本
     * @return 最小公开白名单资料；目标不存在或不满足当前公开条件时为空
     * @author LJD
     */
    public java.util.Optional<PublicFoodMapProfileResponse> findPublicMember(UUID userId, String version) {
        record PublicMemberRow(PublicFoodMapProfileResponse response, UUID profileId) {}
        List<PublicMemberRow> rows = jdbcTemplate.query("""
                SELECT u.id,u.nickname,CASE WHEN u.show_avatar THEN u.avatar_asset_id END,p.city_code,
                       CASE WHEN p.location_precision IN ('DISTRICT','PRECISE') THEN p.district_code END,
                       p.location_precision,
                       CASE WHEN p.location_precision='PRECISE' THEN p.location_lat END,
                       CASE WHEN p.location_precision='PRECISE' THEN p.location_lng END,
                       CASE WHEN p.location_precision IN ('DISTRICT','PRECISE') THEN p.location_text END,
                       p.availability_status,p.message,p.updated_at,p.id
                FROM food_map_profiles p JOIN users u ON u.id=p.user_id
                WHERE
                """ + VISIBLE + " AND u.id=?",
                (rs, n) -> new PublicMemberRow(new PublicFoodMapProfileResponse(
                        rs.getObject(1, UUID.class), rs.getString(2), rs.getObject(3, UUID.class), rs.getString(4),
                        rs.getString(5), LocationPrecision.valueOf(rs.getString(6)), rs.getBigDecimal(7),
                        rs.getBigDecimal(8), rs.getString(9), AvailabilityStatus.valueOf(rs.getString(10)), List.of(),
                        rs.getString(11), rs.getObject(12, OffsetDateTime.class)), rs.getObject(13, UUID.class)),
                version, userId);
        if (rows.isEmpty()) {
            return java.util.Optional.empty();
        }
        PublicMemberRow row = rows.getFirst();
        PublicFoodMapProfileResponse profile = row.response();
        return java.util.Optional.of(new PublicFoodMapProfileResponse(
                profile.userId(), profile.nickname(), profile.avatarAssetId(), profile.cityCode(), profile.districtCode(),
                profile.locationPrecision(), profile.locationLat(), profile.locationLng(), profile.locationText(),
                profile.availabilityStatus(), tags(List.of(row.profileId())).getOrDefault(row.profileId(), List.of()),
                profile.message(), profile.updatedAt()));
    }

    /**
     * 查询当前用户自己的资料，不应用公开展示谓词。
     *
     * @param userId 用户主键
     * @return 找到的资料，否则为空
     * @author LJD
     */
    public java.util.Optional<MyFoodMapProfileResponse> findMine(UUID userId) {
        List<ProfileRow> rows = jdbcTemplate.query("""
                SELECT id,city_code,district_code,location_lat,location_lng,location_text,location_precision,
                       availability_status,message,visible,moderation_status,privacy_policy_version,
                       privacy_confirmed_at,updated_at
                FROM food_map_profiles WHERE user_id=? AND deleted_at IS NULL
                """, (rs, n) -> new ProfileRow(rs.getObject(1, UUID.class), new MyFoodMapProfileResponse(
                rs.getString(2), rs.getString(3), rs.getBigDecimal(4), rs.getBigDecimal(5), rs.getString(6),
                LocationPrecision.valueOf(rs.getString(7)), AvailabilityStatus.valueOf(rs.getString(8)), List.of(),
                rs.getString(9), rs.getBoolean(10), ModerationStatus.valueOf(rs.getString(11)), rs.getString(12),
                rs.getObject(13, OffsetDateTime.class), rs.getObject(14, OffsetDateTime.class))), userId);
        if (rows.isEmpty()) {
            return java.util.Optional.empty();
        }
        ProfileRow row = rows.getFirst();
        MyFoodMapProfileResponse p = row.profile();
        return java.util.Optional.of(new MyFoodMapProfileResponse(p.cityCode(), p.districtCode(),
                p.locationLat(), p.locationLng(), p.locationText(), p.locationPrecision(), p.availabilityStatus(),
                tags(List.of(row.id())).getOrDefault(row.id(), List.of()), p.message(), p.visible(),
                p.moderationStatus(), p.privacyPolicyVersion(), p.privacyConfirmedAt(), p.updatedAt()));
    }

    /**
     * 新增或完整更新用户地图资料，同时保留后台治理字段。
     *
     * @param userId 用户主键
     * @param request 已校验请求
     * @param locationText 服务端根据受控目录生成的位置文本
     * @param privacyVersion 实际保存的协议版本
     * @param confirmedAt 实际保存的确认时间
     * @return 资料主键
     * @author LJD
     */
    public UUID upsert(UUID userId, UpdateFoodMapProfileRequest request, String locationText, String privacyVersion,
            OffsetDateTime confirmedAt) {
        UUID id = jdbcTemplate.query("SELECT id FROM food_map_profiles WHERE user_id=? AND deleted_at IS NULL",
                rs -> rs.next() ? rs.getObject(1, UUID.class) : null, userId);
        BigDecimalPair location = request.locationPrecision() == LocationPrecision.CITY
                ? new BigDecimalPair(null, null) : new BigDecimalPair(request.locationLat(), request.locationLng());
        String districtCode = request.locationPrecision() == LocationPrecision.CITY ? null : request.districtCode();
        if (id == null) {
            id = UUID.randomUUID();
            jdbcTemplate.update("""
                    INSERT INTO food_map_profiles(id,user_id,city_code,district_code,location_precision,location_lat,location_lng,
                      location_text,availability_status,message,visible,privacy_policy_version,privacy_confirmed_at,
                      created_by,updated_by) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
                    """, id, userId, request.cityCode(), districtCode, request.locationPrecision().name(), location.lat(),
                    location.lng(), locationText, request.availabilityStatus().name(), request.message(),
                    request.visible(), privacyVersion, confirmedAt, userId, userId);
        } else {
            jdbcTemplate.update("""
                    UPDATE food_map_profiles SET city_code=?,district_code=?,location_precision=?,location_lat=?,location_lng=?,
                      location_text=?,availability_status=?,message=?,visible=?,privacy_policy_version=?,
                      privacy_confirmed_at=?,updated_by=? WHERE id=? AND deleted_at IS NULL
                    """, request.cityCode(), districtCode, request.locationPrecision().name(), location.lat(), location.lng(),
                    locationText, request.availabilityStatus().name(), request.message(), request.visible(),
                    privacyVersion, confirmedAt, userId, id);
        }
        replaceTags(id, request.foodTags(), userId);
        return id;
    }

    /**
     * 仅更新资料所有者的展示意愿，不修改位置、内容、隐私确认或治理字段。
     *
     * @param userId 资料所有者主键
     * @param visible 目标展示意愿
     * @return 成功更新现有资料时返回 true
     * @author LJD
     */
    public boolean updateOwnerVisibility(UUID userId, boolean visible) {
        return jdbcTemplate.update("""
                UPDATE food_map_profiles SET visible = ?, updated_by = ?
                WHERE user_id = ? AND deleted_at IS NULL
                """, visible, userId, userId) == 1;
    }

    /**
     * 查询后台治理白名单投影，按更新时间和主键倒序保证分页稳定。
     *
     * @param moderationStatus 治理状态筛选，为空时查询全部
     * @param page 页码
     * @param pageSize 每页数量
     * @return 治理资料分页原始结果
     * @author LJD
     */
    public GovernancePage pageForGovernance(ModerationStatus moderationStatus, int page, int pageSize) {
        List<Object> args = new ArrayList<>();
        String filter = "";
        if (moderationStatus != null) {
            filter = " AND p.moderation_status = ?";
            args.add(moderationStatus.name());
        }
        String from = " FROM food_map_profiles p JOIN users u ON u.id = p.user_id "
                + "JOIN city_catalog c ON c.city_code = p.city_code "
                + "WHERE p.deleted_at IS NULL AND u.deleted_at IS NULL" + filter;
        Long total = jdbcTemplate.queryForObject("SELECT count(*)" + from, Long.class, args.toArray());
        List<Object> pageArgs = new ArrayList<>(args);
        pageArgs.add(pageSize);
        pageArgs.add(Math.multiplyExact((long) page - 1, pageSize));
        List<FoodMapGovernanceProfileResponse> items = jdbcTemplate.query("""
                SELECT p.id,p.user_id,u.nickname,p.city_code,c.city_name,p.availability_status,
                       p.message,p.visible,p.moderation_status,p.hidden_at,p.updated_at
                """ + from + " ORDER BY p.updated_at DESC,p.id DESC LIMIT ? OFFSET ?",
                (rs, rowNum) -> new FoodMapGovernanceProfileResponse(
                        rs.getObject(1, UUID.class), rs.getObject(2, UUID.class), rs.getString(3),
                        rs.getString(4), rs.getString(5), AvailabilityStatus.valueOf(rs.getString(6)),
                        rs.getString(7), rs.getBoolean(8), ModerationStatus.valueOf(rs.getString(9)),
                        rs.getObject(10, OffsetDateTime.class), rs.getObject(11, OffsetDateTime.class)),
                pageArgs.toArray());
        return new GovernancePage(items, total == null ? 0 : total);
    }

    /**
     * 仅将 NORMAL 资料隐藏并记录操作者。
     *
     * @param profileId 地图资料主键
     * @param adminId 管理员主键
     * @param hiddenAt 隐藏时间
     * @return 成功更新一行时返回 true
     * @author LJD
     */
    public boolean hideNormalProfile(UUID profileId, UUID adminId, OffsetDateTime hiddenAt) {
        return jdbcTemplate.update("""
                UPDATE food_map_profiles
                SET moderation_status = 'HIDDEN', hidden_at = ?, hidden_by = ?, updated_by = ?
                WHERE id = ? AND moderation_status = 'NORMAL' AND deleted_at IS NULL
                """, hiddenAt, adminId, adminId, profileId) == 1;
    }

    /**
     * 仅将 HIDDEN 资料恢复并清空隐藏审计字段。
     *
     * @param profileId 地图资料主键
     * @param adminId 管理员主键
     * @return 成功更新一行时返回 true
     * @author LJD
     */
    public boolean restoreHiddenProfile(UUID profileId, UUID adminId) {
        return jdbcTemplate.update("""
                UPDATE food_map_profiles
                SET moderation_status = 'NORMAL', hidden_at = NULL, hidden_by = NULL, updated_by = ?
                WHERE id = ? AND moderation_status = 'HIDDEN' AND deleted_at IS NULL
                """, adminId, profileId) == 1;
    }

    /**
     * 查询地图资料所有者，用于跨模块治理后的隐私抑制。
     *
     * @param profileId 地图资料 ID
     * @return 所有者 ID
     * @author LJD
     */
    public java.util.Optional<UUID> findOwnerId(UUID profileId) {
        return jdbcTemplate.query("""
                SELECT user_id FROM food_map_profiles
                WHERE id = ? AND deleted_at IS NULL
                """, (rs, rowNum) -> rs.getObject(1, UUID.class), profileId).stream().findFirst();
    }

    private String filters(AvailabilityStatus status, FoodTag tag, List<Object> args) {
        StringBuilder sql = new StringBuilder();
        if (status != null) {
            sql.append(" AND p.availability_status=?");
            args.add(status.name());
        }
        if (tag != null) {
            sql.append(" AND EXISTS (SELECT 1 FROM food_map_profile_tags ft WHERE ft.profile_id=p.id AND ft.tag=? AND ft.deleted_at IS NULL)");
            args.add(tag.name());
        }
        return sql.toString();
    }

    private Map<UUID, List<FoodTag>> tags(List<UUID> profileIds) {
        if (profileIds.isEmpty()) {
            return Map.of();
        }
        Map<UUID, List<FoodTag>> result = new LinkedHashMap<>();
        namedJdbcTemplate.query("SELECT profile_id,tag FROM food_map_profile_tags "
                        + "WHERE profile_id IN (:ids) AND deleted_at IS NULL ORDER BY tag",
                new MapSqlParameterSource("ids", profileIds), (RowCallbackHandler) rs -> result
                        .computeIfAbsent(rs.getObject(1, UUID.class), ignored -> new ArrayList<>())
                        .add(FoodTag.valueOf(rs.getString(2))));
        return result;
    }

    private void replaceTags(UUID profileId, List<FoodTag> tags, UUID actorId) {
        jdbcTemplate.update("UPDATE food_map_profile_tags SET deleted_at=current_timestamp,updated_by=? "
                + "WHERE profile_id=? AND deleted_at IS NULL", actorId, profileId);
        for (FoodTag tag : tags) {
            jdbcTemplate.update("INSERT INTO food_map_profile_tags(id,profile_id,tag,created_by,updated_by) "
                    + "VALUES (?,?,?,?,?)", UUID.randomUUID(), profileId, tag.name(), actorId, actorId);
        }
    }

    private record ProfileRow(UUID id, MyFoodMapProfileResponse profile) { }
    private record BigDecimalPair(java.math.BigDecimal lat, java.math.BigDecimal lng) { }

    /** 成员分页仓储结果。 @author LJD */
    public record MemberPage(List<FoodMapMemberResponse> items, long total) { }

    /** 后台治理分页仓储结果。 @author LJD */
    public record GovernancePage(List<FoodMapGovernanceProfileResponse> items, long total) { }
}
