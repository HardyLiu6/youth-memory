package com.youthmemory.modules.foodmap.dto;

import java.math.BigDecimal;

/**
 * 启用城市目录响应。
 *
 * @param cityCode 受控城市编码
 * @param cityName 城市名
 * @param provinceName 省份名
 * @param provinceAdcode 省级行政编码
 * @param cityAdcode 市级行政编码
 * @param longitude 城市中心经度
 * @param latitude 城市中心纬度
 * @author LJD
 */
public record CityCatalogResponse(String cityCode, String cityName, String provinceName,
        String provinceAdcode, String cityAdcode, BigDecimal longitude, BigDecimal latitude) {
}
