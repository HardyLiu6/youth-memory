package com.youthmemory.modules.admin.repository;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.youthmemory.modules.admin.entity.AdminAuditLogEntity;
import org.apache.ibatis.annotations.Mapper;

/**
 * 管理员审计日志 MyBatis-Plus Mapper。
 *
 * @author LJD
 */
@Mapper
public interface AdminAuditLogMapper extends BaseMapper<AdminAuditLogEntity> {
}
