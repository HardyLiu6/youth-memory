package com.youthmemory.modules.user.dto;

import com.youthmemory.modules.user.service.ContactType;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/**
 * 单条联系方式替换请求，字符串表示永不包含联系方式明文。
 *
 * @param type 联系方式类型
 * @param value 联系方式明文
 * @param visibleToActiveUsers 是否对活跃用户展示脱敏值
 * @author LJD
 */
public record UserContactRequest(
        @NotNull(message = "联系方式类型不能为空") ContactType type,
        @NotBlank(message = "联系方式不能为空")
        @Size(max = 200, message = "联系方式不超过 200 个字符") String value,
        @NotNull(message = "联系方式展示开关不能为空") Boolean visibleToActiveUsers) {

    /**
     * 创建请求并清理联系方式首尾空白。
     *
     * @author LJD
     */
    public UserContactRequest {
        value = value == null ? null : stripUnicodeWhitespace(value);
    }

    /**
     * 返回不包含联系方式明文的安全摘要。
     *
     * @return 安全请求摘要
     * @author LJD
     */
    @Override
    public String toString() {
        return "UserContactRequest[type=" + type + ", value=<redacted>, visibleToActiveUsers="
                + visibleToActiveUsers + "]";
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
