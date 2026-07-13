package com.youthmemory.modules.auth.dto;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/**
 * 被拒账号重新提交审核请求，仅承载审核资料字段。
 *
 * @param realName 真实姓名，仅用于审核，默认不公开展示
 * @param nickname 昵称
 * @param graduationYear 毕业年份
 * @param className 班级名称
 * @param major 专业名称
 * @author LJD
 */
public record ReapplyRequest(
        @NotBlank(message = "真实姓名不能为空")
        @Size(max = 64, message = "真实姓名不超过 64 个字符")
        String realName,

        @Size(max = 64, message = "昵称不超过 64 个字符")
        String nickname,

        @Min(value = 1990, message = "毕业年份不能早于 1990")
        @Max(value = 2100, message = "毕业年份不能晚于 2100")
        Integer graduationYear,

        @Size(max = 64, message = "班级不超过 64 个字符")
        String className,

        @Size(max = 64, message = "专业不超过 64 个字符")
        String major) {

    /**
     * 清理文本输入首尾空白，空白可选字段归一为空值。
     *
     * @param realName 真实姓名
     * @param nickname 昵称
     * @param graduationYear 毕业年份
     * @param className 班级名称
     * @param major 专业名称
     * @author LJD
     */
    public ReapplyRequest {
        realName = trimRequired(realName);
        nickname = trimOptional(nickname);
        className = trimOptional(className);
        major = trimOptional(major);
    }

    /**
     * 返回不包含审核身份资料的安全文本表示。
     *
     * @return 已脱敏的请求类型描述
     * @author LJD
     */
    @Override
    public String toString() {
        return "ReapplyRequest[redacted]";
    }

    private static String trimRequired(String value) {
        return value == null ? null : value.trim();
    }

    private static String trimOptional(String value) {
        if (value == null) {
            return null;
        }
        String trimmed = value.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }
}
