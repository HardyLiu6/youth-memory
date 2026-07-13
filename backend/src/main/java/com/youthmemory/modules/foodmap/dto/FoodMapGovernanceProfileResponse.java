package com.youthmemory.modules.foodmap.dto;

import com.youthmemory.modules.foodmap.service.AvailabilityStatus;
import com.youthmemory.modules.foodmap.service.ModerationStatus;
import java.time.OffsetDateTime;
import java.util.UUID;

/**
 * 后台治理使用的蹭饭地图资料白名单投影，不包含联系方式和位置详情。
 *
 * @param profileId 地图资料主键
 * @param userId 所属用户主键
 * @param nickname 用户昵称
 * @param cityCode 受控城市编码
 * @param cityName 城市名称
 * @param availabilityStatus 约饭状态
 * @param message 用户公开留言
 * @param visible 用户主动设置的展示开关
 * @param moderationStatus 后台治理状态
 * @param hiddenAt 后台隐藏时间
 * @param updatedAt 资料更新时间
 * @author LJD
 */
public record FoodMapGovernanceProfileResponse(
        UUID profileId,
        UUID userId,
        String nickname,
        String cityCode,
        String cityName,
        AvailabilityStatus availabilityStatus,
        String message,
        boolean visible,
        ModerationStatus moderationStatus,
        OffsetDateTime hiddenAt,
        OffsetDateTime updatedAt) {
}
