package com.youthmemory.contract;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.youthmemory.common.api.ApiResultCode;
import com.youthmemory.modules.auth.service.JwtTokenService;
import com.youthmemory.modules.user.service.UserAccountSnapshot;
import com.youthmemory.support.PostgresTestContainerSupport;
import java.nio.file.Path;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.Base64;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.jdbc.Sql;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.util.MultiValueMap;

/**
 * P0 API 授权矩阵门禁。
 *
 * <p>正式分母只包含 35 个受保护 canonical 操作；4 个旧 collection PATCH
 * 作为 supplemental 单列验证。测试按接口的实际权限语义区分合法非 ACTIVE 状态，
 * 不把 {@code /auth/me}、{@code /auth/reapply}、本人资料或删除幂等路径伪造成统一 403。
 *
 * @author LJD
 */
@SpringBootTest(
        webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = {
                "debug=false",
                "app.admin.bootstrap.enabled=false",
                "app.admission.reapply-minute-limit=100",
                "app.admission.admin-write-minute-limit=100"
        })
@Sql(scripts = "/db/testdata/p0-authorization-matrix.sql")
@SuppressWarnings({"rawtypes", "unchecked", "null"}) // RestTemplate Map.class JSON boundary.
class P0AuthorizationMatrixIntegrationTest extends PostgresTestContainerSupport {

    private static final UUID ACTIVE_USER_ID =
            UUID.fromString("a1000000-0000-0000-0000-000000000001");
    private static final UUID PENDING_USER_ID =
            UUID.fromString("a1000000-0000-0000-0000-000000000002");
    private static final UUID REJECTED_USER_ID =
            UUID.fromString("a1000000-0000-0000-0000-000000000003");
    private static final UUID DISABLED_USER_ID =
            UUID.fromString("a1000000-0000-0000-0000-000000000004");
    private static final UUID DELETED_USER_ID =
            UUID.fromString("a1000000-0000-0000-0000-000000000005");
    private static final UUID TARGET_USER_ID =
            UUID.fromString("a1000000-0000-0000-0000-000000000006");
    private static final UUID PENDING_ADMIN_ID =
            UUID.fromString("a2000000-0000-0000-0000-000000000002");
    private static final UUID REJECTED_ADMIN_ID =
            UUID.fromString("a2000000-0000-0000-0000-000000000003");
    private static final UUID DISABLED_ADMIN_ID =
            UUID.fromString("a2000000-0000-0000-0000-000000000004");
    private static final UUID DELETED_ADMIN_ID =
            UUID.fromString("a2000000-0000-0000-0000-000000000005");

    private static final String NIL_UUID = "00000000-0000-0000-0000-000000000000";
    private static final byte[] PNG = Base64.getDecoder().decode(
            "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=");

    private static final Set<OperationKey> PUBLIC_OPERATIONS = Set.of(
            new OperationKey("POST", "/api/v1/auth/send-verify-code"),
            new OperationKey("POST", "/api/v1/auth/register"),
            new OperationKey("POST", "/api/v1/auth/login"));

    private static final List<Operation> AUTH_OPERATIONS = List.of(
            operation("POST", "/api/v1/auth/reapply", BodyKind.REAPPLY),
            operation("GET", "/api/v1/auth/me"));

    private static final List<Operation> ACTIVE_ONLY_OPERATIONS = List.of(
            operation("GET", "/api/v1/activities?page=1&pageSize=4"),
            operation("GET", "/api/v1/cities"),
            operation("GET", "/api/v1/cities/310100/districts"),
            operation("GET", "/api/v1/food-map/cities"),
            operation("GET", "/api/v1/food-map/members?cityCode=310100"),
            operation("GET", "/api/v1/food-map/members/" + TARGET_USER_ID),
            operation("GET", "/api/v1/food-map/options"),
            operation("GET", "/api/v1/food-map/me"),
            operation("PUT", "/api/v1/food-map/me", BodyKind.FOOD_MAP_PROFILE),
            operation("PATCH", "/api/v1/food-map/me/visibility", BodyKind.FOOD_MAP_VISIBILITY),
            operation("POST", "/api/v1/media", BodyKind.MEDIA_MULTIPART),
            operation("GET", "/api/v1/media/" + NIL_UUID + "/access-url"),
            operation("POST", "/api/v1/users/me/avatar", BodyKind.AVATAR_MULTIPART),
            operation("POST", "/api/v1/users/me/card-background", BodyKind.CARD_BACKGROUND_MULTIPART),
            operation("PUT", "/api/v1/users/me/card-style", BodyKind.CARD_STYLE),
            operation("PUT", "/api/v1/users/me/contacts", BodyKind.CONTACTS),
            operation("GET", "/api/v1/users?page=1&pageSize=1"),
            operation("GET", "/api/v1/users/" + TARGET_USER_ID),
            operation("POST", "/api/v1/users/" + TARGET_USER_ID + "/contacts/reveal", BodyKind.CONTACT_REVEAL));

    private static final List<Operation> SELF_PROFILE_OPERATIONS = List.of(
            operation("GET", "/api/v1/users/me"),
            operation("PUT", "/api/v1/users/me", BodyKind.PROFILE));

    private static final Operation DELETION_OPERATION =
            operation("POST", "/api/v1/users/me/deletion-request");

    private static final List<Operation> ADMIN_CANONICAL_OPERATIONS = List.of(
            operation("GET", "/api/v1/admin/users?page=1&pageSize=1"),
            operation("GET", "/api/v1/admin/users/" + TARGET_USER_ID),
            operation("PATCH", "/api/v1/admin/users/" + TARGET_USER_ID, BodyKind.ADMIN_USER_PATH),
            operation("GET", "/api/v1/admin/audit-logs?page=1&pageSize=1"),
            operation("GET", "/api/v1/admin/invite-codes?page=1&pageSize=1"),
            operation("POST", "/api/v1/admin/invite-codes", BodyKind.ADMIN_INVITE_CREATE),
            operation("PATCH", "/api/v1/admin/invite-codes/" + NIL_UUID, BodyKind.ADMIN_INVITE_PATCH),
            operation("GET", "/api/v1/admin/media-assets?page=1&pageSize=1"),
            operation("PATCH", "/api/v1/admin/media-assets/" + NIL_UUID, BodyKind.ADMIN_MEDIA_PATCH),
            operation("GET", "/api/v1/admin/food-map-profiles?page=1&pageSize=1"),
            operation(
                    "PATCH",
                    "/api/v1/admin/food-map-profiles/" + NIL_UUID,
                    BodyKind.ADMIN_FOOD_MAP_PATCH));

    private static final List<Operation> COMPATIBILITY_OPERATIONS = List.of(
            operation("PATCH", "/api/v1/admin/users", BodyKind.ADMIN_USER_COLLECTION),
            operation("PATCH", "/api/v1/admin/invite-codes", BodyKind.ADMIN_INVITE_COLLECTION),
            operation("PATCH", "/api/v1/admin/media-assets", BodyKind.ADMIN_MEDIA_COLLECTION),
            operation("PATCH", "/api/v1/admin/food-map-profiles", BodyKind.ADMIN_FOOD_MAP_COLLECTION));

    private static final List<Operation> CANONICAL_PROTECTED_OPERATIONS = Stream.of(
                    AUTH_OPERATIONS,
                    ACTIVE_ONLY_OPERATIONS,
                    SELF_PROFILE_OPERATIONS,
                    List.of(DELETION_OPERATION),
                    ADMIN_CANONICAL_OPERATIONS)
            .flatMap(List::stream)
            .toList();

    @LocalServerPort
    private int port;

    @Autowired
    private TestRestTemplate restTemplate;

    @Autowired
    private JwtTokenService jwtTokenService;

    @Autowired
    private JwtDecoder jwtDecoder;

    @Autowired
    private JdbcTemplate jdbcTemplate;

    @DynamicPropertySource
    static void postgresProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", POSTGRES::getJdbcUrl);
        registry.add("spring.datasource.username", POSTGRES::getUsername);
        registry.add("spring.datasource.password", POSTGRES::getPassword);
        registry.add("spring.datasource.driver-class-name", POSTGRES::getDriverClassName);
        registry.add("spring.flyway.enabled", () -> "true");
    }

    @Test
    void matrixInventoryExactlyMatchesThirtyFiveProtectedCanonicalAndFourSupplementalOperations() throws Exception {
        Path testClasses = Path.of(P0AuthorizationMatrixIntegrationTest.class
                .getProtectionDomain().getCodeSource().getLocation().toURI());
        JsonNode manifest = new ObjectMapper().readTree(
                testClasses.resolve("../../..").normalize()
                        .resolve("config/p0-api-contracts.json").toFile());
        Set<OperationKey> manifestCanonical = operationKeys(manifest.path("canonicalOperations"));
        Set<OperationKey> protectedCanonical = new LinkedHashSet<>(manifestCanonical);
        protectedCanonical.removeAll(PUBLIC_OPERATIONS);

        assertThat(manifestCanonical).hasSize(38);
        assertThat(protectedCanonical)
                .hasSize(35)
                .containsExactlyInAnyOrderElementsOf(keys(CANONICAL_PROTECTED_OPERATIONS));
        assertThat(operationKeys(manifest.path("compatibilityOperations")))
                .hasSize(4)
                .containsExactlyInAnyOrderElementsOf(keys(COMPATIBILITY_OPERATIONS));
    }

    @ParameterizedTest(name = "{0} anonymous -> 401")
    @MethodSource("canonicalProtectedOperations")
    void everyProtectedCanonicalOperationRejectsAnonymousRequests(Operation operation) {
        assertError(exchange(operation, new HttpHeaders()), HttpStatus.UNAUTHORIZED, ApiResultCode.UNAUTHORIZED);
    }

    @ParameterizedTest(name = "{0} {1} -> 40301")
    @MethodSource("inactiveMemberActiveOnlyCases")
    void activeOnlyOperationsRejectEveryNonActiveMember(Operation operation, Actor actor) {
        assertError(
                exchange(operation, bearerHeaders(actor)),
                HttpStatus.FORBIDDEN,
                ApiResultCode.ACCOUNT_NOT_ACTIVE);
    }

    @ParameterizedTest(name = "{0} ordinary member -> 40300")
    @MethodSource("adminCanonicalOperations")
    void everyAdminCanonicalOperationRejectsActiveOrdinaryMember(Operation operation) {
        assertError(
                exchange(operation, bearerHeaders(activeUser())),
                HttpStatus.FORBIDDEN,
                ApiResultCode.FORBIDDEN);
    }

    @ParameterizedTest(name = "{0} {1} -> 40301")
    @MethodSource("inactiveAdminCanonicalCases")
    void everyAdminCanonicalOperationRejectsNonActiveAdmin(Operation operation, Actor actor) {
        assertError(
                exchange(operation, bearerHeaders(actor)),
                HttpStatus.FORBIDDEN,
                ApiResultCode.ACCOUNT_NOT_ACTIVE);
    }

    @ParameterizedTest(name = "/auth/me allows {0}")
    @MethodSource("availableMemberActors")
    void authMeAllowsAvailableAuthenticatedStates(Actor actor) {
        assertThat(exchange(operation("GET", "/api/v1/auth/me"), bearerHeaders(actor)).getStatusCode())
                .isEqualTo(HttpStatus.OK);
    }

    @ParameterizedTest(name = "/auth/me rejects {0}")
    @MethodSource("unavailableMemberActors")
    void authMeRejectsUnavailableStates(Actor actor) {
        assertError(
                exchange(operation("GET", "/api/v1/auth/me"), bearerHeaders(actor)),
                HttpStatus.FORBIDDEN,
                ApiResultCode.ACCOUNT_NOT_ACTIVE);
    }

    @Test
    void authReapplyAllowsRejectedAccount() {
        assertThat(exchange(
                        operation("POST", "/api/v1/auth/reapply", BodyKind.REAPPLY),
                        bearerHeaders(rejectedUser()))
                .getStatusCode()).isEqualTo(HttpStatus.OK);
    }

    @ParameterizedTest(name = "/auth/reapply rejects {0}")
    @MethodSource("nonRejectedMemberActors")
    void authReapplyRejectsEveryNonRejectedState(Actor actor) {
        assertError(
                exchange(
                        operation("POST", "/api/v1/auth/reapply", BodyKind.REAPPLY),
                        bearerHeaders(actor)),
                HttpStatus.FORBIDDEN,
                ApiResultCode.FORBIDDEN);
    }

    @ParameterizedTest(name = "{0} allows {1}")
    @MethodSource("availableSelfProfileCases")
    void selfProfileGetAndPutAllowActivePendingAndRejected(Operation operation, Actor actor) {
        assertThat(exchange(operation, bearerHeaders(actor)).getStatusCode()).isEqualTo(HttpStatus.OK);
    }

    @ParameterizedTest(name = "{0} rejects {1}")
    @MethodSource("unavailableSelfProfileCases")
    void selfProfileGetAndPutRejectDisabledAndDeleted(Operation operation, Actor actor) {
        assertError(
                exchange(operation, bearerHeaders(actor)),
                HttpStatus.FORBIDDEN,
                ApiResultCode.ACCOUNT_NOT_ACTIVE);
    }

    @ParameterizedTest(name = "deletion request is owner-safe for {0}")
    @MethodSource("deletionActors")
    void deletionRequestAllowsAvailableAccountsAndDeletedOldTokenRetry(Actor actor) {
        assertThat(exchange(DELETION_OPERATION, bearerHeaders(actor)).getStatusCode()).isEqualTo(HttpStatus.OK);
    }

    @Test
    void deletionRequestRejectsDisabledOldToken() {
        assertError(
                exchange(DELETION_OPERATION, bearerHeaders(disabledUser())),
                HttpStatus.FORBIDDEN,
                ApiResultCode.ACCOUNT_NOT_ACTIVE);
    }

    @ParameterizedTest(name = "supplemental {0} anonymous -> 401")
    @MethodSource("compatibilityOperations")
    void compatibilityOperationsRejectAnonymousRequests(Operation operation) {
        assertError(exchange(operation, new HttpHeaders()), HttpStatus.UNAUTHORIZED, ApiResultCode.UNAUTHORIZED);
    }

    @ParameterizedTest(name = "supplemental {0} ordinary member -> 40300")
    @MethodSource("compatibilityOperations")
    void compatibilityOperationsRejectActiveOrdinaryMember(Operation operation) {
        assertError(
                exchange(operation, bearerHeaders(activeUser())),
                HttpStatus.FORBIDDEN,
                ApiResultCode.FORBIDDEN);
    }

    @ParameterizedTest(name = "supplemental {0} {1} -> 40301")
    @MethodSource("inactiveAdminCompatibilityCases")
    void compatibilityOperationsRejectNonActiveAdmin(Operation operation, Actor actor) {
        assertError(
                exchange(operation, bearerHeaders(actor)),
                HttpStatus.FORBIDDEN,
                ApiResultCode.ACCOUNT_NOT_ACTIVE);
    }

    private ResponseEntity<Map> exchange(Operation operation, HttpHeaders headers) {
        if (operation.bodyKind() == BodyKind.MEDIA_MULTIPART
                || operation.bodyKind() == BodyKind.AVATAR_MULTIPART
                || operation.bodyKind() == BodyKind.CARD_BACKGROUND_MULTIPART) {
            return multipart(operation, headers);
        }
        if (operation.bodyKind() == BodyKind.NONE) {
            return restTemplate.exchange(
                    url(operation.path()),
                    HttpMethod.valueOf(operation.method()),
                    new HttpEntity<Void>(headers),
                    Map.class);
        }
        headers.setContentType(MediaType.APPLICATION_JSON);
        return restTemplate.exchange(
                url(operation.path()),
                HttpMethod.valueOf(operation.method()),
                new HttpEntity<>(jsonBody(operation.bodyKind()), headers),
                Map.class);
    }

    private ResponseEntity<Map> multipart(Operation operation, HttpHeaders headers) {
        headers.setContentType(MediaType.MULTIPART_FORM_DATA);
        HttpHeaders fileHeaders = new HttpHeaders();
        fileHeaders.setContentType(MediaType.IMAGE_PNG);
        ByteArrayResource file = new ByteArrayResource(PNG) {
            @Override
            public String getFilename() {
                return "matrix.png";
            }
        };
        MultiValueMap<String, Object> body = new LinkedMultiValueMap<>();
        body.add("file", new HttpEntity<>(file, fileHeaders));
        if (operation.bodyKind() == BodyKind.MEDIA_MULTIPART) {
            body.add("purpose", "AVATAR");
        }
        return restTemplate.exchange(
                url(operation.path()),
                HttpMethod.POST,
                new HttpEntity<>(body, headers),
                Map.class);
    }

    private HttpHeaders bearerHeaders(Actor actor) {
        String token = jwtTokenService.issueToken(new UserAccountSnapshot(
                actor.id(), "not-used-by-jwt", actor.role(), actor.tokenStatus(), null)).accessToken();
        if ("DISABLED".equals(actor.databaseStatus()) || "DELETED".equals(actor.databaseStatus())) {
            transitionAfterTokenIssued(actor, token);
        }
        HttpHeaders headers = new HttpHeaders();
        headers.setBearerAuth(token);
        return headers;
    }

    private void transitionAfterTokenIssued(Actor actor, String token) {
        Instant issuedAt = jwtDecoder.decode(token).getIssuedAt();
        assertThat(issuedAt).isNotNull();
        OffsetDateTime transitionAt = OffsetDateTime.ofInstant(issuedAt.plusSeconds(1), ZoneOffset.UTC);
        int updated;
        if ("DISABLED".equals(actor.databaseStatus())) {
            updated = jdbcTemplate.update("""
                    UPDATE users
                    SET account_status = 'DISABLED',
                        disabled_previous_status = 'ACTIVE',
                        disabled_at = ?,
                        updated_at = ?
                    WHERE id = ? AND account_status = 'ACTIVE'
                    """, transitionAt, transitionAt, actor.id());
        } else {
            updated = jdbcTemplate.update("""
                    UPDATE users
                    SET account_status = 'DELETED',
                        deletion_requested_at = ?,
                        directory_visible = false,
                        show_real_name = false,
                        show_avatar = false,
                        updated_at = ?
                    WHERE id = ? AND account_status = 'ACTIVE'
                    """, transitionAt, transitionAt, actor.id());
        }
        assertThat(updated).isEqualTo(1);
        OffsetDateTime storedTransition = jdbcTemplate.queryForObject(
                "SELECT COALESCE(disabled_at, deletion_requested_at) FROM users WHERE id = ?",
                OffsetDateTime.class,
                actor.id());
        assertThat(storedTransition).isNotNull();
        assertThat(issuedAt).isBefore(storedTransition.toInstant());
    }

    private String url(String path) {
        return "http://localhost:" + port + path;
    }

    private static Map<String, Object> jsonBody(BodyKind kind) {
        return switch (kind) {
            case NONE, MEDIA_MULTIPART, AVATAR_MULTIPART, CARD_BACKGROUND_MULTIPART -> Map.of();
            case REAPPLY -> Map.of(
                    "realName", "授权矩阵同学",
                    "nickname", "矩阵",
                    "graduationYear", 2026,
                    "className", "计科一班",
                    "major", "计算机科学");
            case PROFILE -> Map.ofEntries(
                    Map.entry("realName", "授权矩阵同学"),
                    Map.entry("nickname", "矩阵"),
                    Map.entry("graduationYear", 2026),
                    Map.entry("className", "计科一班"),
                    Map.entry("major", "计算机科学"),
                    Map.entry("currentCityCode", "310100"),
                    Map.entry("currentStatus", "WORKING"),
                    Map.entry("bio", "授权矩阵资料"),
                    Map.entry("directoryVisible", false),
                    Map.entry("showRealName", false),
                    Map.entry("showAvatar", false));
            case CONTACTS -> Map.of("contacts", List.of());
            case CARD_STYLE -> Map.ofEntries(
                    Map.entry("background", "GRAIN"),
                    Map.entry("accent", "DEFAULT"),
                    Map.entry("avatarShape", "CIRCLE"),
                    Map.entry("showAvatar", true),
                    Map.entry("showRealNameBadge", true),
                    Map.entry("showBio", true),
                    Map.entry("showCity", true),
                    Map.entry("showGraduationYear", true),
                    Map.entry("showClassName", true),
                    Map.entry("showCurrentStatus", true));
            case FOOD_MAP_PROFILE -> Map.of(
                    "cityCode", "310100",
                    "locationPrecision", "CITY",
                    "availabilityStatus", "OPEN_TO_MEET",
                    "foodTags", List.of(),
                    "visible", false);
            case FOOD_MAP_VISIBILITY -> Map.of("visible", false);
            case CONTACT_REVEAL -> Map.of("contactType", "WECHAT");
            case ADMIN_USER_PATH -> Map.of("action", "DISABLE", "reason", "授权矩阵验证");
            case ADMIN_USER_COLLECTION -> Map.of(
                    "userId", TARGET_USER_ID.toString(),
                    "action", "DISABLE",
                    "reason", "授权矩阵验证");
            case ADMIN_INVITE_CREATE -> Map.of("maxUses", 1, "note", "授权矩阵验证");
            case ADMIN_INVITE_PATCH -> Map.of("action", "DISABLE", "reason", "授权矩阵验证");
            case ADMIN_INVITE_COLLECTION -> Map.of(
                    "id", NIL_UUID,
                    "action", "DISABLE",
                    "reason", "授权矩阵验证");
            case ADMIN_MEDIA_PATCH -> Map.of("action", "DELETE", "reason", "授权矩阵验证");
            case ADMIN_MEDIA_COLLECTION -> Map.of(
                    "assetId", NIL_UUID,
                    "action", "DELETE",
                    "reason", "授权矩阵验证");
            case ADMIN_FOOD_MAP_PATCH -> Map.of("action", "HIDE", "reason", "授权矩阵验证");
            case ADMIN_FOOD_MAP_COLLECTION -> Map.of(
                    "profileId", NIL_UUID,
                    "action", "HIDE",
                    "reason", "授权矩阵验证");
        };
    }

    private static void assertError(
            ResponseEntity<Map> response,
            HttpStatus expectedStatus,
            ApiResultCode expectedCode) {
        assertThat(response.getStatusCode()).isEqualTo(expectedStatus);
        assertThat(response.getBody())
                .isNotNull()
                .containsEntry("code", expectedCode.getCode())
                .containsEntry("data", null);
    }

    private static Set<OperationKey> operationKeys(JsonNode entries) {
        Set<OperationKey> operations = new LinkedHashSet<>();
        entries.forEach(entry -> operations.add(new OperationKey(
                entry.path("method").asText(),
                entry.path("path").asText())));
        return operations;
    }

    private static Set<OperationKey> keys(List<Operation> operations) {
        Set<OperationKey> keys = new LinkedHashSet<>();
        operations.forEach(operation -> keys.add(operation.key()));
        return keys;
    }

    private static Stream<Operation> canonicalProtectedOperations() {
        return CANONICAL_PROTECTED_OPERATIONS.stream();
    }

    private static Stream<Operation> adminCanonicalOperations() {
        return ADMIN_CANONICAL_OPERATIONS.stream();
    }

    private static Stream<Operation> compatibilityOperations() {
        return COMPATIBILITY_OPERATIONS.stream();
    }

    private static Stream<Arguments> inactiveMemberActiveOnlyCases() {
        return cross(ACTIVE_ONLY_OPERATIONS, inactiveMemberActors());
    }

    private static Stream<Arguments> inactiveAdminCanonicalCases() {
        return cross(ADMIN_CANONICAL_OPERATIONS, inactiveAdminActors());
    }

    private static Stream<Arguments> inactiveAdminCompatibilityCases() {
        return cross(COMPATIBILITY_OPERATIONS, inactiveAdminActors());
    }

    private static Stream<Arguments> availableSelfProfileCases() {
        return cross(SELF_PROFILE_OPERATIONS, availableMemberActors());
    }

    private static Stream<Arguments> unavailableSelfProfileCases() {
        return cross(SELF_PROFILE_OPERATIONS, unavailableMemberActors());
    }

    private static Stream<Arguments> cross(List<Operation> operations, Stream<Actor> actors) {
        List<Actor> actorList = actors.toList();
        return operations.stream()
                .flatMap(operation -> actorList.stream().map(actor -> Arguments.of(operation, actor)));
    }

    private static Stream<Actor> availableMemberActors() {
        return Stream.of(activeUser(), pendingUser(), rejectedUser());
    }

    private static Stream<Actor> unavailableMemberActors() {
        return Stream.of(disabledUser(), deletedUser());
    }

    private static Stream<Actor> inactiveMemberActors() {
        return Stream.of(pendingUser(), rejectedUser(), disabledUser(), deletedUser());
    }

    private static Stream<Actor> nonRejectedMemberActors() {
        return Stream.of(activeUser(), pendingUser(), disabledUser(), deletedUser());
    }

    private static Stream<Actor> inactiveAdminActors() {
        return Stream.of(pendingAdmin(), rejectedAdmin(), disabledAdmin(), deletedAdmin());
    }

    private static Stream<Actor> deletionActors() {
        return Stream.of(activeUser(), pendingUser(), rejectedUser(), deletedUser());
    }

    private static Actor activeUser() {
        return new Actor(ACTIVE_USER_ID, "USER", "ACTIVE", "ACTIVE");
    }

    private static Actor pendingUser() {
        return new Actor(PENDING_USER_ID, "USER", "PENDING", "PENDING");
    }

    private static Actor rejectedUser() {
        return new Actor(REJECTED_USER_ID, "USER", "REJECTED", "REJECTED");
    }

    private static Actor disabledUser() {
        return new Actor(DISABLED_USER_ID, "USER", "DISABLED", "ACTIVE");
    }

    private static Actor deletedUser() {
        return new Actor(DELETED_USER_ID, "USER", "DELETED", "ACTIVE");
    }

    private static Actor pendingAdmin() {
        return new Actor(PENDING_ADMIN_ID, "ADMIN", "PENDING", "PENDING");
    }

    private static Actor rejectedAdmin() {
        return new Actor(REJECTED_ADMIN_ID, "ADMIN", "REJECTED", "REJECTED");
    }

    private static Actor disabledAdmin() {
        return new Actor(DISABLED_ADMIN_ID, "ADMIN", "DISABLED", "ACTIVE");
    }

    private static Actor deletedAdmin() {
        return new Actor(DELETED_ADMIN_ID, "ADMIN", "DELETED", "ACTIVE");
    }

    private static Operation operation(String method, String path) {
        return operation(method, path, BodyKind.NONE);
    }

    private static Operation operation(String method, String path, BodyKind bodyKind) {
        return new Operation(method, path, bodyKind);
    }

    private record Operation(String method, String path, BodyKind bodyKind) {
        OperationKey key() {
            String canonicalPath = path.split("\\?", 2)[0]
                    .replace("/api/v1/cities/310100/districts", "/api/v1/cities/{cityCode}/districts")
                    .replace(TARGET_USER_ID.toString(), "{userId}")
                    .replace(NIL_UUID, placeholderFor(path));
            return new OperationKey(method, canonicalPath);
        }

        private static String placeholderFor(String path) {
            if (path.contains("/invite-codes/")) {
                return "{inviteId}";
            }
            if (path.contains("/media-assets/")) {
                return "{assetId}";
            }
            if (path.contains("/food-map-profiles/")) {
                return "{profileId}";
            }
            if (path.startsWith("/api/v1/media/")) {
                return "{id}";
            }
            return NIL_UUID;
        }

        @Override
        public String toString() {
            return method + " " + path.split("\\?", 2)[0];
        }
    }

    private record OperationKey(String method, String path) {
    }

    private record Actor(UUID id, String role, String databaseStatus, String tokenStatus) {
        @Override
        public String toString() {
            return role + ":" + databaseStatus;
        }
    }

    private enum BodyKind {
        NONE,
        REAPPLY,
        PROFILE,
        CONTACTS,
        CARD_STYLE,
        FOOD_MAP_PROFILE,
        FOOD_MAP_VISIBILITY,
        CONTACT_REVEAL,
        MEDIA_MULTIPART,
        AVATAR_MULTIPART,
        CARD_BACKGROUND_MULTIPART,
        ADMIN_USER_PATH,
        ADMIN_USER_COLLECTION,
        ADMIN_INVITE_CREATE,
        ADMIN_INVITE_PATCH,
        ADMIN_INVITE_COLLECTION,
        ADMIN_MEDIA_PATCH,
        ADMIN_MEDIA_COLLECTION,
        ADMIN_FOOD_MAP_PATCH,
        ADMIN_FOOD_MAP_COLLECTION
    }
}
