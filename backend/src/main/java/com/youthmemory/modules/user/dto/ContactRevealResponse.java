package com.youthmemory.modules.user.dto;

import com.youthmemory.modules.user.service.ContactType;

/**
 * 单条联系方式短暂明文展示响应。
 *
 * @param contactType 联系方式类型
 * @param value 唯一请求的联系方式明文
 * @param displaySeconds 建议前端明文展示秒数
 * @author LJD
 */
public record ContactRevealResponse(ContactType contactType, String value, int displaySeconds) {

    /** 返回不包含联系方式明文的安全描述。 @author LJD */
    @Override
    public String toString() {
        return "ContactRevealResponse[contactType=" + contactType
                + ", value=<redacted>, displaySeconds=" + displaySeconds + "]";
    }
}
