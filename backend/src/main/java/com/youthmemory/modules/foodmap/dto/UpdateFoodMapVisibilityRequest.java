package com.youthmemory.modules.foodmap.dto;

import jakarta.validation.constraints.NotNull;

/**
 * 仅更新当前用户地图展示意愿的请求。
 *
 * @param visible 是否展示；专用端点仅允许关闭，开启仍需完整资料与隐私确认
 * @author LJD
 */
public record UpdateFoodMapVisibilityRequest(@NotNull Boolean visible) {
}
