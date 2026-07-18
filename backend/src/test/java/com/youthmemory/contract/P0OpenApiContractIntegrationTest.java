package com.youthmemory.contract;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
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
class P0OpenApiContractIntegrationTest {

    private static final Set<String> HTTP_METHODS = Set.of("get", "post", "put", "patch", "delete");
    private static final Set<OperationKey> PUBLIC_OPERATIONS = Set.of(
            new OperationKey("POST", "/api/v1/auth/login"),
            new OperationKey("POST", "/api/v1/auth/send-verify-code"),
            new OperationKey("POST", "/api/v1/auth/register"));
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
     * 所有 P0 操作使用数字业务码统一响应体，分页响应保持统一字段和数字类型。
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
            assertThat(fieldNames(envelope.path("properties")))
                    .as("%s %s response envelope", operation.method(), operation.path())
                    .containsExactlyInAnyOrder("code", "message", "data", "timestamp");
            assertThat(envelope.at("/properties/code/type").asText())
                    .as("%s %s numeric business code", operation.method(), operation.path())
                    .isEqualTo("integer");
            assertThat(envelope.at("/properties/timestamp/type").asText()).isEqualTo("string");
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
        });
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

        assertDocumentContainsEnum(api, "AVATAR", "SITE_IMAGE");
        assertDocumentContainsEnum(api, "WECHAT", "QQ", "PHONE", "EMAIL", "WEIBO",
                "XIAOHONGSHU", "DOUYIN", "OTHER");
        assertDocumentContainsEnum(api, "OPEN_TO_MEET", "LIMITED_AVAILABILITY", "PASSING_BY");
        assertDocumentContainsEnum(api, "CITY", "DISTRICT", "PRECISE");
        assertDocumentContainsEnum(api, "NORMAL", "HIDDEN");
        assertDocumentContainsEnum(api, "COFFEE", "MILK_TEA", "HOT_POT", "BBQ", "CANTEEN_MEMORY",
                "CITY_WALK", "WEEKEND_MEAL", "OTHER");

        assertMultipartFile(api, "/api/v1/media", true);
        assertMultipartFile(api, "/api/v1/users/me/avatar", false);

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
        assertSchemaFields(api, "MyProfileResponse", "nickname", "realName", "className", "major",
                "graduationYear", "currentCityCode", "currentStatus", "bio", "directoryVisible",
                "showRealName", "showAvatar", "avatarAssetId", "contacts");
        assertSchemaFields(api, "AdminAuditLogResponse", "id", "actorId", "actorIp", "targetType",
                "targetId", "action", "reasonSummary", "createdAt");
        assertSchemaFields(api, "MediaUploadResponse", "id", "purpose", "contentType", "sizeBytes",
                "width", "height");

        Set<String> forbiddenDirectoryFields = Set.of(
                "email", "password", "passwordHash", "accessToken", "url", "objectKey", "inviteCode",
                "emailVerifyCode", "contactValue");
        assertThat(fieldNames(api.at("/components/schemas/DirectoryUserResponse/properties")))
                .doesNotContainAnyElementsOf(forbiddenDirectoryFields);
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

    private static Set<OperationKey> documentedP0Operations(JsonNode api) {
        Set<OperationKey> operations = new LinkedHashSet<>();
        api.path("paths").fields().forEachRemaining(path -> {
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
        return schema;
    }

    private static java.util.stream.Stream<Map.Entry<String, JsonNode>> schemas(JsonNode api) {
        Iterable<Map.Entry<String, JsonNode>> iterable = () -> api.at("/components/schemas").fields();
        return StreamSupport.stream(iterable.spliterator(), false);
    }

    private static Set<String> fieldNames(JsonNode node) {
        Set<String> fields = new LinkedHashSet<>();
        node.fieldNames().forEachRemaining(fields::add);
        return fields;
    }

    private static void assertDocumentContainsEnum(JsonNode api, String... expected) {
        List<String> expectedValues = List.of(expected);
        assertThat(findEnumValues(api))
                .as("documented enum %s", expectedValues)
                .contains(expectedValues);
    }

    private static List<List<String>> findEnumValues(JsonNode node) {
        List<List<String>> values = new java.util.ArrayList<>();
        if (node.isObject()) {
            node.fields().forEachRemaining(entry -> {
                if (entry.getKey().equals("enum") && entry.getValue().isArray()) {
                    values.add(StreamSupport.stream(entry.getValue().spliterator(), false)
                            .map(JsonNode::asText)
                            .toList());
                } else {
                    values.addAll(findEnumValues(entry.getValue()));
                }
            });
        } else if (node.isArray()) {
            node.forEach(child -> values.addAll(findEnumValues(child)));
        }
        return values;
    }

    private static void assertMultipartFile(JsonNode api, String path, boolean expectsPurpose) {
        JsonNode schema = api.at("/paths/" + pointer(path)
                + "/post/requestBody/content/multipart~1form-data/schema");
        JsonNode resolved = resolveSchema(api, schema);
        assertThat(resolved.at("/properties/file/type").asText()).isEqualTo("string");
        assertThat(resolved.at("/properties/file/format").asText()).isEqualTo("binary");
        assertThat(resolved.path("required")).anySatisfy(node -> assertThat(node.asText()).isEqualTo("file"));
        JsonNode parameters = api.at("/paths/" + pointer(path) + "/post/parameters");
        boolean hasPurposeParameter = StreamSupport.stream(parameters.spliterator(), false)
                .anyMatch(parameter -> parameter.path("name").asText().equals("purpose")
                        && parameter.path("in").asText().equals("query")
                        && parameter.path("required").asBoolean()
                        && parameter.at("/schema/enum").isArray());
        assertThat(hasPurposeParameter).isEqualTo(expectsPurpose);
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

    private static String pointer(String value) {
        return value.replace("~", "~0").replace("/", "~1");
    }

    private record OperationKey(String method, String path) {

        private OperationKey {
            method = method.toUpperCase(Locale.ROOT);
        }
    }
}
