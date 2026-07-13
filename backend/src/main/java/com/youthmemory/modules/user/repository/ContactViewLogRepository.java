package com.youthmemory.modules.user.repository;

import com.youthmemory.modules.user.entity.ContactViewLogEntity;
import com.youthmemory.modules.user.service.ContactType;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.UUID;
import org.springframework.stereotype.Repository;

/**
 * 联系方式查看日志仓储，提供追加写入与限流统计。
 *
 * @author LJD
 */
@Repository
public class ContactViewLogRepository {

    private final ContactViewLogMapper contactViewLogMapper;

    /**
     * 创建联系方式查看日志仓储。
     *
     * @param contactViewLogMapper 查看日志 Mapper
     * @author LJD
     */
    public ContactViewLogRepository(ContactViewLogMapper contactViewLogMapper) {
        this.contactViewLogMapper = contactViewLogMapper;
    }

    /**
     * 追加一条查看日志。
     *
     * @param log 查看日志
     * @author LJD
     */
    public void insert(ContactViewLogEntity log) {
        contactViewLogMapper.insert(log);
    }

    /**
     * 统计严格晚于指定时刻的相同查看次数。
     *
     * @param viewerId 查看者主键
     * @param targetUserId 目标用户主键
     * @param contactType 联系方式类型
     * @param since 时间窗口起点
     * @return 查看次数
     * @author LJD
     */
    public long countSince(UUID viewerId, UUID targetUserId, ContactType contactType, Instant since) {
        return contactViewLogMapper.countSince(viewerId, targetUserId, contactType, since.atOffset(ZoneOffset.UTC));
    }

    /**
     * 统计查看者在指定 UTC 左闭右开窗口内的查看次数。
     *
     * @param viewerId 查看者主键
     * @param start UTC 日窗口起点
     * @param end UTC 日窗口终点
     * @return 查看次数
     * @author LJD
     */
    public long countForUtcDay(UUID viewerId, Instant start, Instant end) {
        return contactViewLogMapper.countForUtcDay(
                viewerId, start.atOffset(ZoneOffset.UTC), end.atOffset(ZoneOffset.UTC));
    }
}
