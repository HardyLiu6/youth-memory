package com.youthmemory.modules.user.repository;

/**
 * 用户仓储资料更新命令，仅包含允许本人维护的白名单字段。
 *
 * @param nickname 昵称
 * @param realName 真实姓名
 * @param className 班级名称
 * @param major 专业名称
 * @param graduationYear 毕业年份
 * @param currentCityCode 当前城市编码
 * @param currentStatus 当前状态
 * @param bio 个人简介
 * @param directoryVisible 是否展示在同学录
 * @param showRealName 是否展示真实姓名
 * @param showAvatar 是否展示头像
 * @author LJD
 */
public record UserProfileUpdateCommand(
        String nickname,
        String realName,
        String className,
        String major,
        Short graduationYear,
        String currentCityCode,
        String currentStatus,
        String bio,
        boolean directoryVisible,
        boolean showRealName,
        boolean showAvatar) {

    /**
     * 创建用户资料白名单更新命令。
     *
     * @author LJD
     */
    public UserProfileUpdateCommand {
    }
}
