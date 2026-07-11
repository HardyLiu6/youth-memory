package com.youthmemory.modules.user.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.List;
import java.util.ArrayList;
import java.util.Collections;

/**
 * 用户全部联系方式替换请求，字符串表示不递归输出明文条目。
 *
 * @param contacts 完整替换后的联系方式列表
 * @author LJD
 */
public record UpdateMyContactsRequest(
        @NotNull(message = "联系方式列表不能为空")
        @Size(max = 8, message = "联系方式最多 8 条")
        List<@Valid UserContactRequest> contacts) {

    /**
     * 创建不可变的联系方式替换请求。
     *
     * @author LJD
     */
    public UpdateMyContactsRequest {
        contacts = contacts == null ? null : Collections.unmodifiableList(new ArrayList<>(contacts));
    }

    /**
     * 返回仅包含条目数量的安全摘要。
     *
     * @return 安全请求摘要
     * @author LJD
     */
    @Override
    public String toString() {
        return "UpdateMyContactsRequest[contacts=<redacted>, count="
                + (contacts == null ? 0 : contacts.size()) + "]";
    }
}
