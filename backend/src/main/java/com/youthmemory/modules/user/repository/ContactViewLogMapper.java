package com.youthmemory.modules.user.repository;

import com.youthmemory.modules.user.entity.ContactViewLogEntity;
import com.youthmemory.modules.user.service.ContactType;
import java.time.OffsetDateTime;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Options;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

/**
 * 联系方式查看日志 Mapper。
 *
 * @author LJD
 */
@Mapper
public interface ContactViewLogMapper {

    /**
     * 向只追加审计表插入一条查看日志。
     *
     * @param log 查看日志
     * @return 受影响行数
     * @author LJD
     */
    @Insert("""
            INSERT INTO contact_view_logs (
                id, viewer_id, target_user_id, contact_type, viewer_ip, user_agent, created_at
            ) VALUES (
                COALESCE(#{log.id}, gen_random_uuid()), #{log.viewerId}, #{log.targetUserId},
                #{log.contactType},
                #{log.viewerIp,typeHandler=com.youthmemory.common.persistence.InetStringTypeHandler},
                #{log.userAgent}, #{log.createdAt}
            )
            """)
    @Options(useGeneratedKeys = true, keyProperty = "log.id", keyColumn = "id")
    int insert(@Param("log") ContactViewLogEntity log);

    /**
     * 统计严格晚于起点的相同目标与类型查看次数。
     *
     * @param viewerId 查看者主键
     * @param targetUserId 目标用户主键
     * @param contactType 联系方式类型
     * @param since 时间窗口起点
     * @return 查看次数
     * @author LJD
     */
    @Select("""
            SELECT count(*) FROM contact_view_logs
            WHERE viewer_id = #{viewerId} AND target_user_id = #{targetUserId}
              AND contact_type = #{contactType} AND created_at > #{since}
            """)
    long countSince(@Param("viewerId") UUID viewerId, @Param("targetUserId") UUID targetUserId,
            @Param("contactType") ContactType contactType, @Param("since") OffsetDateTime since);

    /**
     * 统计查看者在左闭右开 UTC 日窗口中的查看次数。
     *
     * @param viewerId 查看者主键
     * @param start UTC 日窗口起点
     * @param end UTC 日窗口终点
     * @return 查看次数
     * @author LJD
     */
    @Select("""
            SELECT count(*) FROM contact_view_logs
            WHERE viewer_id = #{viewerId} AND created_at >= #{start} AND created_at < #{end}
            """)
    long countForUtcDay(@Param("viewerId") UUID viewerId, @Param("start") OffsetDateTime start,
            @Param("end") OffsetDateTime end);
}
