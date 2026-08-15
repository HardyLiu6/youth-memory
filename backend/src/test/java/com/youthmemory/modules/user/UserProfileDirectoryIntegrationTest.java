package com.youthmemory.modules.user;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.youthmemory.common.api.ApiResultCode;
import com.youthmemory.common.exception.BusinessException;
import com.youthmemory.modules.user.dto.ContactRevealRequest;
import com.youthmemory.modules.user.entity.UserContactEntity;
import com.youthmemory.modules.user.repository.UserContactRepository;
import com.youthmemory.modules.user.service.ContactEncryptionService;
import com.youthmemory.modules.user.service.ContactType;
import com.youthmemory.modules.user.service.EncryptedContactValue;
import com.youthmemory.modules.user.service.DirectoryService;
import com.youthmemory.support.PostgresTestContainerSupport;
import java.time.OffsetDateTime;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.net.URI;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.ConnectionCallback;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.jdbc.Sql;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.util.UriComponentsBuilder;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import static org.mockito.Mockito.doAnswer;

@SpringBootTest(
        webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = {"debug=false", "app.admin.bootstrap.enabled=false", "app.admission.login-minute-limit=100"})
@Sql(scripts = "/db/testdata/user-profile-directory.sql")
@Import(UserProfileDirectoryIntegrationTest.FixedClockConfiguration.class)
@SuppressWarnings({"rawtypes", "unchecked", "null"}) // RestTemplate Map.class JSON boundary.
class UserProfileDirectoryIntegrationTest extends PostgresTestContainerSupport {

    private static final UUID VIEWER_ID = UUID.fromString("70000000-0000-0000-0000-000000000001");
    private static final UUID VISIBLE_TARGET_ID = UUID.fromString("70000000-0000-0000-0000-000000000002");
    private static final UUID HIDDEN_NAME_ID = UUID.fromString("70000000-0000-0000-0000-000000000003");
    private static final UUID HIDDEN_DIRECTORY_ID = UUID.fromString("70000000-0000-0000-0000-000000000004");
    private static final UUID PENDING_ID = UUID.fromString("70000000-0000-0000-0000-000000000005");
    private static final UUID DELETED_ID = UUID.fromString("70000000-0000-0000-0000-000000000007");
    private static final UUID SECOND_TARGET_ID = UUID.fromString("70000000-0000-0000-0000-000000000008");
    private static final UUID DISABLED_ID = UUID.fromString("70000000-0000-0000-0000-000000000010");
    private static final String VISIBLE_WECHAT = "lin_memory_2026";
    private static final String HIDDEN_PHONE = "13800138000";
    private static final Instant FIXED_NOW = Instant.parse("2026-07-11T12:00:00Z");

    @LocalServerPort
    private int port;

    @Autowired
    private TestRestTemplate restTemplate;

    @Autowired
    private JdbcTemplate jdbcTemplate;

    @MockitoSpyBean
    private UserContactRepository contactRepository;

    @Autowired
    private ContactEncryptionService encryptionService;

    @Autowired
    private DirectoryService directoryService;

    @Autowired
    private PlatformTransactionManager transactionManager;

    @DynamicPropertySource
    static void postgresProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", POSTGRES::getJdbcUrl);
        registry.add("spring.datasource.username", POSTGRES::getUsername);
        registry.add("spring.datasource.password", POSTGRES::getPassword);
        registry.add("spring.datasource.driver-class-name", POSTGRES::getDriverClassName);
        registry.add("spring.flyway.enabled", () -> "true");
    }

    @BeforeEach
    void createEncryptedContacts() {
        insertContact(VISIBLE_TARGET_ID, ContactType.WECHAT, VISIBLE_WECHAT, true, false);
        insertContact(VISIBLE_TARGET_ID, ContactType.PHONE, HIDDEN_PHONE, false, false);
        insertContact(VISIBLE_TARGET_ID, ContactType.QQ, "87654321", true, true);
        insertContact(SECOND_TARGET_ID, ContactType.EMAIL, "second@example.net", true, false);
    }

    @Test
    void directoryFiltersBeforeKeywordSearchAndNeverLeaksLoginEmail() {
        HttpHeaders headers = bearerHeaders("viewer@private.example");

        ResponseEntity<String> response = get(
                "/api/v1/users?keyword=林青春&cityCode=310100&currentStatus=WORKING"
                        + "&className=计科一班&graduationYear=2024&page=1&pageSize=20",
                headers,
                String.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(response.getBody())
                .contains(VISIBLE_TARGET_ID.toString(), "\"realName\":\"林青春\"")
                .doesNotContain(
                        "@private.example", "passwordHash", "emailNormalized", "隐藏真名秘密",
                        PENDING_ID.toString(), HIDDEN_DIRECTORY_ID.toString(), DELETED_ID.toString());

        ResponseEntity<Map> hiddenNameSearch = get(
                "/api/v1/users?keyword=隐藏真名秘密",
                headers,
                Map.class);
        assertThat(data(hiddenNameSearch.getBody())).containsEntry("total", 0);

        ResponseEntity<Map> nicknameSearch = get(
                "/api/v1/users?keyword=星河&cityCode=310100&graduationYear=2024",
                headers,
                Map.class);
        List<Map<String, Object>> items = items(nicknameSearch.getBody());
        assertThat(items).singleElement().satisfies(item -> assertThat(item)
                .containsEntry("userId", HIDDEN_NAME_ID.toString())
                .containsEntry("nickname", "星河")
                .containsEntry("realName", null)
                .containsEntry("avatarAssetId", null));
    }

    @Test
    void directorySupportsEveryFilterAndStablePagination() {
        HttpHeaders headers = bearerHeaders("viewer@private.example");

        ResponseEntity<Map> match = get(
                "/api/v1/users?cityCode=110100&currentStatus=POSTGRADUATE&className=软工二班"
                        + "&graduationYear=2023&page=1&pageSize=1",
                headers,
                Map.class);
        Map page = data(match.getBody());
        assertThat(page).containsEntry("page", 1).containsEntry("pageSize", 1).containsEntry("total", 1);
        assertThat(items(match.getBody())).singleElement()
                .satisfies(item -> assertThat(item).containsEntry("nickname", "北京同学"));
    }

    @Test
    void malformedPathAndNumericQueryParametersReturnBadRequest() {
        HttpHeaders headers = bearerHeaders("viewer@private.example");

        for (String path : List.of(
                "/api/v1/users/not-a-uuid",
                "/api/v1/users?graduationYear=not-a-number",
                "/api/v1/users?graduationYear=999999999999999999999",
                "/api/v1/users?page=not-a-number",
                "/api/v1/users?pageSize=999999999999999999999")) {
            ResponseEntity<Map> response = get(path, headers, Map.class);
            assertThat(response.getStatusCode()).as(path).isEqualTo(HttpStatus.BAD_REQUEST);
            assertThat(response.getBody()).containsEntry("code", ApiResultCode.BAD_REQUEST.getCode());
        }
    }

    @Test
    void paginationRejectsOutOfRangeValuesInsteadOfNormalizingThem() {
        HttpHeaders headers = bearerHeaders("viewer@private.example");

        for (String path : List.of(
                "/api/v1/users?page=0",
                "/api/v1/users?page=-1",
                "/api/v1/users?page=10001",
                "/api/v1/users?pageSize=0",
                "/api/v1/users?pageSize=-1",
                "/api/v1/users?pageSize=51")) {
            ResponseEntity<Map> response = get(path, headers, Map.class);
            assertThat(response.getStatusCode()).as(path).isEqualTo(HttpStatus.BAD_REQUEST);
            assertThat(response.getBody()).containsEntry("code", ApiResultCode.BAD_REQUEST.getCode());
        }
    }

    @Test
    void keywordIsTrimmedCaseInsensitiveAndTreatsWildcardsLiterally() {
        HttpHeaders headers = bearerHeaders("viewer@private.example");
        jdbcTemplate.update(
                "UPDATE users SET nickname = 'Case_%\\Path' WHERE id = ?",
                VISIBLE_TARGET_ID);

        assertThat(data(getDirectoryByKeyword("  case_  ", headers).getBody()))
                .containsEntry("total", 1);
        assertThat(data(getDirectoryByKeyword("%", headers).getBody()))
                .containsEntry("total", 1);
        assertThat(data(getDirectoryByKeyword("_", headers).getBody()))
                .containsEntry("total", 1);
        assertThat(data(getDirectoryByKeyword("\\", headers).getBody()))
                .containsEntry("total", 1);
        assertThat(data(getDirectoryByKeyword("   ", headers).getBody()).get("total"))
                .isEqualTo(5);
        assertThat(data(get("/api/v1/users", headers, Map.class).getBody()).get("total"))
                .isEqualTo(5);
    }

    @Test
    void detailUsesDirectoryVisibilityAndReturnsOnlySafeVisibleFieldsAndMaskedContacts() {
        HttpHeaders headers = bearerHeaders("viewer@private.example");
        jdbcTemplate.update(
                """
                INSERT INTO user_card_styles (
                    id, user_id, background, accent, avatar_shape,
                    show_avatar, show_real_name_badge, show_bio, show_city,
                    show_graduation_year, show_class_name, show_current_status,
                    created_by, updated_by
                ) VALUES (?, ?, 'FILMSTRIP', 'BLUE', 'SQUIRCLE',
                    true, true, false, false, false, false, false, ?, ?)
                """,
                UUID.randomUUID(), VISIBLE_TARGET_ID, VISIBLE_TARGET_ID, VISIBLE_TARGET_ID);

        ResponseEntity<String> response = get("/api/v1/users/" + VISIBLE_TARGET_ID, headers, String.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(response.getBody())
                .contains("\"realName\":\"林青春\"", "\"avatarAssetId\":\"72000000-0000-0000-0000-000000000001\"")
                .contains("\"type\":\"WECHAT\"", "lin****2026")
                .contains("\"className\":null", "\"graduationYear\":null", "\"currentCityCode\":null")
                .contains("\"currentStatus\":null", "\"bio\":null")
                .contains("\"cardStyle\":{", "\"background\":\"FILMSTRIP\"", "\"accent\":\"BLUE\"")
                .doesNotContain(
                        VISIBLE_WECHAT, HIDDEN_PHONE, "PHONE", "QQ", "87654321", "ciphertext", "encryptedValue",
                        "encryptionKeyId", "private-object-key", "visible@private.example", "passwordHash");

        ResponseEntity<String> list = get("/api/v1/users?page=1&pageSize=20", headers, String.class);
        assertThat(list.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(list.getBody()).doesNotContain("cardStyle");

        jdbcTemplate.update(
                """
                UPDATE users
                SET account_status = 'DISABLED', disabled_previous_status = 'ACTIVE', directory_visible = true
                WHERE id = ?
                """,
                DISABLED_ID);
        for (UUID hiddenId : List.of(HIDDEN_DIRECTORY_ID, PENDING_ID, DISABLED_ID, DELETED_ID)) {
            ResponseEntity<Map> hidden = get("/api/v1/users/" + hiddenId, headers, Map.class);
            assertThat(hidden.getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
            assertThat(hidden.getBody()).containsEntry("code", ApiResultCode.NOT_FOUND.getCode());
        }
    }

    @Test
    void ownProfileReadsDefaultsWithoutInsertAndCardStylePutFullyReplacesIt() {
        HttpHeaders headers = bearerHeaders("viewer@private.example");

        ResponseEntity<Map> initial = get("/api/v1/users/me", headers, Map.class);

        assertThat(initial.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat((Map<String, Object>) data(initial.getBody()).get("cardStyle"))
                .containsEntry("background", "GRAIN")
                .containsEntry("backgroundAssetId", null)
                .containsEntry("showAvatar", true);
        assertThat(jdbcTemplate.queryForObject(
                "SELECT count(*) FROM user_card_styles WHERE user_id = ?", Integer.class, VIEWER_ID)).isZero();

        Map<String, Object> request = Map.ofEntries(
                Map.entry("background", "CONTOUR"),
                Map.entry("accent", "GREEN"),
                Map.entry("avatarShape", "SQUIRCLE"),
                Map.entry("showAvatar", false),
                Map.entry("showRealNameBadge", false),
                Map.entry("showBio", false),
                Map.entry("showCity", true),
                Map.entry("showGraduationYear", false),
                Map.entry("showClassName", true),
                Map.entry("showCurrentStatus", false));
        ResponseEntity<Map> updated = restTemplate.exchange(
                url("/api/v1/users/me/card-style"), HttpMethod.PUT,
                new HttpEntity<>(request, headers), Map.class);

        assertThat(updated.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(data(updated.getBody()))
                .containsEntry("background", "CONTOUR")
                .containsEntry("accent", "GREEN")
                .containsEntry("avatarShape", "SQUIRCLE")
                .containsEntry("showAvatar", false)
                .containsEntry("showCity", true)
                .containsEntry("showCurrentStatus", false);
        assertThat(jdbcTemplate.queryForMap(
                """
                SELECT background, accent, avatar_shape, show_avatar, show_city, show_current_status
                FROM user_card_styles WHERE user_id = ? AND deleted_at IS NULL
                """,
                VIEWER_ID))
                .containsEntry("BACKGROUND", "CONTOUR")
                .containsEntry("ACCENT", "GREEN")
                .containsEntry("AVATAR_SHAPE", "SQUIRCLE")
                .containsEntry("SHOW_AVATAR", false)
                .containsEntry("SHOW_CITY", true)
                .containsEntry("SHOW_CURRENT_STATUS", false);
    }

    @Test
    void revealRejectsSelfInvalidUsersHiddenTargetsAndUnavailableContactsWithoutAudit() {
        HttpHeaders viewerHeaders = bearerHeaders("viewer@private.example");

        assertRevealStatus(VIEWER_ID, ContactType.WECHAT, viewerHeaders, HttpStatus.BAD_REQUEST);
        assertRevealStatus(HIDDEN_DIRECTORY_ID, ContactType.WECHAT, viewerHeaders, HttpStatus.NOT_FOUND);
        assertRevealStatus(PENDING_ID, ContactType.WECHAT, viewerHeaders, HttpStatus.NOT_FOUND);
        assertRevealStatus(VISIBLE_TARGET_ID, ContactType.PHONE, viewerHeaders, HttpStatus.NOT_FOUND);
        assertRevealStatus(VISIBLE_TARGET_ID, ContactType.QQ, viewerHeaders, HttpStatus.NOT_FOUND);

        HttpHeaders pendingHeaders = bearerHeaders("pending@private.example");
        assertRevealStatus(VISIBLE_TARGET_ID, ContactType.WECHAT, pendingHeaders, HttpStatus.FORBIDDEN);
        assertThat(auditCount()).isZero();
    }

    @Test
    void firstRevealReturnsOnlyRequestedPlaintextAuditsMaskedOriginAndSecondIsRateLimited() {
        HttpHeaders headers = bearerHeaders("viewer@private.example");
        headers.set(HttpHeaders.USER_AGENT, "directory-client/" + "x".repeat(600));

        ResponseEntity<String> first = reveal(VISIBLE_TARGET_ID, ContactType.WECHAT, headers, String.class);
        ResponseEntity<String> second = reveal(VISIBLE_TARGET_ID, ContactType.WECHAT, headers, String.class);

        assertThat(first.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(first.getBody())
                .contains("\"contactType\":\"WECHAT\"", "\"value\":\"" + VISIBLE_WECHAT + "\"", "\"displaySeconds\":60")
                .doesNotContain(HIDDEN_PHONE, "encryptedValue", "encryptionKeyId");
        assertThat(second.getStatusCode()).isEqualTo(HttpStatus.TOO_MANY_REQUESTS);
        assertThat(second.getBody()).doesNotContain(VISIBLE_WECHAT);
        assertThat(auditCount()).isEqualTo(1);
        Map<String, Object> audit = jdbcTemplate.queryForMap(
                "SELECT viewer_ip::text AS viewer_ip, user_agent FROM contact_view_logs");
        assertThat((String) audit.get("VIEWER_IP"))
                .matches("(?:\\d{1,3}\\.){3}0/24|[0-9a-f:]+/64");
        assertThat((String) audit.get("USER_AGENT")).hasSize(512);
    }

    @Test
    void utcDailyLimitRejectsTwentyFirstRevealAndDoesNotAuditFailure() {
        OffsetDateTime utcDayStart = FIXED_NOW.atOffset(ZoneOffset.UTC).toLocalDate()
                .atStartOfDay().atOffset(ZoneOffset.UTC);
        for (int index = 0; index < 20; index++) {
            jdbcTemplate.update(
                    """
                    INSERT INTO contact_view_logs (
                        id, viewer_id, target_user_id, contact_type, created_at
                    ) VALUES (?, ?, ?, 'QQ', ?)
                    """,
                    UUID.randomUUID(), VIEWER_ID, VISIBLE_TARGET_ID, utcDayStart.plusSeconds(index));
        }
        assertThat(jdbcTemplate.queryForObject(
                """
                SELECT count(*) FROM contact_view_logs
                WHERE viewer_id = ? AND created_at >= ? AND created_at < ?
                """,
                Integer.class,
                VIEWER_ID,
                utcDayStart,
                utcDayStart.plusDays(1))).isEqualTo(20);
        HttpHeaders headers = bearerHeaders("viewer@private.example");

        ResponseEntity<Map> response = reveal(SECOND_TARGET_ID, ContactType.EMAIL, headers, Map.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.TOO_MANY_REQUESTS);
        assertThat(auditCount()).isEqualTo(20);
    }

    @Test
    void concurrentRevealForSameViewerIsSerializedAndAuditedExactlyOnce() throws Exception {
        HttpHeaders headers = bearerHeaders("viewer@private.example");
        CountDownLatch ready = new CountDownLatch(2);
        CountDownLatch start = new CountDownLatch(1);
        ExecutorService executor = Executors.newFixedThreadPool(2);
        try {
            Future<ResponseEntity<String>> first = executor.submit(() -> concurrentReveal(headers, ready, start));
            Future<ResponseEntity<String>> second = executor.submit(() -> concurrentReveal(headers, ready, start));
            assertThat(ready.await(10, TimeUnit.SECONDS)).isTrue();
            start.countDown();

            List<HttpStatusCode> statuses = List.of(first.get(10, TimeUnit.SECONDS).getStatusCode(),
                    second.get(10, TimeUnit.SECONDS).getStatusCode());
            assertThat(statuses).containsExactlyInAnyOrder(HttpStatus.OK, HttpStatus.TOO_MANY_REQUESTS);
        } finally {
            start.countDown();
            executor.shutdownNow();
        }
        assertThat(auditCount()).isEqualTo(1);
    }

    @Test
    void revealWaitsForTargetDirectoryClosureAndNeverReturnsStalePlaintext() throws Exception {
        assertRevealWaitsForTargetMutation(
                "UPDATE users SET directory_visible = false WHERE id = ?",
                VISIBLE_TARGET_ID);
    }

    @Test
    void revealWaitsForContactRemovalAndNeverReturnsStalePlaintext() throws Exception {
        assertRevealWaitsForTargetMutation(
                "UPDATE user_contacts SET deleted_at = current_timestamp WHERE user_id = ? AND contact_type = 'WECHAT'",
                VISIBLE_TARGET_ID);
    }

    @Test
    void concurrentDifferentTargetsShareViewerDailyLimitAndOnlyOneSucceeds() throws Exception {
        OffsetDateTime utcDayStart = FIXED_NOW.atOffset(ZoneOffset.UTC).toLocalDate()
                .atStartOfDay().atOffset(ZoneOffset.UTC);
        for (int index = 0; index < 19; index++) {
            jdbcTemplate.update(
                    """
                    INSERT INTO contact_view_logs (id, viewer_id, target_user_id, contact_type, created_at)
                    VALUES (?, ?, ?, 'QQ', ?)
                    """,
                    UUID.randomUUID(), VIEWER_ID, HIDDEN_NAME_ID, utcDayStart.plusSeconds(index));
        }
        HttpHeaders headers = bearerHeaders("viewer@private.example");
        CountDownLatch ready = new CountDownLatch(2);
        CountDownLatch start = new CountDownLatch(1);
        ExecutorService executor = Executors.newFixedThreadPool(2);
        try {
            Future<ResponseEntity<String>> first = executor.submit(
                    () -> concurrentReveal(VISIBLE_TARGET_ID, ContactType.WECHAT, headers, ready, start));
            Future<ResponseEntity<String>> second = executor.submit(
                    () -> concurrentReveal(SECOND_TARGET_ID, ContactType.EMAIL, headers, ready, start));
            assertThat(ready.await(10, TimeUnit.SECONDS)).isTrue();
            start.countDown();
            assertThat(List.of(first.get(10, TimeUnit.SECONDS).getStatusCode(),
                    second.get(10, TimeUnit.SECONDS).getStatusCode()))
                    .containsExactlyInAnyOrder(HttpStatus.OK, HttpStatus.TOO_MANY_REQUESTS);
        } finally {
            start.countDown();
            executor.shutdownNow();
        }
        assertThat(auditCount()).isEqualTo(20);
    }

    @Test
    void deletionRequestImmediatelyRevokesOldJwtDirectoryAndAvatarVisibilityAndIsIdempotent() {
        HttpHeaders targetHeaders = bearerHeaders("visible@private.example");
        HttpHeaders viewerHeaders = bearerHeaders("viewer@private.example");

        ResponseEntity<Map> first = restTemplate.exchange(
                url("/api/v1/users/me/deletion-request"), HttpMethod.POST,
                new HttpEntity<>(targetHeaders), Map.class);
        ResponseEntity<Map> repeated = restTemplate.exchange(
                url("/api/v1/users/me/deletion-request"), HttpMethod.POST,
                new HttpEntity<>(targetHeaders), Map.class);

        assertThat(first.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(repeated.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(jdbcTemplate.queryForMap("""
                SELECT account_status, deletion_requested_at, directory_visible, show_real_name, show_avatar
                FROM users WHERE id = ?
                """, VISIBLE_TARGET_ID))
                .containsEntry("ACCOUNT_STATUS", "DELETED")
                .containsEntry("DIRECTORY_VISIBLE", false)
                .containsEntry("SHOW_REAL_NAME", false)
                .containsEntry("SHOW_AVATAR", false);
        assertThat(jdbcTemplate.queryForObject(
                "SELECT status FROM media_assets WHERE owner_id = ?", String.class, VISIBLE_TARGET_ID))
                .isEqualTo("PENDING_DELETE");

        assertThat(get("/api/v1/users/me", targetHeaders, Map.class).getStatusCode())
                .isEqualTo(HttpStatus.FORBIDDEN);
        assertThat(get("/api/v1/users/" + VISIBLE_TARGET_ID, viewerHeaders, Map.class).getStatusCode())
                .isEqualTo(HttpStatus.NOT_FOUND);
        assertThat(get("/api/v1/media/72000000-0000-0000-0000-000000000001/access-url",
                viewerHeaders, Map.class).getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
    }

    @Test
    void pendingAndRejectedCanGetAndPutOwnProfileWhileDisabledOldJwtIsRejected() {
        for (String email : List.of("pending@private.example", "rejected@private.example")) {
            HttpHeaders headers = bearerHeaders(email);
            assertThat(get("/api/v1/users/me", headers, Map.class).getStatusCode()).isEqualTo(HttpStatus.OK);

            Map<String, Object> request = Map.ofEntries(
                    Map.entry("nickname", "更新昵称"),
                    Map.entry("realName", "更新姓名"),
                    Map.entry("className", "计科一班"),
                    Map.entry("major", "计算机"),
                    Map.entry("graduationYear", 2024),
                    Map.entry("currentCityCode", "310100"),
                    Map.entry("currentStatus", "WORKING"),
                    Map.entry("bio", "更新后的本人资料"),
                    Map.entry("directoryVisible", false),
                    Map.entry("showRealName", false),
                    Map.entry("showAvatar", false));
            ResponseEntity<Map> updated = restTemplate.exchange(
                    url("/api/v1/users/me"), HttpMethod.PUT, new HttpEntity<>(request, headers), Map.class);

            assertThat(updated.getStatusCode()).isEqualTo(HttpStatus.OK);
            assertThat(data(updated.getBody())).containsEntry("nickname", "更新昵称");
        }

        HttpHeaders disabledHeaders = bearerHeaders("disabled@private.example");
        jdbcTemplate.update(
                "UPDATE users SET account_status = 'DISABLED', disabled_previous_status = 'ACTIVE' WHERE id = ?",
                DISABLED_ID);

        assertThat(get("/api/v1/users/me", disabledHeaders, Map.class).getStatusCode())
                .isEqualTo(HttpStatus.FORBIDDEN);
    }

    @Test
    void exclusiveProfileReadLockPreventsDisableFromCommittingMidRead() throws Exception {
        HttpHeaders headers = bearerHeaders("pending@private.example");
        CountDownLatch readingContacts = new CountDownLatch(1);
        CountDownLatch releaseRead = new CountDownLatch(1);
        CountDownLatch disableStarted = new CountDownLatch(1);
        doAnswer(invocation -> {
            readingContacts.countDown();
            awaitOrFail(releaseRead, "等待释放本人资料读取超时");
            return invocation.callRealMethod();
        }).when(contactRepository).findActiveByUserId(PENDING_ID);

        ExecutorService executor = Executors.newFixedThreadPool(2);
        try {
            Future<ResponseEntity<Map>> reading = executor.submit(
                    () -> get("/api/v1/users/me", headers, Map.class));
            assertThat(readingContacts.await(10, TimeUnit.SECONDS)).isTrue();
            Future<Integer> disabling = executor.submit(() -> jdbcTemplate.execute((ConnectionCallback<Integer>) connection -> {
                disableStarted.countDown();
                try (var statement = connection.prepareStatement("""
                        UPDATE users
                        SET account_status = 'DISABLED', disabled_previous_status = 'PENDING'
                        WHERE id = ?
                        """)) {
                    statement.setObject(1, PENDING_ID);
                    return statement.executeUpdate();
                }
            }));

            assertThat(disableStarted.await(10, TimeUnit.SECONDS)).isTrue();
            assertThatThrownBy(() -> disabling.get(300, TimeUnit.MILLISECONDS))
                    .isInstanceOf(TimeoutException.class);
            releaseRead.countDown();
            assertThat(reading.get(10, TimeUnit.SECONDS).getStatusCode()).isEqualTo(HttpStatus.OK);
            assertThat(disabling.get(10, TimeUnit.SECONDS)).isEqualTo(1);
        } finally {
            releaseRead.countDown();
            executor.shutdownNow();
        }

        assertThat(get("/api/v1/users/me", headers, Map.class).getStatusCode())
                .isEqualTo(HttpStatus.FORBIDDEN);
    }

    private void assertRevealWaitsForTargetMutation(String mutationSql, UUID mutationId) throws Exception {
        CountDownLatch mutated = new CountDownLatch(1);
        CountDownLatch releaseCommit = new CountDownLatch(1);
        ExecutorService executor = Executors.newFixedThreadPool(2);
        try {
            Future<?> mutation = executor.submit(() -> new TransactionTemplate(transactionManager).executeWithoutResult(status -> {
                jdbcTemplate.queryForObject(
                        "SELECT account_status FROM users WHERE id = ? FOR UPDATE", String.class, VISIBLE_TARGET_ID);
                jdbcTemplate.update(mutationSql, mutationId);
                mutated.countDown();
                awaitOrFail(releaseCommit, "等待提交目标隐私变更超时");
            }));
            assertThat(mutated.await(10, TimeUnit.SECONDS)).isTrue();
            Future<?> reveal = executor.submit(() -> directoryService.revealContact(
                    VIEWER_ID,
                    VISIBLE_TARGET_ID,
                    new ContactRevealRequest(ContactType.WECHAT),
                    "203.0.113.42",
                    "concurrency-test"));
            assertThatThrownBy(() -> reveal.get(300, TimeUnit.MILLISECONDS))
                    .isInstanceOf(TimeoutException.class);
            releaseCommit.countDown();
            mutation.get(10, TimeUnit.SECONDS);
            assertThatThrownBy(() -> reveal.get(10, TimeUnit.SECONDS))
                    .hasCauseInstanceOf(BusinessException.class);
        } finally {
            releaseCommit.countDown();
            executor.shutdownNow();
        }
        assertThat(auditCount()).isZero();
    }

    private ResponseEntity<String> concurrentReveal(
            UUID targetId,
            ContactType contactType,
            HttpHeaders headers,
            CountDownLatch ready,
            CountDownLatch start) throws InterruptedException {
        ready.countDown();
        assertThat(start.await(10, TimeUnit.SECONDS)).isTrue();
        return reveal(targetId, contactType, headers, String.class);
    }

    private static void awaitOrFail(CountDownLatch latch, String message) {
        try {
            if (!latch.await(10, TimeUnit.SECONDS)) {
                throw new AssertionError(message);
            }
        } catch (InterruptedException exception) {
            Thread.currentThread().interrupt();
            throw new AssertionError(message, exception);
        }
    }

    private ResponseEntity<String> concurrentReveal(
            HttpHeaders headers, CountDownLatch ready, CountDownLatch start) throws InterruptedException {
        ready.countDown();
        assertThat(start.await(10, TimeUnit.SECONDS)).isTrue();
        return reveal(VISIBLE_TARGET_ID, ContactType.WECHAT, headers, String.class);
    }

    private void insertContact(UUID userId, ContactType type, String plaintext, boolean visible, boolean deleted) {
        EncryptedContactValue encrypted = encryptionService.encrypt(plaintext);
        UserContactEntity contact = new UserContactEntity();
        contact.setId(UUID.randomUUID());
        contact.setUserId(userId);
        contact.setContactType(type);
        contact.setEncryptedValue(encrypted.ciphertext());
        contact.setEncryptionKeyId(encrypted.keyId());
        contact.setVisibleToActiveUsers(visible);
        contact.setCreatedAt(OffsetDateTime.now(ZoneOffset.UTC));
        contact.setUpdatedAt(OffsetDateTime.now(ZoneOffset.UTC));
        contact.setDeletedAt(deleted ? OffsetDateTime.now(ZoneOffset.UTC) : null);
        if (deleted) {
            jdbcTemplate.update(
                    """
                    INSERT INTO user_contacts (
                        id, user_id, contact_type, encrypted_value, encryption_key_id,
                        visible_to_active_users, created_at, updated_at, deleted_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    contact.getId(), userId, type.name(), encrypted.ciphertext(), encrypted.keyId(), visible,
                    contact.getCreatedAt(), contact.getUpdatedAt(), contact.getDeletedAt());
        } else {
            contactRepository.upsert(contact);
        }
    }

    private void assertRevealStatus(
            UUID targetId, ContactType type, HttpHeaders headers, HttpStatus expectedStatus) {
        assertThat(reveal(targetId, type, headers, Map.class).getStatusCode()).isEqualTo(expectedStatus);
    }

    private <T> ResponseEntity<T> reveal(
            UUID targetId, ContactType type, HttpHeaders headers, Class<T> responseType) {
        return restTemplate.exchange(
                url("/api/v1/users/" + targetId + "/contacts/reveal"),
                HttpMethod.POST,
                new HttpEntity<>(Map.of("contactType", type.name()), headers),
                responseType);
    }

    private <T> ResponseEntity<T> get(String path, HttpHeaders headers, Class<T> responseType) {
        return restTemplate.exchange(url(path), HttpMethod.GET, new HttpEntity<>(headers), responseType);
    }

    private ResponseEntity<Map> getDirectoryByKeyword(String keyword, HttpHeaders headers) {
        URI uri = UriComponentsBuilder.fromUriString(url("/api/v1/users"))
                .queryParam("keyword", keyword)
                .build()
                .encode()
                .toUri();
        return restTemplate.exchange(uri, HttpMethod.GET, new HttpEntity<>(headers), Map.class);
    }

    private HttpHeaders bearerHeaders(String email) {
        ResponseEntity<Map> loginResponse = restTemplate.postForEntity(
                url("/api/v1/auth/login"),
                Map.of("email", email, "password", "password123456"),
                Map.class);
        assertThat(loginResponse.getStatusCode()).isEqualTo(HttpStatus.OK);
        HttpHeaders headers = new HttpHeaders();
        headers.setBearerAuth((String) data(loginResponse.getBody()).get("accessToken"));
        return headers;
    }

    private int auditCount() {
        return jdbcTemplate.queryForObject("SELECT count(*) FROM contact_view_logs", Integer.class);
    }

    private String url(String path) {
        return "http://localhost:" + port + path;
    }

    private static List<Map<String, Object>> items(Map body) {
        return (List<Map<String, Object>>) data(body).get("items");
    }

    private static Map<String, Object> data(Map body) {
        assertThat(body).isNotNull();
        return (Map<String, Object>) body.get("data");
    }

    @TestConfiguration
    static class FixedClockConfiguration {

        @Bean
        @Primary
        Clock fixedDirectoryTestClock() {
            return Clock.fixed(FIXED_NOW, ZoneOffset.UTC);
        }
    }
}
