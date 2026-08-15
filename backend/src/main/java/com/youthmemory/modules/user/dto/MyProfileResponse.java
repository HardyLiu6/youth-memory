package com.youthmemory.modules.user.dto;

import com.youthmemory.modules.user.card.CardStyleResponse;
import java.util.List;
import java.util.UUID;

/**
 * 当前用户资料响应，不包含登录邮箱、密码或审计字段。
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
 * @param avatarAssetId 允许展示头像时的资源主键
 * @param contacts 脱敏联系方式
 * @param cardStyle 服务端权威名片样式
 * @author LJD
 */
public record MyProfileResponse(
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
        boolean showAvatar,
        UUID avatarAssetId,
        List<UserContactResponse> contacts,
        CardStyleResponse cardStyle) {

    /**
     * 创建不可变的当前用户资料响应。
     *
     * @author LJD
     */
    public MyProfileResponse {
        contacts = contacts == null ? List.of() : List.copyOf(contacts);
    }
}
