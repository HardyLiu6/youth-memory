package com.youthmemory.modules.user.repository;

import java.util.UUID;

/**
 * 同学录安全查询投影，仅包含普通活跃用户可见的资料白名单字段。
 *
 * @param userId 用户主键
 * @param nickname 昵称
 * @param realName 按展示开关过滤后的真实姓名
 * @param className 班级名称
 * @param major 专业名称
 * @param graduationYear 毕业年份
 * @param currentCityCode 当前城市编码
 * @param currentStatus 当前状态
 * @param bio 个人简介
 * @param avatarAssetId 按展示开关过滤后的头像资源主键
 * @author LJD
 */
public record DirectoryUserProjection(
        UUID userId,
        String nickname,
        String realName,
        String className,
        String major,
        Short graduationYear,
        String currentCityCode,
        String currentStatus,
        String bio,
        UUID avatarAssetId) {
}
