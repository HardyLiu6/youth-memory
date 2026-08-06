package com.youthmemory.modules.foodmap.dto;

import com.youthmemory.modules.foodmap.service.AvailabilityStatus;
import com.youthmemory.modules.foodmap.service.FoodTag;
import com.youthmemory.modules.foodmap.service.LocationPrecision;
import com.youthmemory.modules.foodmap.service.ModerationStatus;
import java.math.BigDecimal;
import java.time.OffsetDateTime;
import java.util.List;

/**
 * 当前用户自己的完整地图资料；治理状态仅用于提示本人，不影响其编辑值。
 *
 * @param cityCode 城市编码
 * @param districtCode 区县编码，城市级位置为空
 * @param locationLat 纬度
 * @param locationLng 经度
 * @param locationText 位置文本
 * @param locationPrecision 展示精度
 * @param availabilityStatus 可约状态
 * @param foodTags 标签
 * @param message 留言
 * @param visible 用户展示开关
 * @param moderationStatus 后台治理状态
 * @param privacyPolicyVersion 已确认协议版本
 * @param privacyConfirmedAt 协议确认时间
 * @param updatedAt 更新时间
 * @author LJD
 */
public record MyFoodMapProfileResponse(String cityCode, String districtCode,
        BigDecimal locationLat, BigDecimal locationLng, String locationText,
        LocationPrecision locationPrecision, AvailabilityStatus availabilityStatus,
        List<FoodTag> foodTags, String message, boolean visible, ModerationStatus moderationStatus,
        String privacyPolicyVersion, OffsetDateTime privacyConfirmedAt, OffsetDateTime updatedAt) {

    /**
     * 返回尚未创建资料时的稳定表单默认值。
     *
     * @return 空地图资料
     * @author LJD
     */
    public static MyFoodMapProfileResponse empty() {
        return new MyFoodMapProfileResponse(null, null, null, null, null, LocationPrecision.CITY, null,
                List.of(), null, false, ModerationStatus.NORMAL, null, null, null);
    }
}
