package com.youthmemory.modules.user.card;

import java.util.UUID;

/**
 * 当前用户名片的服务端权威样式响应。
 *
 * @param background 背景样式
 * @param backgroundAssetId 自定义背景资源主键；非自定义背景时为空
 * @param accent 内容强调色
 * @param avatarShape 头像展示形状
 * @param showAvatar 是否展示头像
 * @param showRealNameBadge 是否展示真实姓名徽标
 * @param showBio 是否展示简介
 * @param showCity 是否展示城市
 * @param showGraduationYear 是否展示毕业年份
 * @param showClassName 是否展示班级
 * @param showCurrentStatus 是否展示当前状态
 * @author LJD
 */
public record CardStyleResponse(
        CardBackground background,
        UUID backgroundAssetId,
        CardAccent accent,
        CardAvatarShape avatarShape,
        boolean showAvatar,
        boolean showRealNameBadge,
        boolean showBio,
        boolean showCity,
        boolean showGraduationYear,
        boolean showClassName,
        boolean showCurrentStatus) {

    /**
     * 创建新用户尚未保存样式时使用的默认名片样式。
     *
     * @return 不包含自定义背景资源的默认样式
     * @author LJD
     */
    public static CardStyleResponse defaults() {
        return new CardStyleResponse(
                CardBackground.GRAIN,
                null,
                CardAccent.DEFAULT,
                CardAvatarShape.CIRCLE,
                true,
                true,
                true,
                true,
                true,
                true,
                true);
    }
}
