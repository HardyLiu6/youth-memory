package com.youthmemory.contract;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.stream.Collectors;
import java.util.stream.StreamSupport;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.web.servlet.MockMvc;

/**
 * P0 OpenAPI 契约门禁，确保机器可读文档与真实控制器、隐私字段边界保持一致。
 *
 * @author LJD
 */
@SpringBootTest
@AutoConfigureMockMvc
@SuppressWarnings("null") // JDT cannot infer non-null contracts across MockMvc matchers.
class P0OpenApiContractIntegrationTest {

    private static final Set<String> HTTP_METHODS = Set.of("get", "post", "put", "patch", "delete");
    private static final Set<OperationKey> PUBLIC_OPERATIONS = Set.of(
            new OperationKey("POST", "/api/v1/auth/login"),
            new OperationKey("POST", "/api/v1/auth/send-verify-code"),
            new OperationKey("POST", "/api/v1/auth/register"));
    private static final Map<String, String> FAILURE_RESPONSE_REFS = Map.of(
            "400", "#/components/responses/BadRequest",
            "401", "#/components/responses/Unauthorized",
            "403", "#/components/responses/Forbidden",
            "404", "#/components/responses/NotFound",
            "405", "#/components/responses/MethodNotAllowed",
            "409", "#/components/responses/Conflict",
            "429", "#/components/responses/TooManyRequests",
            "500", "#/components/responses/InternalError");
    private static final ObjectMapper JSON = new ObjectMapper();

    private static JsonNode manifest;

    @Autowired
    private MockMvc mockMvc;

    /**
     * 读取仓库根目录的 P0 接口清单。
     *
     * @throws Exception 清单不存在或不是合法 JSON 时抛出
     * @author LJD
     */
    @BeforeAll
    static void loadManifest() throws Exception {
        Path path = Path.of("..", "config", "p0-api-contracts.json");
        assertThat(Files.isRegularFile(path))
                .as("P0 API manifest must exist at %s", path.toAbsolutePath())
                .isTrue();
        manifest = JSON.readTree(path.toFile());
    }

    /**
     * 清单必须完整覆盖真实 P0 Controller，且兼容 collection PATCH 不混入 canonical 分母。
     *
     * @throws Exception 无法读取 OpenAPI 时抛出
     * @author LJD
     */
    @Test
    void manifestExactlyMatchesDocumentedP0Operations() throws Exception {
        JsonNode api = apiDocs();
        Set<OperationKey> canonical = manifestOperations("canonicalOperations");
        Set<OperationKey> compatibility = manifestOperations("compatibilityOperations");
        Set<OperationKey> documented = documentedP0Operations(api);

        assertThat(canonical).hasSize(manifest.path("counts").path("canonical").asInt());
        assertThat(compatibility).hasSize(4)
                .hasSize(manifest.path("counts").path("compatibility").asInt())
                .allSatisfy(operation -> {
                    assertThat(operation.method()).isEqualTo("PATCH");
                    assertThat(operation.path()).doesNotContain("{");
                });
        assertThat(canonical).doesNotContainAnyElementsOf(compatibility);

        Set<OperationKey> expected = new LinkedHashSet<>(canonical);
        expected.addAll(compatibility);
        assertThat(documented).containsExactlyInAnyOrderElementsOf(expected);
    }

    /**
     * 所有 P0 操作使用数字业务码统一响应体，且固定 envelope / 分页字段均声明为 required。
     *
     * @throws Exception 无法读取 OpenAPI 时抛出
     * @author LJD
     */
    @Test
    void documentsNumericEnvelopeAndPaginationContracts() throws Exception {
        JsonNode api = apiDocs();

        for (OperationKey operation : documentedP0Operations(api)) {
            JsonNode responseSchema = api.at("/paths/" + pointer(operation.path()) + "/"
                    + operation.method().toLowerCase(Locale.ROOT)
                    + "/responses/200/content/application~1json/schema");
            JsonNode envelope = resolveSchema(api, responseSchema);
            assertUniformEnvelope(envelope, operation.method() + " " + operation.path() + " success response");
        }

        List<Map.Entry<String, JsonNode>> pageSchemas = schemas(api)
                .filter(entry -> entry.getKey().startsWith("PageResponse"))
                .toList();
        assertThat(pageSchemas).hasSizeGreaterThanOrEqualTo(7);
        pageSchemas.forEach(entry -> {
            JsonNode properties = entry.getValue().path("properties");
            assertThat(fieldNames(properties)).as(entry.getKey())
                    .containsExactlyInAnyOrder("items", "page", "pageSize", "total");
            assertThat(properties.at("/items/type").asText()).isEqualTo("array");
            assertThat(properties.at("/page/type").asText()).isEqualTo("integer");
            assertThat(properties.at("/pageSize/type").asText()).isEqualTo("integer");
            assertThat(properties.at("/total/type").asText()).isEqualTo("integer");
            assertThat(textValues(entry.getValue().path("required"))).as(entry.getKey())
                    .containsExactlyInAnyOrder("items", "page", "pageSize", "total");
        });
    }

    /**
     * 清单中的每个 P0 操作必须同时声明成功响应和适用失败响应，失败响应统一引用空数据 envelope。
     *
     * @throws Exception 无法读取 OpenAPI 时抛出
     * @author LJD
     */
    @Test
    void documentsManifestFailureResponsesWithUniformEnvelope() throws Exception {
        JsonNode api = apiDocs();
        Set<String> coveredFailureStatuses = new TreeSet<>();

        for (JsonNode entry : manifestOperationEntries()) {
            OperationKey operation = new OperationKey(entry.path("method").asText(), entry.path("path").asText());
            Set<String> expectedFailures = textValues(entry.path("failureResponses"));
            assertThat(expectedFailures)
                    .as("%s %s manifest failure responses", operation.method(), operation.path())
                    .isNotEmpty()
                    .allMatch(statusCode -> statusCode.matches("[45]\\d\\d"));
            coveredFailureStatuses.addAll(expectedFailures);

            JsonNode responses = api.at("/paths/" + pointer(operation.path()) + "/"
                    + operation.method().toLowerCase(Locale.ROOT) + "/responses");
            assertThat(responses.has("200"))
                    .as("%s %s success response", operation.method(), operation.path())
                    .isTrue();
            Set<String> documentedFailures = fieldNames(responses).stream()
                    .filter(statusCode -> statusCode.matches("[45]\\d\\d"))
                    .collect(Collectors.toCollection(LinkedHashSet::new));
            assertThat(documentedFailures)
                    .as("%s %s documented failure responses", operation.method(), operation.path())
                    .containsExactlyInAnyOrderElementsOf(expectedFailures);

            for (String statusCode : expectedFailures) {
                JsonNode response = resolveReference(api, responses.path(statusCode));
                JsonNode schema = response.at("/content/application~1json/schema");
                assertThat(schema.path("$ref").asText())
                        .as("%s %s response %s schema", operation.method(), operation.path(), statusCode)
                        .isEqualTo("#/components/schemas/ApiResponseVoid");
                assertUniformEnvelope(
                        resolveSchema(api, schema),
                        operation.method() + " " + operation.path() + " response " + statusCode);
            }
        }

        assertThat(coveredFailureStatuses)
                .as("P0 public error status categories")
                .containsExactly("400", "401", "403", "404", "405", "409", "429", "500");
    }

    /**
     * 每个失败状态必须引用其专属响应组件，不能借用结构相同的其他状态组件。
     *
     * @throws Exception 无法读取 OpenAPI 时抛出
     * @author LJD
     */
    @Test
    void documentsStatusSpecificFailureResponseReferences() throws Exception {
        JsonNode api = apiDocs();

        assertThat(FAILURE_RESPONSE_REFS.keySet())
                .containsExactlyInAnyOrder("400", "401", "403", "404", "405", "409", "429", "500");
        for (JsonNode entry : manifestOperationEntries()) {
            OperationKey operation = new OperationKey(entry.path("method").asText(), entry.path("path").asText());
            JsonNode responses = api.at("/paths/" + pointer(operation.path()) + "/"
                    + operation.method().toLowerCase(Locale.ROOT) + "/responses");

            for (String statusCode : textValues(entry.path("failureResponses"))) {
                assertThat(responses.path(statusCode).path("$ref").asText())
                        .as("%s %s response %s component", operation.method(), operation.path(), statusCode)
                        .isEqualTo(FAILURE_RESPONSE_REFS.get(statusCode));
            }
        }
    }

    /**
     * 文档必须精确公开 P0 枚举、multipart 文件字段和 Bearer 鉴权边界。
     *
     * @throws Exception 无法读取 OpenAPI 时抛出
     * @author LJD
     */
    @Test
    void documentsEnumsMultipartAndBearerSecurity() throws Exception {
        JsonNode api = apiDocs();

        assertQueryParameterEnum(api, "/api/v1/media", "post", "purpose", "AVATAR", "SITE_IMAGE");
        assertRequestPropertyEnum(api, "/api/v1/users/me/contacts", "put", "contacts[].type",
                "WECHAT", "QQ", "PHONE", "EMAIL", "WEIBO",
                "XIAOHONGSHU", "DOUYIN", "OTHER");
        assertRequestPropertyEnum(api, "/api/v1/food-map/me", "put", "availabilityStatus",
                "OPEN_TO_MEET", "LIMITED_AVAILABILITY", "PASSING_BY");
        assertRequestPropertyEnum(api, "/api/v1/food-map/me", "put", "locationPrecision",
                "CITY", "DISTRICT", "PRECISE");
        assertResponsePropertyEnum(api, "/api/v1/admin/food-map-profiles", "get",
                "data.items[].moderationStatus", "NORMAL", "HIDDEN");
        assertRequestPropertyEnum(api, "/api/v1/food-map/me", "put", "foodTags[]",
                "COFFEE", "MILK_TEA", "HOT_POT", "BBQ", "CANTEEN_MEMORY",
                "CITY_WALK", "WEEKEND_MEAL", "OTHER");

        assertSchemaFields(api, "UpdateFoodMapProfileRequest", "cityCode", "districtCode", "locationLat",
                "locationLng", "markerLabel", "locationPrecision", "availabilityStatus", "foodTags",
                "message", "visible", "privacyPolicyVersion");
        assertThat(api.at("/paths/~1api~1v1~1cities~1{cityCode}~1districts/get").isObject()).isTrue();

        assertMultipartFile(api, "/api/v1/media", true);
        assertMultipartFile(api, "/api/v1/users/me/avatar", false);
        assertMultipartFile(api, "/api/v1/users/me/card-background", false);

        JsonNode bearer = api.at("/components/securitySchemes/bearerAuth");
        assertThat(bearer.path("type").asText()).isEqualTo("http");
        assertThat(bearer.path("scheme").asText()).isEqualTo("bearer");
        assertThat(bearer.path("bearerFormat").asText()).isEqualTo("JWT");

        for (OperationKey operation : documentedP0Operations(api)) {
            JsonNode operationNode = api.at("/paths/" + pointer(operation.path()) + "/"
                    + operation.method().toLowerCase(Locale.ROOT));
            JsonNode effectiveSecurity = operationNode.has("security")
                    ? operationNode.path("security") : api.path("security");
            if (PUBLIC_OPERATIONS.contains(operation)) {
                assertThat(effectiveSecurity.isArray() && effectiveSecurity.isEmpty())
                        .as("%s %s must be explicitly public", operation.method(), operation.path())
                        .isTrue();
            } else {
                assertThat(containsBearerSecurity(effectiveSecurity))
                        .as("%s %s must require bearerAuth", operation.method(), operation.path())
                        .isTrue();
            }
        }
    }

    /**
     * 按调用上下文锁定响应 DTO 字段：合法 token 和短时 URL 只出现在专属响应，不扩散到目录响应。
     *
     * @throws Exception 无法读取 OpenAPI 时抛出
     * @author LJD
     */
    @Test
    void documentsContextSpecificResponseWhitelists() throws Exception {
        JsonNode api = apiDocs();

        assertSchemaFields(api, "LoginResponse", "accessToken", "expiresAt");
        assertSchemaFields(api, "MediaAccessUrlResponse", "url", "expiresInSeconds");
        assertSchemaFields(api, "CurrentAccountResponse", "userId", "role", "accountStatus",
                "rejectionReason", "capabilities");
        assertSchemaFields(api, "DirectoryUserResponse", "userId", "nickname", "realName", "className",
                "major", "graduationYear", "currentCityCode", "currentStatus", "bio", "avatarAssetId",
                "contacts");
        assertSchemaFields(api, "PublicUserProfileResponse", "userId", "nickname", "realName", "className",
                "major", "graduationYear", "currentCityCode", "currentStatus", "bio", "avatarAssetId",
                "contacts", "cardStyle");
        assertSchemaFields(api, "MyProfileResponse", "nickname", "realName", "className", "major",
                "graduationYear", "currentCityCode", "currentStatus", "bio", "directoryVisible",
                "showRealName", "showAvatar", "avatarAssetId", "contacts", "cardStyle");
        assertSchemaFields(api, "CardStyleResponse", "background", "backgroundAssetId", "accent", "avatarShape",
                "showAvatar", "showRealNameBadge", "showBio", "showCity", "showGraduationYear", "showClassName",
                "showCurrentStatus");
        assertSchemaFields(api, "AdminAuditLogResponse", "id", "actorId", "actorIp", "targetType",
                "targetId", "action", "reasonSummary", "createdAt");
        assertSchemaFields(api, "MediaUploadResponse", "id", "purpose", "contentType", "sizeBytes",
                "width", "height");
        assertSchemaFields(api, "MediaGovernanceAssetResponse", "id", "ownerId", "purpose", "status",
                "contentType", "sizeBytes", "width", "height", "createdAt", "updatedAt");
        assertSchemaFields(api, "AdminInviteCodeCreateResponse", "id", "plaintext", "maxUses", "expiresAt",
                "createdAt");
        assertSchemaFields(api, "AdminInviteCodeResponse", "id", "maxUses", "usedCount", "expiresAt",
                "disabled", "disabledAt", "note", "createdAt");
        assertSchemaFields(api, "ContactRevealResponse", "contactType", "value", "displaySeconds");
        assertSchemaFields(api, "UserContactResponse", "type", "maskedValue", "visibleToActiveUsers");
        assertSchemaFields(api, "MemberActivity", "id", "activityType", "actorDisplayName", "cityName",
                "availabilityStatus", "createdAt");
        assertSchemaFields(api, "FoodMapMemberResponse", "userId", "nickname", "realName", "avatarAssetId",
                "cityCode", "districtCode", "locationLat", "locationLng", "locationText", "availabilityStatus",
                "foodTags", "message", "contacts", "updatedAt");
        assertSchemaFields(api, "PublicFoodMapProfileResponse", "userId", "nickname", "avatarAssetId", "cityCode",
                "districtCode", "locationPrecision", "locationLat", "locationLng", "locationText",
                "availabilityStatus", "foodTags", "message", "updatedAt");
        assertResponsePropertyEnum(api, "/api/v1/food-map/members/{userId}", "get",
                "data.locationPrecision", "CITY", "DISTRICT", "PRECISE");
        assertSchemaFields(api, "MyFoodMapProfileResponse", "cityCode", "districtCode", "locationLat", "locationLng",
                "locationText", "locationPrecision", "availabilityStatus", "foodTags", "message", "visible",
                "moderationStatus", "privacyPolicyVersion", "privacyConfirmedAt", "updatedAt");
        assertSchemaFields(api, "DistrictCatalogResponse", "cityCode", "cityName", "districtCode", "districtName");
        assertSchemaFields(api, "AdminUserResponse", "userId", "realName", "nickname", "emailMasked", "role",
                "accountStatus", "graduationYear", "className", "major", "rejectionReason", "createdAt",
                "updatedAt");
        assertSchemaFields(api, "FoodMapGovernanceProfileResponse", "profileId", "userId", "nickname",
                "cityCode", "cityName", "availabilityStatus", "message", "visible", "moderationStatus",
                "hiddenAt", "updatedAt");
        assertArrayPropertyReference(api, "DirectoryUserResponse", "contacts", "UserContactResponse");
        assertArrayPropertyReference(api, "PublicUserProfileResponse", "contacts", "UserContactResponse");
        assertArrayPropertyReference(api, "MyProfileResponse", "contacts", "UserContactResponse");
        assertArrayPropertyReference(api, "FoodMapMemberResponse", "contacts", "UserContactResponse");
        assertPropertyReference(api, "PublicUserProfileResponse", "cardStyle", "CardStyleResponse");
        assertPropertyReference(api, "MyProfileResponse", "cardStyle", "CardStyleResponse");

        Set<String> forbiddenDirectoryFields = Set.of(
                "email", "password", "passwordHash", "accessToken", "url", "objectKey", "inviteCode",
                "emailVerifyCode", "contactValue");
        assertThat(fieldNames(api.at("/components/schemas/DirectoryUserResponse/properties")))
                .doesNotContainAnyElementsOf(forbiddenDirectoryFields);

        assertSensitiveResponseFieldOwners(api, "accessToken", "LoginResponse");
        assertSensitiveResponseFieldOwners(api, "url", "MediaAccessUrlResponse");
        assertSensitiveResponseFieldOwners(api, "plaintext", "AdminInviteCodeCreateResponse");
        assertSensitiveResponseFieldOwners(api, "value", "ContactRevealResponse");
    }

    /**
     * 导出本次测试上下文实际生成的 OpenAPI JSON，供独立 Node 门禁复核。
     *
     * @throws Exception 无法读取或写入 OpenAPI 时抛出
     * @author LJD
     */
    @Test
    void exportsGeneratedOpenApiForStandaloneVerifier() throws Exception {
        Path output = Path.of("target", "p0-openapi.json");
        Files.writeString(
                output,
                apiDocsText(),
                StandardOpenOption.CREATE,
                StandardOpenOption.TRUNCATE_EXISTING,
                StandardOpenOption.WRITE);
        assertThat(Files.size(output)).isGreaterThan(0);
    }

    /**
     * Swagger UI 必须解析到 POM 固定的 WebJar，避免安全升级后静态资源路径仍指向旧版本。
     *
     * @throws Exception 无法读取 Swagger UI 静态资源时抛出
     * @author LJD
     */
    @Test
    void servesSwaggerUiAssetsAndOpenApiFromPatchedWebjar() throws Exception {
        mockMvc.perform(get("/swagger-ui/index.html"))
                .andExpect(status().isOk())
                .andExpect(content().string(org.hamcrest.Matchers.containsString("Swagger UI")));
        mockMvc.perform(get("/swagger-ui/swagger-ui-bundle.js"))
                .andExpect(status().isOk())
                .andExpect(content().string(org.hamcrest.Matchers.containsString("SwaggerUIBundle")));
        mockMvc.perform(get("/swagger-ui/swagger-ui.css"))
                .andExpect(status().isOk())
                .andExpect(content().string(org.hamcrest.Matchers.containsString(".swagger-ui")));
        mockMvc.perform(get("/v3/api-docs"))
                .andExpect(status().isOk())
                .andExpect(content().string(org.hamcrest.Matchers.containsString("\"openapi\"")));
    }

    private JsonNode apiDocs() throws Exception {
        return JSON.readTree(apiDocsText());
    }

    private String apiDocsText() throws Exception {
        return mockMvc.perform(get("/v3/api-docs"))
                .andExpect(status().isOk())
                .andReturn()
                .getResponse()
                .getContentAsString();
    }

    private static Set<OperationKey> manifestOperations(String property) {
        Set<OperationKey> operations = new LinkedHashSet<>();
        manifest.path(property).forEach(node -> operations.add(new OperationKey(
                node.path("method").asText(), node.path("path").asText())));
        return operations;
    }

    private static List<JsonNode> manifestOperationEntries() {
        ArrayList<JsonNode> entries = new ArrayList<>();
        manifest.path("canonicalOperations").forEach(entries::add);
        manifest.path("compatibilityOperations").forEach(entries::add);
        return List.copyOf(entries);
    }

    private static Set<OperationKey> documentedP0Operations(JsonNode api) {
        Set<OperationKey> operations = new LinkedHashSet<>();
        api.path("paths").properties().forEach(path -> {
            if (path.getKey().startsWith(manifest.path("basePath").asText())) {
                path.getValue().fieldNames().forEachRemaining(method -> {
                    if (HTTP_METHODS.contains(method)) {
                        operations.add(new OperationKey(method.toUpperCase(Locale.ROOT), path.getKey()));
                    }
                });
            }
        });
        return operations;
    }

    private static JsonNode resolveSchema(JsonNode api, JsonNode schema) {
        String ref = schema.path("$ref").asText();
        if (!ref.isBlank()) {
            return api.at(ref.substring(1));
        }
        for (String composition : List.of("allOf", "oneOf", "anyOf")) {
            for (JsonNode child : schema.path(composition)) {
                if (!schemaAllowsNullOnly(child)) {
                    return resolveSchema(api, child);
                }
            }
        }
        return schema;
    }

    private static JsonNode resolveReference(JsonNode api, JsonNode node) {
        String ref = node.path("$ref").asText();
        return ref.isBlank() ? node : api.at(ref.substring(1));
    }

    private static void assertUniformEnvelope(JsonNode envelope, String description) {
        assertThat(fieldNames(envelope.path("properties"))).as(description)
                .containsExactlyInAnyOrder("code", "message", "data", "timestamp");
        assertThat(envelope.at("/properties/code/type").asText()).as(description).isEqualTo("integer");
        assertThat(envelope.at("/properties/timestamp/type").asText()).as(description).isEqualTo("string");
        assertThat(textValues(envelope.path("required"))).as(description)
                .containsExactlyInAnyOrder("code", "message", "data", "timestamp");
        assertThat(schemaAllowsNull(envelope.at("/properties/data"))).as(description).isTrue();
    }

    private static boolean schemaAllowsNull(JsonNode schema) {
        if (schema.path("nullable").asBoolean() || schema.path("type").asText().equals("null")) {
            return true;
        }
        if (schema.path("type").isArray() && textValues(schema.path("type")).contains("null")) {
            return true;
        }
        for (String composition : List.of("allOf", "oneOf", "anyOf")) {
            if (StreamSupport.stream(schema.path(composition).spliterator(), false)
                    .anyMatch(P0OpenApiContractIntegrationTest::schemaAllowsNull)) {
                return true;
            }
        }
        return false;
    }

    private static boolean schemaAllowsNullOnly(JsonNode schema) {
        return schemaAllowsNull(schema) && !schema.has("$ref") && !schema.has("properties")
                && !schema.has("items");
    }

    private static java.util.stream.Stream<Map.Entry<String, JsonNode>> schemas(JsonNode api) {
        return api.at("/components/schemas").properties().stream();
    }

    private static Set<String> fieldNames(JsonNode node) {
        Set<String> fields = new LinkedHashSet<>();
        node.fieldNames().forEachRemaining(fields::add);
        return fields;
    }

    private static Set<String> textValues(JsonNode array) {
        Set<String> values = new LinkedHashSet<>();
        array.forEach(node -> values.add(node.asText()));
        return values;
    }

    private static void assertQueryParameterEnum(
            JsonNode api, String path, String method, String parameterName, String... expected) {
        JsonNode parameters = api.at("/paths/" + pointer(path) + "/" + method + "/parameters");
        JsonNode parameter = StreamSupport.stream(parameters.spliterator(), false)
                .filter(node -> node.path("name").asText().equals(parameterName))
                .findFirst()
                .orElseThrow();
        assertThat(parameter.path("in").asText()).isEqualTo("query");
        assertThat(textValues(parameter.at("/schema/enum")))
                .containsExactlyInAnyOrder(expected);
    }

    private static void assertRequestPropertyEnum(
            JsonNode api, String path, String method, String propertyPath, String... expected) {
        JsonNode schema = api.at("/paths/" + pointer(path) + "/" + method
                + "/requestBody/content/application~1json/schema");
        assertThat(textValues(schemaAtPropertyPath(api, schema, propertyPath).path("enum")))
                .as("%s %s request property %s", method, path, propertyPath)
                .containsExactlyInAnyOrder(expected);
    }

    private static void assertResponsePropertyEnum(
            JsonNode api, String path, String method, String propertyPath, String... expected) {
        JsonNode schema = api.at("/paths/" + pointer(path) + "/" + method
                + "/responses/200/content/application~1json/schema");
        assertThat(textValues(schemaAtPropertyPath(api, schema, propertyPath).path("enum")))
                .as("%s %s response property %s", method, path, propertyPath)
                .containsExactlyInAnyOrder(expected);
    }

    private static JsonNode schemaAtPropertyPath(JsonNode api, JsonNode initialSchema, String propertyPath) {
        JsonNode schema = resolveSchema(api, initialSchema);
        for (String segment : propertyPath.split("\\.")) {
            boolean array = segment.endsWith("[]");
            String property = array ? segment.substring(0, segment.length() - 2) : segment;
            schema = resolveSchema(api, schema.at("/properties/" + property));
            if (array) {
                schema = resolveSchema(api, schema.path("items"));
            }
        }
        return schema;
    }

    private static void assertMultipartFile(JsonNode api, String path, boolean expectsPurpose) {
        JsonNode schema = api.at("/paths/" + pointer(path)
                + "/post/requestBody/content/multipart~1form-data/schema");
        JsonNode resolved = resolveSchema(api, schema);
        assertThat(resolved.at("/properties/file/type").asText()).isEqualTo("string");
        assertThat(resolved.at("/properties/file/format").asText()).isEqualTo("binary");
        assertThat(resolved.path("required")).anySatisfy(node -> assertThat(node.asText()).isEqualTo("file"));
        JsonNode parameters = api.at("/paths/" + pointer(path) + "/post/parameters");
        List<JsonNode> purposeParameters = StreamSupport.stream(parameters.spliterator(), false)
                .filter(parameter -> parameter.path("name").asText().equals("purpose"))
                .toList();
        if (!expectsPurpose) {
            assertThat(purposeParameters).as("%s must not declare a purpose parameter", path).isEmpty();
            return;
        }
        assertThat(purposeParameters).as("%s purpose parameter", path).singleElement().satisfies(parameter -> {
            assertThat(parameter.path("in").asText()).isEqualTo("query");
            assertThat(parameter.path("required").asBoolean()).isTrue();
            assertThat(textValues(parameter.at("/schema/enum")))
                    .containsExactlyInAnyOrder("AVATAR", "SITE_IMAGE");
        });
    }

    private static boolean containsBearerSecurity(JsonNode security) {
        if (!security.isArray()) {
            return false;
        }
        return StreamSupport.stream(security.spliterator(), false)
                .anyMatch(item -> item.has("bearerAuth"));
    }

    private static void assertSchemaFields(JsonNode api, String schemaName, String... expected) {
        JsonNode properties = api.at("/components/schemas/" + schemaName + "/properties");
        assertThat(properties.isObject()).as("schema %s", schemaName).isTrue();
        assertThat(fieldNames(properties)).as("schema %s", schemaName)
                .containsExactlyInAnyOrder(expected);
    }

    private static void assertArrayPropertyReference(
            JsonNode api, String schemaName, String property, String expectedItemSchema) {
        JsonNode item = api.at("/components/schemas/" + schemaName + "/properties/" + property + "/items");
        assertThat(item.path("$ref").asText())
                .as("%s.%s item schema", schemaName, property)
                .isEqualTo("#/components/schemas/" + expectedItemSchema);
    }

    private static void assertPropertyReference(
            JsonNode api, String schemaName, String property, String expectedSchema) {
        JsonNode propertySchema = api.at("/components/schemas/" + schemaName + "/properties/" + property);
        assertThat(propertySchema.path("$ref").asText())
                .as("%s.%s schema", schemaName, property)
                .isEqualTo("#/components/schemas/" + expectedSchema);
    }

    private static void assertSensitiveResponseFieldOwners(
            JsonNode api, String fieldName, String... expectedSchemaNames) {
        Set<String> responseSchemas = documentedResponseSchemaNames(api);
        Set<String> owners = new TreeSet<>();
        for (String schemaName : responseSchemas) {
            JsonNode schema = api.at("/components/schemas/" + schemaName);
            if (resolvedProperties(api, schema, new LinkedHashSet<>()).has(fieldName)) {
                owners.add(schemaName);
            }
        }
        assertThat(owners).as("response schemas owning sensitive field %s", fieldName)
                .containsExactlyInAnyOrder(expectedSchemaNames);
    }

    private static Set<String> documentedResponseSchemaNames(JsonNode api) {
        Set<String> names = new LinkedHashSet<>();
        for (OperationKey operation : documentedP0Operations(api)) {
            JsonNode schema = api.at("/paths/" + pointer(operation.path()) + "/"
                    + operation.method().toLowerCase(Locale.ROOT)
                    + "/responses/200/content/application~1json/schema");
            collectReferencedSchemas(api, schema, names);
        }
        return names;
    }

    private static void collectReferencedSchemas(JsonNode api, JsonNode schema, Set<String> names) {
        String ref = schema.path("$ref").asText();
        if (!ref.isBlank()) {
            String name = ref.substring(ref.lastIndexOf('/') + 1);
            if (!names.add(name)) {
                return;
            }
            collectReferencedSchemas(api, api.at(ref.substring(1)), names);
            return;
        }
        if (schema.isObject()) {
            schema.properties().forEach(entry -> collectReferencedSchemas(api, entry.getValue(), names));
        } else if (schema.isArray()) {
            schema.forEach(child -> collectReferencedSchemas(api, child, names));
        }
    }

    private static com.fasterxml.jackson.databind.node.ObjectNode resolvedProperties(
            JsonNode api, JsonNode schema, Set<String> visitedRefs) {
        com.fasterxml.jackson.databind.node.ObjectNode properties = JSON.createObjectNode();
        String ref = schema.path("$ref").asText();
        if (!ref.isBlank()) {
            if (!visitedRefs.add(ref)) {
                return properties;
            }
            return resolvedProperties(api, api.at(ref.substring(1)), visitedRefs);
        }
        schema.path("properties").properties()
                .forEach(entry -> properties.set(entry.getKey(), entry.getValue()));
        for (String composition : List.of("allOf", "oneOf", "anyOf")) {
            schema.path(composition).forEach(child -> properties.setAll(
                    resolvedProperties(api, child, new LinkedHashSet<>(visitedRefs))));
        }
        return properties;
    }

    private static String pointer(String value) {
        return value.replace("~", "~0").replace("/", "~1");
    }

    private record OperationKey(String method, String path) {

        private OperationKey {
            method = method.toUpperCase(Locale.ROOT);
        }
    }
}
