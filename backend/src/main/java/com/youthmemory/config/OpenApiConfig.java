package com.youthmemory.config;

import io.swagger.v3.oas.models.Components;
import io.swagger.v3.oas.models.OpenAPI;
import io.swagger.v3.oas.models.PathItem;
import io.swagger.v3.oas.models.info.Info;
import io.swagger.v3.oas.models.media.ComposedSchema;
import io.swagger.v3.oas.models.media.Content;
import io.swagger.v3.oas.models.media.MediaType;
import io.swagger.v3.oas.models.media.Schema;
import io.swagger.v3.oas.models.responses.ApiResponses;
import io.swagger.v3.oas.models.security.SecurityRequirement;
import io.swagger.v3.oas.models.security.SecurityScheme;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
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
    private static final String API_PREFIX = "/api/v1";
    private static final String ERROR_SCHEMA_REF = "#/components/schemas/ApiResponseVoid";
    private static final Set<String> PUBLIC_OPERATIONS = Set.of(
            key(PathItem.HttpMethod.POST, "/api/v1/auth/login"),
            key(PathItem.HttpMethod.POST, "/api/v1/auth/send-verify-code"),
            key(PathItem.HttpMethod.POST, "/api/v1/auth/register"));
    private static final Set<String> PUBLIC_AUTHORIZATION_FAILURES = Set.of(
            key(PathItem.HttpMethod.POST, "/api/v1/auth/login"));
    private static final Set<String> NOT_FOUND_OPERATIONS = Set.of(
            key(PathItem.HttpMethod.GET, "/api/v1/cities/{cityCode}/districts"),
            key(PathItem.HttpMethod.GET, "/api/v1/food-map/members"),
            key(PathItem.HttpMethod.GET, "/api/v1/food-map/members/{userId}"),
            key(PathItem.HttpMethod.PUT, "/api/v1/food-map/me"),
            key(PathItem.HttpMethod.PATCH, "/api/v1/food-map/me/visibility"),
            key(PathItem.HttpMethod.GET, "/api/v1/media/{id}/access-url"),
            key(PathItem.HttpMethod.GET, "/api/v1/users/me"),
            key(PathItem.HttpMethod.PUT, "/api/v1/users/me"),
            key(PathItem.HttpMethod.POST, "/api/v1/users/me/card-background"),
            key(PathItem.HttpMethod.PUT, "/api/v1/users/me/card-style"),
            key(PathItem.HttpMethod.PUT, "/api/v1/users/me/contacts"),
            key(PathItem.HttpMethod.GET, "/api/v1/users/{userId}"),
            key(PathItem.HttpMethod.POST, "/api/v1/users/{userId}/contacts/reveal"),
            key(PathItem.HttpMethod.GET, "/api/v1/admin/users/{userId}"));
    private static final Set<String> CONFLICT_OPERATIONS = Set.of(
            key(PathItem.HttpMethod.POST, "/api/v1/auth/register"),
            key(PathItem.HttpMethod.PUT, "/api/v1/users/me/card-style"),
            key(PathItem.HttpMethod.PATCH, "/api/v1/admin/users"),
            key(PathItem.HttpMethod.PATCH, "/api/v1/admin/users/{userId}"),
            key(PathItem.HttpMethod.PATCH, "/api/v1/admin/invite-codes"),
            key(PathItem.HttpMethod.PATCH, "/api/v1/admin/invite-codes/{inviteId}"),
            key(PathItem.HttpMethod.PATCH, "/api/v1/admin/media-assets"),
            key(PathItem.HttpMethod.PATCH, "/api/v1/admin/media-assets/{assetId}"),
            key(PathItem.HttpMethod.PATCH, "/api/v1/admin/food-map-profiles"),
            key(PathItem.HttpMethod.PATCH, "/api/v1/admin/food-map-profiles/{profileId}"));
    private static final Set<String> RATE_LIMITED_OPERATIONS = Set.of(
            key(PathItem.HttpMethod.POST, "/api/v1/auth/login"),
            key(PathItem.HttpMethod.POST, "/api/v1/auth/send-verify-code"),
            key(PathItem.HttpMethod.POST, "/api/v1/auth/register"),
            key(PathItem.HttpMethod.POST, "/api/v1/auth/reapply"),
            key(PathItem.HttpMethod.POST, "/api/v1/users/{userId}/contacts/reveal"),
            key(PathItem.HttpMethod.POST, "/api/v1/admin/invite-codes"),
            key(PathItem.HttpMethod.PATCH, "/api/v1/admin/users"),
            key(PathItem.HttpMethod.PATCH, "/api/v1/admin/users/{userId}"),
            key(PathItem.HttpMethod.PATCH, "/api/v1/admin/invite-codes"),
            key(PathItem.HttpMethod.PATCH, "/api/v1/admin/invite-codes/{inviteId}"),
            key(PathItem.HttpMethod.PATCH, "/api/v1/admin/media-assets"),
            key(PathItem.HttpMethod.PATCH, "/api/v1/admin/media-assets/{assetId}"),
            key(PathItem.HttpMethod.PATCH, "/api/v1/admin/food-map-profiles"),
            key(PathItem.HttpMethod.PATCH, "/api/v1/admin/food-map-profiles/{profileId}"));
    private static final Map<String, ErrorResponseDefinition> ERROR_RESPONSES = errorResponses();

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
     * 将 P0 JSON 接口的媒体类型规范为 JSON，并按鉴权、输入和业务状态声明统一失败响应。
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
            registerErrorResponseComponents(openApi);
            openApi.getPaths().entrySet().stream()
                    .filter(entry -> entry.getKey().equals(API_PREFIX)
                            || entry.getKey().startsWith(API_PREFIX + "/"))
                    .forEach(entry -> entry.getValue().readOperationsMap().forEach((method, operation) -> {
                        addFailureResponses(entry.getKey(), method, operation);
                        operation.getResponses().values()
                                .forEach(response -> normalizeJsonContent(response.getContent()));
                    }));
        };
    }

    private static void addFailureResponses(
            String path, PathItem.HttpMethod method, io.swagger.v3.oas.models.Operation operation) {
        String operationKey = key(method, path);
        Set<String> statuses = new TreeSet<>();
        statuses.add("405");
        statuses.add("500");
        if (!PUBLIC_OPERATIONS.contains(operationKey)) {
            statuses.add("401");
            statuses.add("403");
        }
        if (PUBLIC_AUTHORIZATION_FAILURES.contains(operationKey)) {
            statuses.add("401");
            statuses.add("403");
        }
        if (operation.getRequestBody() != null
                || (operation.getParameters() != null && !operation.getParameters().isEmpty())) {
            statuses.add("400");
        }
        if (NOT_FOUND_OPERATIONS.contains(operationKey)) {
            statuses.add("404");
        }
        if (CONFLICT_OPERATIONS.contains(operationKey)) {
            statuses.add("409");
        }
        if (RATE_LIMITED_OPERATIONS.contains(operationKey)) {
            statuses.add("429");
        }
        ApiResponses responses = operation.getResponses();
        statuses.forEach(status -> responses.addApiResponse(
                status,
                new io.swagger.v3.oas.models.responses.ApiResponse()
                        .$ref("#/components/responses/" + ERROR_RESPONSES.get(status).componentName())));
    }

    private static void registerErrorResponseComponents(OpenAPI openApi) {
        ERROR_RESPONSES.forEach((status, definition) -> openApi.getComponents().addResponses(
                definition.componentName(),
                new io.swagger.v3.oas.models.responses.ApiResponse()
                        .description(definition.description())
                        .content(new Content().addMediaType(
                                "application/json",
                                new MediaType().schema(new Schema<>().$ref(ERROR_SCHEMA_REF))))));
    }

    private static Map<String, ErrorResponseDefinition> errorResponses() {
        Map<String, ErrorResponseDefinition> responses = new LinkedHashMap<>();
        responses.put("400", new ErrorResponseDefinition("BadRequest", "请求参数错误"));
        responses.put("401", new ErrorResponseDefinition("Unauthorized", "未登录、令牌无效或认证失败"));
        responses.put("403", new ErrorResponseDefinition("Forbidden", "无访问权限或账号不可用"));
        responses.put("404", new ErrorResponseDefinition("NotFound", "资源不存在"));
        responses.put("405", new ErrorResponseDefinition("MethodNotAllowed", "请求方法不支持"));
        responses.put("409", new ErrorResponseDefinition("Conflict", "资源状态冲突"));
        responses.put("429", new ErrorResponseDefinition("TooManyRequests", "请求过于频繁"));
        responses.put("500", new ErrorResponseDefinition("InternalError", "系统内部错误"));
        return Map.copyOf(responses);
    }

    private static String key(PathItem.HttpMethod method, String path) {
        return method.name() + " " + path;
    }

    private static void markEnvelopeDataNullable(OpenAPI openApi) {
        if (openApi.getComponents() == null || openApi.getComponents().getSchemas() == null) {
            return;
        }
        openApi.getComponents().getSchemas().entrySet().stream()
                .filter(entry -> entry.getKey().startsWith("ApiResponse"))
                .map(entry -> (Schema<?>) entry.getValue())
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

    private record ErrorResponseDefinition(String componentName, String description) {
    }
}
