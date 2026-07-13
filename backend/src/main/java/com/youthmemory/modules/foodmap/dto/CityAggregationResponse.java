package com.youthmemory.modules.foodmap.dto;

import java.math.BigDecimal;

/** 城市级地图聚合响应，不包含区级或精确位置统计。 @author LJD */
public record CityAggregationResponse(String cityCode, String cityName, String provinceName,
        String provinceAdcode, String cityAdcode, BigDecimal longitude, BigDecimal latitude,
        long visibleMemberCount, long openToMeetCount, long coffeeCount) {
}
