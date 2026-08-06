package com.youthmemory.modules.foodmap.dto;

import com.youthmemory.modules.foodmap.service.AvailabilityStatus;
import com.youthmemory.modules.foodmap.service.FoodTag;
import com.youthmemory.modules.user.dto.UserContactResponse;
import java.math.BigDecimal;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;

/**
 * 经白名单和位置精度过滤的地图成员卡片。
 *
 * @param userId 用户主键
 * @param nickname 昵称
 * @param realName 允许展示时的真实姓名
 * @param avatarAssetId 允许展示时的头像资源主键
 * @param cityCode 受控城市编码
 * @param districtCode 区县或精确位置模式允许展示的受控区县编码
 * @param locationLat 仅精确位置模式允许展示的纬度
 * @param locationLng 仅精确位置模式允许展示的经度
 * @param locationText 区级或精确位置模式允许展示的位置文本
 * @param availabilityStatus 约饭状态
 * @param foodTags 预设标签
 * @param message 用户留言
 * @param contacts 对 ACTIVE 成员公开的脱敏联系方式
 * @param updatedAt 资料更新时间
 * @author LJD
 */
public record FoodMapMemberResponse(UUID userId, String nickname, String realName, UUID avatarAssetId,
        String cityCode, String districtCode, BigDecimal locationLat, BigDecimal locationLng, String locationText,
        AvailabilityStatus availabilityStatus, List<FoodTag> foodTags, String message,
        List<UserContactResponse> contacts, OffsetDateTime updatedAt) {

    /**
     * 使用批量查询得到的脱敏联系方式创建响应副本。
     *
     * @param maskedContacts 不含明文、密文和密钥标识的联系方式
     * @return 带脱敏联系方式的成员卡片
     * @author LJD
     */
    public FoodMapMemberResponse withContacts(List<UserContactResponse> maskedContacts) {
        return new FoodMapMemberResponse(
                userId, nickname, realName, avatarAssetId, cityCode, districtCode, locationLat, locationLng,
                locationText, availabilityStatus, foodTags, message,
                maskedContacts == null ? List.of() : List.copyOf(maskedContacts), updatedAt);
    }
}
