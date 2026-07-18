package com.youthmemory.config;

import io.swagger.v3.oas.models.Components;
import io.swagger.v3.oas.models.OpenAPI;
import io.swagger.v3.oas.models.PathItem;
import io.swagger.v3.oas.models.info.Info;
import io.swagger.v3.oas.models.media.ComposedSchema;
import io.swagger.v3.oas.models.media.Content;
import io.swagger.v3.oas.models.media.Schema;
import io.swagger.v3.oas.models.security.SecurityRequirement;
import io.swagger.v3.oas.models.security.SecurityScheme;
import java.util.List;
import java.util.Map;
import org.springdoc.core.customizers.OpenApiCustomizer;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * P0 OpenAPI 基线配置，声明 JWT Bearer 鉴权并标记公开准入端点。
 *
 * @author LJD
 */
@Configuration
public class OpenApiConfig {

    static final String BEARER_AUTH = "bearerAuth";

    /**
     * 创建应用 OpenAPI 元数据和全局 Bearer 鉴权要求。
     *
     * @return OpenAPI 基线模型
     * @author LJD
     */
    @Bean
    public OpenAPI youthMemoryOpenApi() {
        SecurityScheme bearer = new SecurityScheme()
                .type(SecurityScheme.Type.HTTP)
                .scheme("bearer")
                .bearerFormat("JWT");
        return new OpenAPI()
                .info(new Info().title("青春档案馆 API").version("v1"))
                .components(new Components().addSecuritySchemes(BEARER_AUTH, bearer))
                .addSecurityItem(new SecurityRequirement().addList(BEARER_AUTH));
    }

    /**
     * 为无需令牌的注册准入端点显式清空继承的全局安全要求。
     *
     * @return OpenAPI 文档后处理器
     * @author LJD
     */
    @Bean
    public OpenApiCustomizer publicAdmissionSecurityCustomizer() {
        return openApi -> {
            clearSecurity(openApi, "/api/v1/auth/login", PathItem.HttpMethod.POST);
            clearSecurity(openApi, "/api/v1/auth/send-verify-code", PathItem.HttpMethod.POST);
            clearSecurity(openApi, "/api/v1/auth/register", PathItem.HttpMethod.POST);
        };
    }

    /**
     * 将 P0 JSON 接口的 Spring MVC 通配响应媒体类型规范为机器可读的 JSON 类型。
     *
     * @return P0 响应媒体类型后处理器
     * @author LJD
     */
    @Bean
    public OpenApiCustomizer p0JsonResponseCustomizer() {
        return openApi -> {
            markEnvelopeDataNullable(openApi);
            if (openApi.getPaths() == null) {
                return;
            }
            openApi.getPaths().entrySet().stream()
                    .filter(entry -> entry.getKey().startsWith("/api/v1"))
                    .flatMap(entry -> entry.getValue().readOperations().stream())
                    .flatMap(operation -> operation.getResponses().values().stream())
                    .forEach(response -> normalizeJsonContent(response.getContent()));
        };
    }

    private static void markEnvelopeDataNullable(OpenAPI openApi) {
        if (openApi.getComponents() == null || openApi.getComponents().getSchemas() == null) {
            return;
        }
        openApi.getComponents().getSchemas().entrySet().stream()
                .filter(entry -> entry.getKey().startsWith("ApiResponse"))
                .map(Map.Entry::getValue)
                .filter(schema -> schema.getProperties() != null && schema.getProperties().containsKey("data"))
                .forEach(schema -> {
                    Schema<?> data = (Schema<?>) schema.getProperties().get("data");
                    ComposedSchema nullableData = new ComposedSchema();
                    nullableData.addAnyOfItem(data);
                    nullableData.addAnyOfItem(new Schema<>().typesItem("null"));
                    schema.getProperties().put("data", nullableData);
                });
    }

    private static void clearSecurity(OpenAPI openApi, String path, PathItem.HttpMethod method) {
        if (openApi.getPaths() == null || openApi.getPaths().get(path) == null) {
            return;
        }
        var operation = openApi.getPaths().get(path).readOperationsMap().get(method);
        if (operation != null) {
            operation.setSecurity(List.of());
        }
    }

    private static void normalizeJsonContent(Content content) {
        if (content == null || content.containsKey("application/json") || !content.containsKey("*/*")) {
            return;
        }
        content.addMediaType("application/json", content.remove("*/*"));
    }
}
