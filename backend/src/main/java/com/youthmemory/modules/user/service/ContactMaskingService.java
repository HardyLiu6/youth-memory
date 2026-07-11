package com.youthmemory.modules.user.service;

import java.util.Objects;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

/**
 * 按联系方式类型生成不可逆的展示脱敏值。
 *
 * @author LJD
 */
@Service
public class ContactMaskingService {

    private static final String HIDDEN = "****";

    /**
     * 创建联系方式脱敏服务。
     *
     * @author LJD
     */
    public ContactMaskingService() {
    }

    /**
     * 对联系方式值进行类型化脱敏，且不完整返回极短输入。
     *
     * @param type 联系方式类型
     * @param value 原始联系方式
     * @return 脱敏展示值
     * @author LJD
     */
    public String mask(ContactType type, String value) {
        Objects.requireNonNull(type, "contact type must not be null");
        if (!StringUtils.hasText(value) || value.length() <= 4) {
            return HIDDEN;
        }
        return switch (type) {
            case WECHAT -> maskWechat(value);
            case EMAIL -> maskEmail(value);
            case PHONE -> maskPhone(value);
            case QQ, WEIBO, XIAOHONGSHU, DOUYIN, OTHER -> maskGeneric(value);
        };
    }

    private static String maskWechat(String value) {
        if (value.length() <= 7) {
            return maskGeneric(value);
        }
        return value.substring(0, 3) + HIDDEN + value.substring(value.length() - 4);
    }

    private static String maskEmail(String value) {
        int separator = value.indexOf('@');
        if (separator < 3 || separator != value.lastIndexOf('@') || separator == value.length() - 1) {
            return maskGeneric(value);
        }
        return value.substring(0, 2) + HIDDEN + value.substring(separator);
    }

    private static String maskPhone(String value) {
        if (!value.matches("\\d{7,}") || value.length() <= 7) {
            return maskGeneric(value);
        }
        return value.substring(0, 3) + HIDDEN + value.substring(value.length() - 4);
    }

    private static String maskGeneric(String value) {
        if (value.length() <= 4) {
            return HIDDEN;
        }
        return value.substring(0, 2) + HIDDEN + value.substring(value.length() - 2);
    }
}
