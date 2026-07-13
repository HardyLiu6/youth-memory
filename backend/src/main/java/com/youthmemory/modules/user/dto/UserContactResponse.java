package com.youthmemory.modules.user.dto;

import com.youthmemory.modules.user.service.ContactType;

/**
 * 默认脱敏的联系方式响应，不承载明文、密文或密钥标识。
 *
 * @param type 联系方式类型
 * @param maskedValue 脱敏展示值
 * @param visibleToActiveUsers 是否对活跃用户展示
 * @author LJD
 */
public record UserContactResponse(
        ContactType type,
        String maskedValue,
        boolean visibleToActiveUsers) {

    /**
     * 创建脱敏联系方式响应。
     *
     * @author LJD
     */
    public UserContactResponse {
    }
}
