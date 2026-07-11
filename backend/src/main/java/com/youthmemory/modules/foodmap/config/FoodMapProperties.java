package com.youthmemory.modules.foodmap.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * 蹭饭地图隐私协议配置。
 *
 * @param privacyPolicyVersion 当前隐私协议版本
 * @param privacyPolicyText 当前隐私提示文案
 * @author LJD
 */
@ConfigurationProperties(prefix = "app.food-map")
public record FoodMapProperties(String privacyPolicyVersion, String privacyPolicyText) {

    private static final String DEFAULT_VERSION = "2026-07-v1";
    private static final String DEFAULT_TEXT =
            "加入蹭饭地图后，已验证同学可以看到你选择的城市、约饭状态和你主动公开的资料。"
                    + "系统不会持续获取实时定位，默认不会展示精确地址。你可以随时关闭地图展示。";

    /**
     * 规范化配置并提供稳定默认值。
     *
     * @author LJD
     */
    public FoodMapProperties {
        privacyPolicyVersion = privacyPolicyVersion == null || privacyPolicyVersion.isBlank()
                ? DEFAULT_VERSION : privacyPolicyVersion.trim();
        privacyPolicyText = privacyPolicyText == null || privacyPolicyText.isBlank()
                ? DEFAULT_TEXT : privacyPolicyText.trim();
    }
}
