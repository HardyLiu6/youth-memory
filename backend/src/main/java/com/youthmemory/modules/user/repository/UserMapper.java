package com.youthmemory.modules.user.repository;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.youthmemory.modules.user.entity.UserEntity;
import org.apache.ibatis.annotations.Mapper;

/**
 * 用户表 MyBatis-Plus Mapper。
 *
 * @author LJD
 */
@Mapper
public interface UserMapper extends BaseMapper<UserEntity> {
}
