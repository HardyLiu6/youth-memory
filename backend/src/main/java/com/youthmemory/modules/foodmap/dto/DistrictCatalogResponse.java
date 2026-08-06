package com.youthmemory.modules.foodmap.dto;

/**
 * 启用区县目录响应。
 *
 * @param cityCode 所属城市编码
 * @param cityName 所属城市名称
 * @param districtCode 区县行政编码
 * @param districtName 区县名称
 * @author LJD
 */
public record DistrictCatalogResponse(
        String cityCode, String cityName, String districtCode, String districtName) {
}
