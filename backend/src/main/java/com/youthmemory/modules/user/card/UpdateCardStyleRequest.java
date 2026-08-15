package com.youthmemory.modules.user.card;

import jakarta.validation.constraints.NotNull;

/**
 * 更新当前用户名片内置样式与展示开关的请求。
 *
 * <p>自定义背景资源只能由专门的受控媒体绑定流程处理，因此此请求不接受资源主键。</p>
 *
 * @param background 背景样式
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
public record UpdateCardStyleRequest(
        @NotNull CardBackground background,
        @NotNull CardAccent accent,
        @NotNull CardAvatarShape avatarShape,
        boolean showAvatar,
        boolean showRealNameBadge,
        boolean showBio,
        boolean showCity,
        boolean showGraduationYear,
        boolean showClassName,
        boolean showCurrentStatus) {
}
