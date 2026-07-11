package com.youthmemory.modules.user.dto;

import java.util.List;
import java.util.UUID;

/**
 * 经统一目录可见性和字段展示开关过滤的用户响应。
 *
 * @param userId 用户主键
 * @param nickname 昵称
 * @param realName 允许展示时的真实姓名
 * @param className 班级名称
 * @param major 专业名称
 * @param graduationYear 毕业年份
 * @param currentCityCode 当前城市编码
 * @param currentStatus 当前状态
 * @param bio 个人简介
 * @param avatarAssetId 允许展示时的头像资源主键
 * @param contacts 可见且未删除的脱敏联系方式
 * @author LJD
 */
public record DirectoryUserResponse(
        UUID userId,
        String nickname,
        String realName,
        String className,
        String major,
        Short graduationYear,
        String currentCityCode,
        String currentStatus,
        String bio,
        UUID avatarAssetId,
        List<UserContactResponse> contacts) {

    /** 创建不可变的目录用户响应。 @author LJD */
    public DirectoryUserResponse {
        contacts = contacts == null ? List.of() : List.copyOf(contacts);
    }
}
