package com.youthmemory.modules.activity.dto;

import com.youthmemory.modules.activity.service.MemberActivityType;
import io.swagger.v3.oas.annotations.media.Schema;
import java.time.OffsetDateTime;
import java.util.UUID;

/**
 * 成员动态安全投影，不包含账号标识、联系方式、留言或位置细节。
 *
 * @param id 事件主键
 * @param activityType 受控事件类型
 * @param actorDisplayName 当前允许展示的成员名称
 * @param cityName 当前允许展示的城市名称
 * @param availabilityStatus 当前公开的约饭状态
 * @param createdAt 事件创建时间
 * @author LJD
 */
public record MemberActivity(
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED) UUID id,
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED) MemberActivityType activityType,
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED) String actorDisplayName,
        String cityName,
        String availabilityStatus,
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED) OffsetDateTime createdAt) {
}
