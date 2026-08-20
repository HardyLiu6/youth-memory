package com.youthmemory.modules.foodmap.dto;

import com.youthmemory.modules.foodmap.service.AvailabilityStatus;
import com.youthmemory.modules.foodmap.service.FoodTag;
import com.youthmemory.modules.foodmap.service.LocationPrecision;
import java.math.BigDecimal;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;

/**
 * 成员公开主页使用的蹭饭资料白名单投影，不包含真实姓名、联系方式或登录标识。
 *
 * @param userId 成员主键
 * @param nickname 昵称
 * @param avatarAssetId 经头像展示开关过滤后的头像资源主键
 * @param cityCode 受控城市编码
 * @param districtCode 非城市级位置的受控区县编码
 * @param locationPrecision 已公开的位置精度
 * @param locationLat 仅精确位置允许展示的纬度
 * @param locationLng 仅精确位置允许展示的经度
 * @param locationText 非城市级位置的服务端受控文本
 * @param availabilityStatus 约饭状态
 * @param foodTags 预设饭局标签
 * @param message 用户留言
 * @param updatedAt 地图资料更新时间
 * @author LJD
 */
public record PublicFoodMapProfileResponse(
        UUID userId,
        String nickname,
        UUID avatarAssetId,
        String cityCode,
        String districtCode,
        LocationPrecision locationPrecision,
        BigDecimal locationLat,
        BigDecimal locationLng,
        String locationText,
        AvailabilityStatus availabilityStatus,
        List<FoodTag> foodTags,
        String message,
        OffsetDateTime updatedAt) {

    /**
     * 创建不可变的公开饭局资料响应。
     *
     * @author LJD
     */
    public PublicFoodMapProfileResponse {
        foodTags = foodTags == null ? List.of() : List.copyOf(foodTags);
    }
}
