package com.youthmemory.modules.user.dto;

import com.youthmemory.modules.user.service.ContactType;
import jakarta.validation.constraints.NotNull;

/**
 * 联系方式明文查看请求。
 *
 * @param contactType 唯一请求查看的联系方式类型
 * @author LJD
 */
public record ContactRevealRequest(@NotNull(message = "联系方式类型不能为空") ContactType contactType) {
}
