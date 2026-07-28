package com.youthmemory.modules.admin.repository;

import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.youthmemory.modules.admin.entity.AdminAuditLogEntity;
import java.util.UUID;
import org.springframework.stereotype.Repository;

/**
 * 管理员审计日志仓储，封装追加写入和后台查询条件。
 *
 * @author LJD
 */
@Repository
// MyBatis-Plus requires serializable getter references; JDT cannot infer their receiver nullness.
@SuppressWarnings("null")
public class AdminAuditLogRepository {

    private final AdminAuditLogMapper adminAuditLogMapper;

    /**
     * 创建管理员审计日志仓储。
     *
     * @param adminAuditLogMapper 审计日志 Mapper
     * @author LJD
     */
    public AdminAuditLogRepository(AdminAuditLogMapper adminAuditLogMapper) {
        this.adminAuditLogMapper = adminAuditLogMapper;
    }

    /**
     * 追加一条管理员审计日志。
     *
     * @param auditLog 审计日志实体
     * @author LJD
     */
    public void insert(AdminAuditLogEntity auditLog) {
        adminAuditLogMapper.insert(auditLog);
    }

    /**
     * 分页查询管理员审计日志。
     *
     * @param targetType 目标类型筛选
     * @param targetId 目标主键筛选
     * @param action 操作动作筛选
     * @param page 当前页码
     * @param pageSize 每页数量
     * @return 审计日志分页
     * @author LJD
     */
    public Page<AdminAuditLogEntity> page(
            String targetType,
            UUID targetId,
            String action,
            int page,
            int pageSize) {
        return adminAuditLogMapper.selectPage(
                Page.of(page, pageSize),
                Wrappers.lambdaQuery(AdminAuditLogEntity.class)
                        .eq(targetType != null, AdminAuditLogEntity::getTargetType, targetType)
                        .eq(targetId != null, AdminAuditLogEntity::getTargetId, targetId)
                        .eq(action != null, AdminAuditLogEntity::getAction, action)
                        .orderByDesc(AdminAuditLogEntity::getCreatedAt)
                        .orderByDesc(AdminAuditLogEntity::getId));
    }
}
