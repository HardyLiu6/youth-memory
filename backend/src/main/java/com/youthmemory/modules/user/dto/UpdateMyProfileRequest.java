package com.youthmemory.modules.user.dto;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/**
 * 用户本人资料与隐私开关更新请求，仅承载允许自助修改的白名单字段。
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
public record UpdateMyProfileRequest(
        @Size(max = 64, message = "昵称不超过 64 个字符") String nickname,
        @NotBlank(message = "真实姓名不能为空")
        @Size(max = 64, message = "真实姓名不超过 64 个字符") String realName,
        @Size(max = 64, message = "班级不超过 64 个字符") String className,
        @Size(max = 64, message = "专业不超过 64 个字符") String major,
        @Min(value = 1990, message = "毕业年份不能早于 1990")
        @Max(value = 2100, message = "毕业年份不能晚于 2100") Short graduationYear,
        @Size(max = 12, message = "城市编码不超过 12 个字符") String currentCityCode,
        @Pattern(
                regexp = "WORKING|POSTGRADUATE|POSTGRADUATE_PREP|OVERSEAS|FREELANCE|JOB_SEEKING|OTHER",
                message = "当前状态不合法") String currentStatus,
        @Size(max = 200, message = "个人简介不超过 200 个字符") String bio,
        @NotNull(message = "同学录展示开关不能为空") Boolean directoryVisible,
        @NotNull(message = "真实姓名展示开关不能为空") Boolean showRealName,
        @NotNull(message = "头像展示开关不能为空") Boolean showAvatar) {

    /**
     * 规范化文本字段首尾空白，空白可选字段归一为空值。
     *
     * @author LJD
     */
    public UpdateMyProfileRequest {
        nickname = trimOptional(nickname);
        realName = realName == null ? null : stripUnicodeWhitespace(realName);
        className = trimOptional(className);
        major = trimOptional(major);
        currentCityCode = trimOptional(currentCityCode);
        currentStatus = trimOptional(currentStatus);
        bio = trimOptional(bio);
    }

    /**
     * 返回不包含个人资料值的安全摘要。
     *
     * @return 仅包含隐私开关的安全请求摘要
     * @author LJD
     */
    @Override
    public String toString() {
        return "UpdateMyProfileRequest[profile=<redacted>, directoryVisible=" + directoryVisible
                + ", showRealName=" + showRealName + ", showAvatar=" + showAvatar + "]";
    }

    private static String trimOptional(String value) {
        if (value == null) {
            return null;
        }
        String trimmed = stripUnicodeWhitespace(value);
        return trimmed.isEmpty() ? null : trimmed;
    }

    private static String stripUnicodeWhitespace(String value) {
        int start = 0;
        int end = value.length();
        while (start < end && isWhitespace(value.codePointAt(start))) {
            start += Character.charCount(value.codePointAt(start));
        }
        while (start < end && isWhitespace(value.codePointBefore(end))) {
            end -= Character.charCount(value.codePointBefore(end));
        }
        return value.substring(start, end);
    }

    private static boolean isWhitespace(int codePoint) {
        return Character.isWhitespace(codePoint) || Character.isSpaceChar(codePoint);
    }
}
