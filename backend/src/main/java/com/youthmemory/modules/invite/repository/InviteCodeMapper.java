package com.youthmemory.modules.invite.repository;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.youthmemory.modules.invite.entity.InviteCodeEntity;
import org.apache.ibatis.annotations.Mapper;

/**
 * 邀请码表 MyBatis-Plus Mapper。
 *
 * @author LJD
 */
@Mapper
public interface InviteCodeMapper extends BaseMapper<InviteCodeEntity> {
}
