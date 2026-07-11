package com.youthmemory.modules.foodmap.dto;

import com.youthmemory.modules.foodmap.service.AvailabilityStatus;
import com.youthmemory.modules.foodmap.service.FoodTag;
import java.util.List;

/** 蹭饭地图受控选项与当前隐私协议。 @author LJD */
public record FoodMapOptionsResponse(List<AvailabilityStatus> availabilityStatuses,
        List<FoodTag> foodTags, String privacyPolicyVersion, String privacyPolicyText) {
}
