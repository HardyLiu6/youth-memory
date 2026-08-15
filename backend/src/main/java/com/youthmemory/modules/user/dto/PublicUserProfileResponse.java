package com.youthmemory.modules.user.dto;

import com.youthmemory.modules.user.card.CardStyleResponse;
import java.util.List;
import java.util.UUID;

/**
 * 单个成员公开主页的安全资料投影，不包含登录标识、密文或审计字段。
 *
 * @param userId 用户主键
 * @param nickname 昵称
 * @param realName 经用户权限和名片开关双重过滤后的真实姓名
 * @param className 经名片开关过滤后的班级名称
 * @param major 专业名称
 * @param graduationYear 经名片开关过滤后的毕业年份
 * @param currentCityCode 经名片开关过滤后的城市编码
 * @param currentStatus 经名片开关过滤后的当前状态
 * @param bio 经名片开关过滤后的个人简介
 * @param avatarAssetId 经用户权限和名片开关双重过滤后的头像资源主键
 * @param contacts 可见且未删除的脱敏联系方式
 * @param cardStyle 服务端权威名片样式
 * @author LJD
 */
public record PublicUserProfileResponse(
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
        List<UserContactResponse> contacts,
        CardStyleResponse cardStyle) {

    /**
     * 创建不可变的公开用户资料响应。
     *
     * @author LJD
     */
    public PublicUserProfileResponse {
        contacts = contacts == null ? List.of() : List.copyOf(contacts);
    }
}
