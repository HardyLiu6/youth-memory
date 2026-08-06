package com.youthmemory.modules.foodmap.dto;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.youthmemory.modules.foodmap.service.AvailabilityStatus;
import com.youthmemory.modules.foodmap.service.FoodTag;
import com.youthmemory.modules.foodmap.service.LocationPrecision;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.util.List;

/**
 * 完整更新当前用户蹭饭地图资料的请求。
 *
 * @param cityCode 受控城市编码
 * @param districtCode 受控区县编码，城市级位置会忽略
 * @param locationLat 区级或精确位置纬度
 * @param locationLng 区级或精确位置经度
 * @param markerLabel 精确标记点名称，服务端会去除首尾空白
 * @param locationPrecision 位置展示精度，省略时按城市级处理
 * @param availabilityStatus 可约状态
 * @param foodTags 预设标签，最多五个且不可重复
 * @param message 公开留言
 * @param visible 是否主动加入地图展示
 * @param privacyPolicyVersion 本次确认的隐私协议版本
 * @author LJD
 */
@JsonIgnoreProperties("locationText")
public record UpdateFoodMapProfileRequest(
        @NotBlank String cityCode,
        String districtCode,
        BigDecimal locationLat,
        BigDecimal locationLng,
        @Size(max = 80) String markerLabel,
        LocationPrecision locationPrecision,
        @NotNull AvailabilityStatus availabilityStatus,
        @Size(max = 5) List<FoodTag> foodTags,
        @Size(max = 120) String message,
        boolean visible,
        String privacyPolicyVersion) {

    /**
     * 规范化可空集合、标记名称和默认位置精度。
     *
     * @author LJD
     */
    public UpdateFoodMapProfileRequest {
        locationPrecision = locationPrecision == null ? LocationPrecision.CITY : locationPrecision;
        markerLabel = markerLabel == null ? null : markerLabel.strip();
        foodTags = foodTags == null ? List.of() : List.copyOf(foodTags);
    }
}
