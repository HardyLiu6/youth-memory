package com.youthmemory.modules.activity;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.reset;

import com.youthmemory.modules.activity.repository.MemberActivityRepository;
import com.youthmemory.modules.activity.service.MemberActivityScope;
import com.youthmemory.modules.activity.service.MemberActivityType;
import com.youthmemory.modules.auth.service.JwtTokenService;
import com.youthmemory.modules.user.service.UserAccountSnapshot;
import com.youthmemory.support.PostgresTestContainerSupport;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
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
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;

/**
 * 使用真实 PostgreSQL 和 HTTP 边界验证可信成员动态。
 *
 * @author LJD
 */
@SpringBootTest(
        webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = {
            "debug=false",
            "app.admin.bootstrap.enabled=false",
            "app.admission.login-minute-limit=100",
            "app.admission.admin-write-minute-limit=100"
        })
@SuppressWarnings({"rawtypes", "unchecked", "null"}) // RestTemplate Map.class JSON boundary.
class MemberActivityApiIntegrationTest extends PostgresTestContainerSupport {

    private static final UUID VIEWER_ID = UUID.fromString("91000000-0000-0000-0000-000000000001");
    private static final UUID ACTOR_ID = UUID.fromString("91000000-0000-0000-0000-000000000002");
    private static final UUID ADMIN_ID = UUID.fromString("91000000-0000-0000-0000-000000000003");
    private static final UUID INACTIVE_ID = UUID.fromString("91000000-0000-0000-0000-000000000004");
    private static final String PASSWORD_HASH =
            "$2a$10$9y8gNrjkh25TcuWz4Erh8Onv3fASoIsBxG3SZtc8xyN0Kgl/AUrl2";

    @LocalServerPort
    private int port;

    @Autowired
    private TestRestTemplate restTemplate;

    @Autowired
    private JdbcTemplate jdbc;

    @Autowired
    private JwtTokenService jwtTokenService;

    @MockitoSpyBean
    private MemberActivityRepository activityRepository;

    @DynamicPropertySource
    static void postgresProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", POSTGRES::getJdbcUrl);
        registry.add("spring.datasource.username", POSTGRES::getUsername);
        registry.add("spring.datasource.password", POSTGRES::getPassword);
        registry.add("spring.datasource.driver-class-name", POSTGRES::getDriverClassName);
        registry.add("spring.flyway.enabled", () -> true);
    }

    @BeforeEach
    void seedUsers() {
        reset(activityRepository);
        jdbc.execute("TRUNCATE TABLE users CASCADE");
        jdbc.update("""
                INSERT INTO users (
                    id, real_name, nickname, email_normalized, password_hash, role, account_status,
                    current_city_code, current_status, directory_visible, show_real_name, show_avatar,
                    disabled_previous_status, disabled_at
                ) VALUES
                    (?, '查看成员', '查看成员', 'activity-viewer@example.com', ?, 'USER', 'ACTIVE',
                        '310100', 'WORKING', true, false, false, NULL, NULL),
                    (?, '动态成员', '动态成员', 'activity-actor@example.com', ?, 'USER', 'ACTIVE',
                        '310100', 'WORKING', true, false, false, NULL, NULL),
                    (?, '治理管理员', '治理管理员', 'activity-admin@example.com', ?, 'ADMIN', 'ACTIVE',
                        '310100', 'WORKING', false, false, false, NULL, NULL),
                    (?, '失效成员', '失效成员', 'activity-inactive@example.com', ?, 'USER', 'DISABLED',
                        '310100', 'WORKING', true, false, false, 'ACTIVE', current_timestamp)
                """,
                VIEWER_ID, PASSWORD_HASH,
                ACTOR_ID, PASSWORD_HASH,
                ADMIN_ID, PASSWORD_HASH,
                INACTIVE_ID, PASSWORD_HASH);
    }

    @AfterEach
    void restoreDistrictFixture() {
        jdbc.update("UPDATE district_catalog SET enabled = true WHERE district_code = '310115'");
    }

    @Test
    void activeOnlyEndpointSortsAndPagesCurrentSafeProjections() {
        UUID newest = insertEvent(
                ACTOR_ID, "PROFILE_UPDATED", "DIRECTORY", "2026-07-29T08:03:00Z", null);
        UUID second = insertEvent(
                ACTOR_ID, "PROFILE_PUBLISHED", "DIRECTORY", "2026-07-29T08:02:00Z", null);
        insertEvent(ACTOR_ID, "CONTACTS_UPDATED", "DIRECTORY", "2026-07-29T08:01:00Z", null);
        insertEvent(ACTOR_ID, "FOOD_MAP_UPDATED", "FOOD_MAP", "2026-07-29T08:00:00Z", null);
        insertEvent(ACTOR_ID, "PROFILE_UPDATED", "DIRECTORY", "2026-07-29T07:59:00Z",
                "2026-07-29T08:04:00Z");
        insertEvent(INACTIVE_ID, "PROFILE_UPDATED", "DIRECTORY", "2026-07-29T08:05:00Z", null);

        ResponseEntity<Map> anonymous = getActivities(new HttpHeaders(), 1, 2);
        ResponseEntity<Map> inactive = getActivities(staleInactiveHeaders(), 1, 2);
        ResponseEntity<Map> firstPage = getActivities(bearerHeaders("activity-viewer@example.com"), 1, 2);
        ResponseEntity<Map> secondPage = getActivities(bearerHeaders("activity-viewer@example.com"), 2, 2);

        assertThat(anonymous.getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
        assertThat(inactive.getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
        assertThat(firstPage.getStatusCode()).isEqualTo(HttpStatus.OK);
        Map<String, Object> firstData = data(firstPage);
        assertThat(firstData).containsEntry("page", 1).containsEntry("pageSize", 2).containsEntry("total", 2);
        List<Map<String, Object>> firstItems = (List<Map<String, Object>>) firstData.get("items");
        assertThat(firstItems).extracting(item -> item.get("id"))
                .containsExactly(newest.toString(), second.toString());
        assertThat(firstItems).allSatisfy(item -> {
            assertThat(item).containsOnlyKeys(
                    "id", "activityType", "actorDisplayName", "cityName",
                    "availabilityStatus", "createdAt");
            assertThat(item.toString()).doesNotContain(
                    "activity-actor@example.com", "password", "contact", "location", "message", ACTOR_ID.toString());
        });
        assertThat(data(secondPage)).containsEntry("total", 2);
        assertThat((List<?>) data(secondPage).get("items")).isEmpty();
    }

    @Test
    void profileContactAndMapWritesProduceEventsOnlyForRealPublicChanges() {
        HttpHeaders actor = bearerHeaders("activity-actor@example.com");

        Map<String, Object> profile = profileBody("动态成员新昵称", true, false, false);
        assertThat(exchange("/api/v1/users/me", HttpMethod.PUT, profile, actor).getStatusCode())
                .isEqualTo(HttpStatus.OK);
        assertThat(exchange("/api/v1/users/me", HttpMethod.PUT, profile, actor).getStatusCode())
                .isEqualTo(HttpStatus.OK);

        Map<String, Object> contacts = Map.of("contacts", List.of(Map.of(
                "type", "WECHAT", "value", "activity_contact_2026", "visibleToActiveUsers", true)));
        assertThat(exchange("/api/v1/users/me/contacts", HttpMethod.PUT, contacts, actor).getStatusCode())
                .isEqualTo(HttpStatus.OK);
        assertThat(exchange("/api/v1/users/me/contacts", HttpMethod.PUT, contacts, actor).getStatusCode())
                .isEqualTo(HttpStatus.OK);

        Map<String, Object> joined = mapBody("OPEN_TO_MEET", true);
        assertThat(exchange("/api/v1/food-map/me", HttpMethod.PUT, joined, actor).getStatusCode())
                .isEqualTo(HttpStatus.OK);
        assertThat(exchange("/api/v1/food-map/me", HttpMethod.PUT, joined, actor).getStatusCode())
                .isEqualTo(HttpStatus.OK);
        assertThat(exchange(
                "/api/v1/food-map/me",
                HttpMethod.PUT,
                mapBody("LIMITED_AVAILABILITY", true),
                actor).getStatusCode()).isEqualTo(HttpStatus.OK);

        assertThat(jdbc.queryForList("""
                SELECT activity_type FROM member_activity_events
                WHERE actor_user_id = ? ORDER BY created_at, id
                """, String.class, ACTOR_ID))
                .containsExactly(
                        "PROFILE_UPDATED",
                        "CONTACTS_UPDATED",
                        "FOOD_MAP_JOINED",
                        "FOOD_MAP_STATUS_CHANGED");
    }

    @Test
    void privateOnlyProfileChangeDoesNotProduceAnEvent() {
        jdbc.update("UPDATE users SET show_real_name = false WHERE id = ?", ACTOR_ID);
        HttpHeaders actor = bearerHeaders("activity-actor@example.com");

        assertThat(exchange(
                "/api/v1/users/me",
                HttpMethod.PUT,
                privateNameOnlyProfileBody("仅私下变化的姓名"),
                actor).getStatusCode()).isEqualTo(HttpStatus.OK);

        assertThat(eventCount(ACTOR_ID)).isZero();
    }

    @Test
    void contactWithdrawalsDoNotPublishAndNoPublicContactSuppressesOldEvents() {
        HttpHeaders actor = bearerHeaders("activity-actor@example.com");
        Map<String, Object> twoPublicContacts = Map.of("contacts", List.of(
                Map.of("type", "WECHAT", "value", "activity_wechat", "visibleToActiveUsers", true),
                Map.of("type", "QQ", "value", "12345678", "visibleToActiveUsers", true)));
        assertThat(exchange(
                "/api/v1/users/me/contacts", HttpMethod.PUT, twoPublicContacts, actor).getStatusCode())
                .isEqualTo(HttpStatus.OK);
        assertThat(eventTypes(ACTOR_ID)).containsExactly("CONTACTS_UPDATED");

        Map<String, Object> hideOneButKeepOnePublic = Map.of("contacts", List.of(
                Map.of("type", "WECHAT", "value", "activity_wechat", "visibleToActiveUsers", true),
                Map.of("type", "QQ", "value", "12345678", "visibleToActiveUsers", false)));
        assertThat(exchange(
                "/api/v1/users/me/contacts", HttpMethod.PUT, hideOneButKeepOnePublic, actor).getStatusCode())
                .isEqualTo(HttpStatus.OK);
        assertThat(eventTypes(ACTOR_ID)).containsExactly("CONTACTS_UPDATED");

        Map<String, Object> deleteHiddenButKeepOnePublic = Map.of("contacts", List.of(
                Map.of("type", "WECHAT", "value", "activity_wechat", "visibleToActiveUsers", true)));
        assertThat(exchange(
                "/api/v1/users/me/contacts", HttpMethod.PUT, deleteHiddenButKeepOnePublic, actor).getStatusCode())
                .isEqualTo(HttpStatus.OK);
        assertThat(eventTypes(ACTOR_ID)).containsExactly("CONTACTS_UPDATED");

        Map<String, Object> hideLastPublic = Map.of("contacts", List.of(
                Map.of("type", "WECHAT", "value", "activity_wechat", "visibleToActiveUsers", false)));
        assertThat(exchange(
                "/api/v1/users/me/contacts", HttpMethod.PUT, hideLastPublic, actor).getStatusCode())
                .isEqualTo(HttpStatus.OK);
        assertThat(eventTypes(ACTOR_ID)).containsExactly("CONTACTS_UPDATED");
        assertThat(suppressedCount(ACTOR_ID)).isEqualTo(1);

        Map<String, Object> publishChangedValue = Map.of("contacts", List.of(
                Map.of("type", "WECHAT", "value", "activity_wechat_new", "visibleToActiveUsers", true)));
        assertThat(exchange(
                "/api/v1/users/me/contacts", HttpMethod.PUT, publishChangedValue, actor).getStatusCode())
                .isEqualTo(HttpStatus.OK);
        assertThat(eventTypes(ACTOR_ID)).containsExactly("CONTACTS_UPDATED", "CONTACTS_UPDATED");

        Map<String, Object> updatePublicValue = Map.of("contacts", List.of(
                Map.of("type", "WECHAT", "value", "activity_wechat_latest", "visibleToActiveUsers", true)));
        assertThat(exchange(
                "/api/v1/users/me/contacts", HttpMethod.PUT, updatePublicValue, actor).getStatusCode())
                .isEqualTo(HttpStatus.OK);
        assertThat(eventTypes(ACTOR_ID))
                .containsExactly("CONTACTS_UPDATED", "CONTACTS_UPDATED", "CONTACTS_UPDATED");
    }

    @Test
    void publicContactUpdatePublishesOnFoodMapWhenDirectoryIsClosed() {
        HttpHeaders actor = bearerHeaders("activity-actor@example.com");
        jdbc.update("UPDATE users SET directory_visible = false WHERE id = ?", ACTOR_ID);
        insertVisibleProfile();

        assertThat(exchange(
                "/api/v1/users/me/contacts",
                HttpMethod.PUT,
                Map.of("contacts", List.of(
                        Map.of(
                                "type", "WECHAT",
                                "value", "activity_wechat",
                                "visibleToActiveUsers", true))),
                actor).getStatusCode()).isEqualTo(HttpStatus.OK);

        assertThat(jdbc.queryForObject("""
                SELECT visibility_scope FROM member_activity_events
                WHERE actor_user_id = ? AND activity_type = 'CONTACTS_UPDATED'
                """, String.class, ACTOR_ID)).isEqualTo("ANY_MEMBER_SURFACE");
        ResponseEntity<Map> response =
                getActivities(bearerHeaders("activity-viewer@example.com"), 1, 4);
        assertThat(data(response)).containsEntry("total", 1);
    }

    @Test
    void profileFieldWithdrawalsDoNotPublishButOtherPublicChangesStillDo() {
        HttpHeaders actor = bearerHeaders("activity-actor@example.com");
        assertThat(exchange(
                "/api/v1/users/me",
                HttpMethod.PUT,
                profileBody("动态成员", true, true, true),
                actor).getStatusCode()).isEqualTo(HttpStatus.OK);
        int beforeWithdrawal = eventCount(ACTOR_ID);
        insertEvent(ACTOR_ID, "AVATAR_UPDATED", "ANY_MEMBER_SURFACE", "2026-07-29T08:00:00Z", null);

        assertThat(exchange(
                "/api/v1/users/me",
                HttpMethod.PUT,
                profileBody("动态成员", true, false, false),
                actor).getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(eventCount(ACTOR_ID)).isEqualTo(beforeWithdrawal + 1);
        assertThat(suppressedCount(ACTOR_ID)).isEqualTo(1);

        jdbc.update(
                "UPDATE users SET show_real_name = true, show_avatar = true WHERE id = ?",
                ACTOR_ID);
        int beforeWithdrawalWithUpdate = eventCount(ACTOR_ID);
        insertEvent(ACTOR_ID, "AVATAR_UPDATED", "ANY_MEMBER_SURFACE", "2026-07-29T08:01:00Z", null);
        assertThat(exchange(
                "/api/v1/users/me",
                HttpMethod.PUT,
                profileBody("公开昵称变化", true, false, false),
                actor).getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(eventCount(ACTOR_ID)).isEqualTo(beforeWithdrawalWithUpdate + 2);
        assertThat(eventTypeCount(ACTOR_ID, "PROFILE_UPDATED")).isEqualTo(1);
        assertThat(suppressedCount(ACTOR_ID)).isEqualTo(2);

        int beforeGrant = eventCount(ACTOR_ID);
        assertThat(exchange(
                "/api/v1/users/me",
                HttpMethod.PUT,
                profileBody("公开昵称变化", true, true, false),
                actor).getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(eventCount(ACTOR_ID)).isEqualTo(beforeGrant + 1);
        assertThat(eventTypeCount(ACTOR_ID, "PROFILE_VISIBILITY_UPDATED")).isEqualTo(2);
    }

    @Test
    void foodMapPrecisionDowngradeDoesNotPublishUnlessOtherPublicContentChanges() {
        HttpHeaders actor = bearerHeaders("activity-actor@example.com");
        assertThat(exchange(
                "/api/v1/food-map/me",
                HttpMethod.PUT,
                mapBody("PRECISE", "OPEN_TO_MEET", "周末可约", true),
                actor).getStatusCode()).isEqualTo(HttpStatus.OK);
        int beforeDowngrade = eventCount(ACTOR_ID);

        assertThat(exchange(
                "/api/v1/food-map/me",
                HttpMethod.PUT,
                mapBody("DISTRICT", "OPEN_TO_MEET", "周末可约", true),
                actor).getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(eventCount(ACTOR_ID)).isEqualTo(beforeDowngrade);

        assertThat(exchange(
                "/api/v1/food-map/me",
                HttpMethod.PUT,
                mapBody("CITY", "OPEN_TO_MEET", "晚餐可约", true),
                actor).getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(eventCount(ACTOR_ID)).isEqualTo(beforeDowngrade + 1);
        assertThat(eventTypeCount(ACTOR_ID, "FOOD_MAP_UPDATED")).isEqualTo(1);
    }

    @Test
    void eventFailureRollsBackBusinessMutationAndInsertedEvent() {
        doAnswer(invocation -> {
            invocation.callRealMethod();
            throw new IllegalStateException("forced activity failure");
        }).when(activityRepository).recordIfVisible(
                org.mockito.ArgumentMatchers.eq(ACTOR_ID),
                org.mockito.ArgumentMatchers.any(),
                org.mockito.ArgumentMatchers.any());
        HttpHeaders actor = bearerHeaders("activity-actor@example.com");

        ResponseEntity<Map> response = exchange(
                "/api/v1/users/me",
                HttpMethod.PUT,
                profileBody("回滚昵称", true, false, false),
                actor);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.INTERNAL_SERVER_ERROR);
        assertThat(jdbc.queryForObject(
                "SELECT nickname FROM users WHERE id = ?", String.class, ACTOR_ID)).isEqualTo("动态成员");
        assertThat(eventCount(ACTOR_ID)).isZero();
    }

    @Test
    void privacyAndGovernanceWithdrawalsSuppressPermanentlyWithoutPublishingWithdrawalEvents() {
        HttpHeaders actor = bearerHeaders("activity-actor@example.com");
        HttpHeaders admin = bearerHeaders("activity-admin@example.com");
        UUID profileId = insertVisibleProfile();
        insertEvent(ACTOR_ID, "PROFILE_UPDATED", "DIRECTORY", "2026-07-29T08:00:00Z", null);
        insertEvent(ACTOR_ID, "FOOD_MAP_UPDATED", "FOOD_MAP", "2026-07-29T08:01:00Z", null);
        insertEvent(ACTOR_ID, "AVATAR_UPDATED", "ANY_MEMBER_SURFACE", "2026-07-29T08:02:00Z", null);

        assertThat(exchange(
                "/api/v1/users/me",
                HttpMethod.PUT,
                profileBody("动态成员", false, false, false),
                actor).getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(exchange(
                "/api/v1/users/me",
                HttpMethod.PUT,
                profileBody("动态成员", true, false, false),
                actor).getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(suppressedCount(ACTOR_ID)).isEqualTo(2);

        assertThat(exchange(
                "/api/v1/food-map/me/visibility",
                HttpMethod.PATCH,
                Map.of("visible", false),
                actor).getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(exchange(
                "/api/v1/food-map/me",
                HttpMethod.PUT,
                mapBody("OPEN_TO_MEET", true),
                actor).getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(suppressedCount(ACTOR_ID)).isEqualTo(3);

        insertEvent(ACTOR_ID, "FOOD_MAP_UPDATED", "FOOD_MAP", "2026-07-29T08:03:00Z", null);
        assertThat(exchange(
                "/api/v1/admin/food-map-profiles/" + profileId,
                HttpMethod.PATCH,
                Map.of("action", "HIDE", "reason", "隐私治理"),
                admin).getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(exchange(
                "/api/v1/admin/food-map-profiles/" + profileId,
                HttpMethod.PATCH,
                Map.of("action", "RESTORE", "reason", "复核恢复"),
                admin).getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(suppressedCount(ACTOR_ID)).isEqualTo(5);

        insertEvent(ACTOR_ID, "PROFILE_UPDATED", "DIRECTORY", "2026-07-29T08:04:00Z", null);
        assertThat(exchange(
                "/api/v1/admin/users/" + ACTOR_ID,
                HttpMethod.PATCH,
                Map.of("action", "DISABLE", "reason", "账号治理"),
                admin).getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(exchange(
                "/api/v1/admin/users/" + ACTOR_ID,
                HttpMethod.PATCH,
                Map.of("action", "ENABLE", "reason", "复核恢复"),
                admin).getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(suppressedCount(ACTOR_ID)).isEqualTo(7);

        assertThat(eventTypes(ACTOR_ID))
                .containsExactlyInAnyOrder(
                        "PROFILE_UPDATED", "FOOD_MAP_UPDATED", "AVATAR_UPDATED",
                        "PROFILE_PUBLISHED", "FOOD_MAP_JOINED", "FOOD_MAP_UPDATED", "PROFILE_UPDATED");
    }

    @Test
    void anySurfaceEventSurvivesDirectoryWithdrawalUntilFoodMapAlsoCloses() {
        HttpHeaders actor = bearerHeaders("activity-actor@example.com");
        insertVisibleProfile();
        insertEvent(ACTOR_ID, "AVATAR_UPDATED", "ANY_MEMBER_SURFACE", "2026-07-29T08:00:00Z", null);

        assertThat(exchange(
                "/api/v1/users/me",
                HttpMethod.PUT,
                profileBody("动态成员", false, false, true),
                actor).getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(suppressedCount(ACTOR_ID)).isZero();

        assertThat(exchange(
                "/api/v1/food-map/me/visibility",
                HttpMethod.PATCH,
                Map.of("visible", false),
                actor).getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(suppressedCount(ACTOR_ID)).isEqualTo(1);
    }

    @Test
    void anySurfaceEventSurvivesFoodMapWithdrawalUntilDirectoryAlsoCloses() {
        HttpHeaders actor = bearerHeaders("activity-actor@example.com");
        insertVisibleProfile();
        insertEvent(ACTOR_ID, "AVATAR_UPDATED", "ANY_MEMBER_SURFACE", "2026-07-29T08:00:00Z", null);

        assertThat(exchange(
                "/api/v1/food-map/me/visibility",
                HttpMethod.PATCH,
                Map.of("visible", false),
                actor).getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(suppressedCount(ACTOR_ID)).isZero();

        assertThat(exchange(
                "/api/v1/users/me",
                HttpMethod.PUT,
                profileBody("动态成员", false, false, true),
                actor).getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(suppressedCount(ACTOR_ID)).isEqualTo(1);
    }

    @Test
    void deletionSuppressesAllEventsAndRetryDoesNotCreateAnEvent() {
        insertEvent(ACTOR_ID, "PROFILE_UPDATED", "DIRECTORY", "2026-07-29T08:00:00Z", null);
        insertEvent(ACTOR_ID, "FOOD_MAP_UPDATED", "FOOD_MAP", "2026-07-29T08:01:00Z", null);
        HttpHeaders actor = bearerHeaders("activity-actor@example.com");

        assertThat(exchange(
                "/api/v1/users/me/deletion-request", HttpMethod.POST, null, actor).getStatusCode())
                .isEqualTo(HttpStatus.OK);
        assertThat(exchange(
                "/api/v1/users/me/deletion-request", HttpMethod.POST, null, actor).getStatusCode())
                .isEqualTo(HttpStatus.OK);

        assertThat(suppressedCount(ACTOR_ID)).isEqualTo(2);
        assertThat(eventCount(ACTOR_ID)).isEqualTo(2);
    }

    @Test
    void foodMapActivitiesRequireEnabledSameCityDistrictAtReadAndWriteTime() {
        UUID profileId = insertVisibleControlledProfile("DISTRICT", "310100", "310115");
        insertEvent(ACTOR_ID, "FOOD_MAP_UPDATED", "FOOD_MAP", "2026-07-29T08:00:00Z", null);
        HttpHeaders viewer = bearerHeaders("activity-viewer@example.com");

        assertThat(data(getActivities(viewer, 1, 10))).containsEntry("total", 1);
        assertThat(activityRepository.recordIfVisible(
                ACTOR_ID, MemberActivityType.FOOD_MAP_UPDATED, MemberActivityScope.FOOD_MAP)).isTrue();

        jdbc.update("UPDATE district_catalog SET enabled = false WHERE district_code = '310115'");
        assertThat(data(getActivities(viewer, 1, 10))).containsEntry("total", 0);
        int eventCountBeforeInvalidWrite = eventCount(ACTOR_ID);
        assertThat(activityRepository.recordIfVisible(
                ACTOR_ID, MemberActivityType.FOOD_MAP_UPDATED, MemberActivityScope.FOOD_MAP)).isFalse();
        assertThat(eventCount(ACTOR_ID)).isEqualTo(eventCountBeforeInvalidWrite);

        jdbc.update("UPDATE district_catalog SET enabled = true WHERE district_code = '310115'");
        jdbc.update("UPDATE food_map_profiles SET city_code = '110100' WHERE id = ?", profileId);
        assertThat(data(getActivities(viewer, 1, 10))).containsEntry("total", 0);
        assertThat(activityRepository.recordIfVisible(
                ACTOR_ID, MemberActivityType.FOOD_MAP_UPDATED, MemberActivityScope.FOOD_MAP)).isFalse();
    }

    @Test
    void invalidFoodMapDistrictCannotSupplyAnySurfaceCityOrAvailabilityProjection() {
        insertVisibleControlledProfile("DISTRICT", "310100", "310115");
        jdbc.update("UPDATE users SET current_city_code = '110100' WHERE id = ?", ACTOR_ID);
        insertEvent(ACTOR_ID, "PROFILE_UPDATED", "ANY_MEMBER_SURFACE", "2026-07-29T08:00:00Z", null);
        HttpHeaders viewer = bearerHeaders("activity-viewer@example.com");

        Map<String, Object> validItem = ((List<Map<String, Object>>) data(getActivities(viewer, 1, 10))
                .get("items")).getFirst();
        assertThat(validItem)
                .containsEntry("cityName", "上海市")
                .containsEntry("availabilityStatus", "OPEN_TO_MEET");

        jdbc.update("UPDATE district_catalog SET enabled = false WHERE district_code = '310115'");
        Map<String, Object> invalidItem = ((List<Map<String, Object>>) data(getActivities(viewer, 1, 10))
                .get("items")).getFirst();
        assertThat(invalidItem)
                .containsEntry("cityName", "北京市")
                .containsEntry("availabilityStatus", null);
        jdbc.update("UPDATE district_catalog SET enabled = true WHERE district_code = '310115'");
    }

    @Test
    void cityAndEnabledPreciseProfilesRemainEligibleForFoodMapActivities() {
        UUID profileId = insertVisibleProfile();
        insertEvent(ACTOR_ID, "FOOD_MAP_UPDATED", "FOOD_MAP", "2026-07-29T08:00:00Z", null);
        HttpHeaders viewer = bearerHeaders("activity-viewer@example.com");

        jdbc.update("UPDATE district_catalog SET enabled = false WHERE district_code = '310115'");
        assertThat(data(getActivities(viewer, 1, 10))).containsEntry("total", 1);
        assertThat(activityRepository.recordIfVisible(
                ACTOR_ID, MemberActivityType.FOOD_MAP_UPDATED, MemberActivityScope.FOOD_MAP)).isTrue();

        jdbc.update("UPDATE district_catalog SET enabled = true WHERE district_code = '310115'");
        jdbc.update("""
                UPDATE food_map_profiles
                SET district_code = '310115', location_precision = 'PRECISE',
                    location_lat = 31.2304000, location_lng = 121.4737000,
                    location_text = '上海市 · 浦东新区 · 公司'
                WHERE id = ?
                """, profileId);
        assertThat(data(getActivities(viewer, 1, 10))).containsEntry("total", 2);
        assertThat(activityRepository.recordIfVisible(
                ACTOR_ID, MemberActivityType.FOOD_MAP_UPDATED, MemberActivityScope.FOOD_MAP)).isTrue();
    }

    private UUID insertVisibleProfile() {
        return jdbc.queryForObject("""
                INSERT INTO food_map_profiles (
                    user_id, city_code, location_precision, availability_status, visible,
                    moderation_status, privacy_policy_version, privacy_confirmed_at, created_by, updated_by
                ) VALUES (?, '310100', 'CITY', 'OPEN_TO_MEET', true, 'NORMAL',
                    '2026-07-v1', current_timestamp, ?, ?)
                RETURNING id
                """, UUID.class, ACTOR_ID, ACTOR_ID, ACTOR_ID);
    }

    private UUID insertVisibleControlledProfile(String precision, String cityCode, String districtCode) {
        return jdbc.queryForObject("""
                INSERT INTO food_map_profiles (
                    user_id, city_code, district_code, location_precision, location_lat, location_lng, location_text,
                    availability_status, visible, moderation_status, privacy_policy_version, privacy_confirmed_at,
                    created_by, updated_by
                ) VALUES (?, ?, ?, ?, 31.2304000, 121.4737000, '上海市 · 浦东新区',
                    'OPEN_TO_MEET', true, 'NORMAL', '2026-07-v1', current_timestamp, ?, ?)
                RETURNING id
                """, UUID.class, ACTOR_ID, cityCode, districtCode, precision, ACTOR_ID, ACTOR_ID);
    }

    private UUID insertEvent(
            UUID actorId, String type, String scope, String createdAt, String suppressedAt) {
        return jdbc.queryForObject("""
                INSERT INTO member_activity_events (
                    actor_user_id, activity_type, visibility_scope, created_at, suppressed_at
                ) VALUES (?, ?, ?, ?::timestamptz, ?::timestamptz)
                RETURNING id
                """, UUID.class, actorId, type, scope, createdAt, suppressedAt);
    }

    private HttpHeaders bearerHeaders(String email) {
        ResponseEntity<Map> login = restTemplate.postForEntity(
                url("/api/v1/auth/login"),
                Map.of("email", email, "password", "password123456"),
                Map.class);
        assertThat(login.getStatusCode()).isEqualTo(HttpStatus.OK);
        HttpHeaders headers = new HttpHeaders();
        headers.setBearerAuth((String) ((Map<?, ?>) login.getBody().get("data")).get("accessToken"));
        return headers;
    }

    private HttpHeaders staleInactiveHeaders() {
        String token = jwtTokenService.issueToken(new UserAccountSnapshot(
                INACTIVE_ID, "activity-inactive@example.com", "USER", "ACTIVE", null)).accessToken();
        HttpHeaders headers = new HttpHeaders();
        headers.setBearerAuth(token);
        return headers;
    }

    private ResponseEntity<Map> getActivities(HttpHeaders headers, int page, int pageSize) {
        return restTemplate.exchange(
                url("/api/v1/activities?page=" + page + "&pageSize=" + pageSize),
                HttpMethod.GET,
                new HttpEntity<>(headers),
                Map.class);
    }

    private ResponseEntity<Map> exchange(
            String path, HttpMethod method, Object body, HttpHeaders headers) {
        return restTemplate.exchange(url(path), method, new HttpEntity<>(body, headers), Map.class);
    }

    private String url(String path) {
        return "http://localhost:" + port + path;
    }

    private static Map<String, Object> profileBody(
            String nickname, boolean directoryVisible, boolean showRealName, boolean showAvatar) {
        return profileBodyWithRealName("动态成员", nickname, directoryVisible, showRealName, showAvatar);
    }

    private static Map<String, Object> profileBodyWithRealName(
            String realName, String nickname, boolean directoryVisible, boolean showRealName, boolean showAvatar) {
        return Map.ofEntries(
                Map.entry("nickname", nickname),
                Map.entry("realName", realName),
                Map.entry("className", "计科一班"),
                Map.entry("major", "计算机科学与技术"),
                Map.entry("graduationYear", 2026),
                Map.entry("currentCityCode", "310100"),
                Map.entry("currentStatus", "WORKING"),
                Map.entry("bio", "公开简介"),
                Map.entry("directoryVisible", directoryVisible),
                Map.entry("showRealName", showRealName),
                Map.entry("showAvatar", showAvatar));
    }

    private static Map<String, Object> privateNameOnlyProfileBody(String realName) {
        return Map.ofEntries(
                Map.entry("nickname", "动态成员"),
                Map.entry("realName", realName),
                Map.entry("currentCityCode", "310100"),
                Map.entry("currentStatus", "WORKING"),
                Map.entry("directoryVisible", true),
                Map.entry("showRealName", false),
                Map.entry("showAvatar", false));
    }

    private static Map<String, Object> mapBody(String availabilityStatus, boolean visible) {
        return mapBody("CITY", availabilityStatus, "周末可约", visible);
    }

    private static Map<String, Object> mapBody(
            String precision, String availabilityStatus, String message, boolean visible) {
        java.math.BigDecimal latitude = "CITY".equals(precision)
                ? null
                : new java.math.BigDecimal("31.2304000");
        java.math.BigDecimal longitude = "CITY".equals(precision)
                ? null
                : new java.math.BigDecimal("121.4737000");
        String locationText = "CITY".equals(precision) ? null : "上海 · 黄浦";
        Map<String, Object> result = new java.util.LinkedHashMap<>();
        result.put("cityCode", "310100");
        result.put("locationPrecision", precision);
        if (latitude != null) {
            result.put("districtCode", "310115");
            result.put("locationLat", latitude);
            result.put("locationLng", longitude);
            result.put("locationText", locationText);
            if ("PRECISE".equals(precision)) {
                result.put("markerLabel", "黄浦江边");
            }
        }
        result.put("availabilityStatus", availabilityStatus);
        result.put("foodTags", List.of("COFFEE"));
        result.put("message", message);
        result.put("visible", visible);
        result.put("privacyPolicyVersion", "2026-07-v1");
        return Map.copyOf(result);
    }

    private Map<String, Object> data(ResponseEntity<Map> response) {
        return (Map<String, Object>) response.getBody().get("data");
    }

    private int eventCount(UUID actorId) {
        return jdbc.queryForObject(
                "SELECT count(*) FROM member_activity_events WHERE actor_user_id = ?",
                Integer.class,
                actorId);
    }

    private int suppressedCount(UUID actorId) {
        return jdbc.queryForObject("""
                SELECT count(*) FROM member_activity_events
                WHERE actor_user_id = ? AND suppressed_at IS NOT NULL
                """, Integer.class, actorId);
    }

    private int eventTypeCount(UUID actorId, String activityType) {
        return jdbc.queryForObject("""
                SELECT count(*) FROM member_activity_events
                WHERE actor_user_id = ? AND activity_type = ?
                """, Integer.class, actorId, activityType);
    }

    private List<String> eventTypes(UUID actorId) {
        return jdbc.queryForList("""
                SELECT activity_type FROM member_activity_events
                WHERE actor_user_id = ? ORDER BY created_at, id
                """, String.class, actorId);
    }
}
