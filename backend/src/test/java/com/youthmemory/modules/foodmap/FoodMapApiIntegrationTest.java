package com.youthmemory.modules.foodmap;

import static org.assertj.core.api.Assertions.assertThat;

import com.youthmemory.support.PostgresTestContainerSupport;
import com.youthmemory.modules.user.service.ContactEncryptionService;
import com.youthmemory.modules.user.service.EncryptedContactValue;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;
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
import org.springframework.test.context.jdbc.Sql;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = {"app.admin.bootstrap.enabled=false", "app.food-map.privacy-policy-version=2026-07-v1",
                "app.admission.login-minute-limit=100"})
@Sql(scripts = "/db/testdata/food-map-api.sql")
@SuppressWarnings({"rawtypes", "unchecked", "null"}) // RestTemplate Map.class JSON boundary.
class FoodMapApiIntegrationTest extends PostgresTestContainerSupport {

    private static final String MAP_OWNER_ID = "82000000-0000-0000-0000-000000000002";
    private static final String MAP_OPEN_ID = "82000000-0000-0000-0000-000000000003";
    private static final String MAP_OLD_ID = "82000000-0000-0000-0000-000000000005";
    private static final String MAP_HIDDEN_ID = "82000000-0000-0000-0000-000000000006";

    @LocalServerPort
    private int port;

    @Autowired
    private TestRestTemplate restTemplate;

    @Autowired
    private JdbcTemplate jdbcTemplate;

    @Autowired
    private ContactEncryptionService contactEncryptionService;

    @BeforeEach
    void encryptVisibleContactFixture() {
        EncryptedContactValue encrypted = contactEncryptionService.encrypt("linqing2026");
        jdbcTemplate.update(
                "UPDATE user_contacts SET encrypted_value = ?, encryption_key_id = ? WHERE contact_type = 'WECHAT'",
                encrypted.ciphertext(), encrypted.keyId());
    }

    @DynamicPropertySource
    static void postgresProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", POSTGRES::getJdbcUrl);
        registry.add("spring.datasource.username", POSTGRES::getUsername);
        registry.add("spring.datasource.password", POSTGRES::getPassword);
        registry.add("spring.datasource.driver-class-name", POSTGRES::getDriverClassName);
        registry.add("spring.flyway.enabled", () -> "true");
    }

    @Test
    void citiesAndOptionsExposeControlledContractToActiveUsers() {
        HttpHeaders headers = bearerHeaders("map-viewer@example.com");

        ResponseEntity<Map> cities = get("/api/v1/cities", headers);
        assertThat(cities.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat((List<Map<String, Object>>) cities.getBody().get("data"))
                .extracting(item -> item.get("cityCode"))
                .containsExactly("110100", "310100")
                .doesNotContain("440100");

        ResponseEntity<Map> options = get("/api/v1/food-map/options", headers);
        assertThat(options.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(data(options)).containsEntry("privacyPolicyVersion", "2026-07-v1");
        assertThat((List<?>) data(options).get("availabilityStatuses")).hasSize(3);
        assertThat((List<?>) data(options).get("foodTags")).hasSize(8);
    }

    @Test
    void districtsExposeOnlyEnabledRowsToActiveUsers() {
        HttpHeaders headers = bearerHeaders("map-old@example.com");

        ResponseEntity<Map> districts = get("/api/v1/cities/310100/districts", headers);

        assertThat(districts.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat((List<Map<String, Object>>) districts.getBody().get("data"))
                .singleElement()
                .satisfies(item -> assertThat(item)
                        .containsEntry("cityCode", "310100")
                        .containsEntry("cityName", "上海市")
                        .containsEntry("districtCode", "310115")
                        .containsEntry("districtName", "浦东新区"));
        assertThat(get("/api/v1/cities/310100/districts", bearerHeaders("map-pending@example.com"))
                .getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
        assertThat(get("/api/v1/cities/999999/districts", headers).getStatusCode())
                .isEqualTo(HttpStatus.NOT_FOUND);
        assertThat(get("/api/v1/cities/440100/districts", headers).getStatusCode())
                .isEqualTo(HttpStatus.NOT_FOUND);
    }

    @Test
    void cityAggregationAppliesUnifiedVisibilityPredicateAndFilters() {
        HttpHeaders headers = bearerHeaders("map-viewer@example.com");

        ResponseEntity<Map> all = get("/api/v1/food-map/cities", headers);
        List<Map<String, Object>> rows = (List<Map<String, Object>>) all.getBody().get("data");
        assertThat(rows).singleElement().satisfies(row -> assertThat(row)
                .containsEntry("cityCode", "310100")
                .containsEntry("visibleMemberCount", 2)
                .containsEntry("openToMeetCount", 2)
                .containsEntry("coffeeCount", 1));

        ResponseEntity<Map> filtered = get(
                "/api/v1/food-map/cities?status=OPEN_TO_MEET&tag=COFFEE", headers);
        List<Map<String, Object>> filteredRows = (List<Map<String, Object>>) filtered.getBody().get("data");
        assertThat(filteredRows).singleElement().satisfies(row -> assertThat(row)
                .containsEntry("visibleMemberCount", 1)
                .containsEntry("openToMeetCount", 1)
                .containsEntry("coffeeCount", 1));
    }

    @Test
    void membersFilterPaginateAndRespectIdentityLocationAndContactPrivacy() {
        HttpHeaders headers = bearerHeaders("map-viewer@example.com");
        ResponseEntity<Map> response = get(
                "/api/v1/food-map/members?cityCode=310100&keyword=星&tag=COFFEE&page=1&pageSize=10", headers);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        Map<String, Object> page = data(response);
        assertThat(page).containsEntry("page", 1).containsEntry("pageSize", 10).containsEntry("total", 1);
        Map<String, Object> member = ((List<Map<String, Object>>) page.get("items")).getFirst();
        assertThat(member)
                .containsEntry("nickname", "星河")
                .containsEntry("realName", null)
                .containsEntry("districtCode", null)
                .containsEntry("locationText", null)
                .containsEntry("locationLat", null)
                .containsEntry("locationLng", null);
        assertThat(member.toString()).doesNotContain("map-owner@example.com", "121.5000000", "31.2300000");
        assertThat((List<Map<String, Object>>) member.get("contacts"))
                .singleElement().satisfies(contact -> assertThat(contact.get("maskedValue")).isEqualTo("lin****2026"));
    }

    @Test
    void membersCanExcludeViewerFromItemsAndTotal() {
        HttpHeaders headers = bearerHeaders("map-owner@example.com");

        Map<String, Object> included = data(get(
                "/api/v1/food-map/members?cityCode=310100&page=1&pageSize=10", headers));
        Map<String, Object> excluded = data(get(
                "/api/v1/food-map/members?cityCode=310100&excludeSelf=true&page=1&pageSize=10", headers));

        assertThat(included).containsEntry("total", 2);
        assertThat(excluded).containsEntry("total", 1);
        assertThat((List<Map<String, Object>>) excluded.get("items"))
                .noneMatch(member -> "星河".equals(member.get("nickname")));
    }

    @Test
    void publicMemberDetailProjectsOnlyCurrentVisibleFoodMapDataWithoutDirectoryVisibility() {
        jdbcTemplate.update("UPDATE users SET directory_visible=false WHERE id=?", java.util.UUID.fromString(MAP_OWNER_ID));
        jdbcTemplate.update("UPDATE users SET directory_visible=false WHERE id=?", java.util.UUID.fromString(MAP_OPEN_ID));
        jdbcTemplate.update("""
                UPDATE food_map_profiles
                SET district_code='310115', location_precision='PRECISE',
                    location_lat=31.2200000, location_lng=121.4800000,
                    location_text='上海市 · 浦东新区 · 公司', privacy_policy_version='2026-07-v1'
                WHERE user_id=?
                """, java.util.UUID.fromString(MAP_OLD_ID));
        HttpHeaders headers = bearerHeaders("map-viewer@example.com");

        Map<String, Object> city = data(get("/api/v1/food-map/members/" + MAP_OWNER_ID, headers));
        Map<String, Object> district = data(get("/api/v1/food-map/members/" + MAP_OPEN_ID, headers));
        Map<String, Object> precise = data(get("/api/v1/food-map/members/" + MAP_OLD_ID, headers));

        assertPublicMemberDetailFields(city);
        assertPublicMemberDetailFields(district);
        assertPublicMemberDetailFields(precise);
        assertThat(city).containsEntry("userId", MAP_OWNER_ID)
                .containsEntry("locationPrecision", "CITY")
                .containsEntry("districtCode", null)
                .containsEntry("locationText", null)
                .containsEntry("locationLat", null)
                .containsEntry("locationLng", null);
        assertThat(district).containsEntry("userId", MAP_OPEN_ID)
                .containsEntry("locationPrecision", "DISTRICT")
                .containsEntry("districtCode", "310115")
                .containsEntry("locationText", "上海市 · 浦东新区")
                .containsEntry("locationLat", null)
                .containsEntry("locationLng", null);
        assertThat(precise).containsEntry("userId", MAP_OLD_ID)
                .containsEntry("locationPrecision", "PRECISE")
                .containsEntry("districtCode", "310115")
                .containsEntry("locationText", "上海市 · 浦东新区 · 公司")
                .containsEntry("locationLat", 31.22)
                .containsEntry("locationLng", 121.48);
    }

    @Test
    void publicMemberDetailMapsMissingAndEveryNonPublicTargetToTheSameNotFoundResponse() {
        HttpHeaders headers = bearerHeaders("map-viewer@example.com");
        ResponseEntity<Map> missingResponse = get(
                "/api/v1/food-map/members/00000000-0000-0000-0000-000000000000", headers);
        assertThat(missingResponse.getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
        Map<String, Object> missing = missingResponse.getBody();

        jdbcTemplate.update("UPDATE users SET account_status='PENDING' WHERE id=?", java.util.UUID.fromString(MAP_OWNER_ID));
        assertNotFoundPublicMember(headers, MAP_OWNER_ID, missing);
        jdbcTemplate.update("UPDATE users SET account_status='ACTIVE' WHERE id=?", java.util.UUID.fromString(MAP_OWNER_ID));

        jdbcTemplate.update("UPDATE food_map_profiles SET visible=false WHERE user_id=?", java.util.UUID.fromString(MAP_OWNER_ID));
        assertNotFoundPublicMember(headers, MAP_OWNER_ID, missing);
        jdbcTemplate.update("UPDATE food_map_profiles SET visible=true WHERE user_id=?", java.util.UUID.fromString(MAP_OWNER_ID));

        jdbcTemplate.update("UPDATE food_map_profiles SET moderation_status='HIDDEN', hidden_at=current_timestamp WHERE user_id=?",
                java.util.UUID.fromString(MAP_OWNER_ID));
        assertNotFoundPublicMember(headers, MAP_OWNER_ID, missing);
        jdbcTemplate.update("UPDATE food_map_profiles SET moderation_status='NORMAL', hidden_at=null WHERE user_id=?",
                java.util.UUID.fromString(MAP_OWNER_ID));

        jdbcTemplate.update("UPDATE food_map_profiles SET privacy_policy_version='old-v1' WHERE user_id=?",
                java.util.UUID.fromString(MAP_OWNER_ID));
        assertNotFoundPublicMember(headers, MAP_OWNER_ID, missing);
        jdbcTemplate.update("UPDATE food_map_profiles SET privacy_policy_version='2026-07-v1' WHERE user_id=?",
                java.util.UUID.fromString(MAP_OWNER_ID));

        jdbcTemplate.update("UPDATE food_map_profiles SET city_code='110100' WHERE user_id=?",
                java.util.UUID.fromString(MAP_OPEN_ID));
        assertNotFoundPublicMember(headers, MAP_OPEN_ID, missing);
        jdbcTemplate.update("UPDATE food_map_profiles SET city_code='310100' WHERE user_id=?",
                java.util.UUID.fromString(MAP_OPEN_ID));

        jdbcTemplate.update("UPDATE food_map_profiles SET deleted_at=current_timestamp WHERE user_id=?",
                java.util.UUID.fromString(MAP_OWNER_ID));
        assertNotFoundPublicMember(headers, MAP_OWNER_ID, missing);
    }

    @Test
    void publicMemberDetailRequiresAnActiveViewer() {
        assertThat(get("/api/v1/food-map/members/" + MAP_OWNER_ID, bearerHeaders("map-pending@example.com"))
                .getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
    }

    @Test
    void districtMembersExposeControlledTextWithoutCoordinatesAndLegacyRowsAreExcluded() {
        insertLegacyDistrictProfile();
        HttpHeaders headers = bearerHeaders("map-old@example.com");

        Map<String, Object> page = data(get(
                "/api/v1/food-map/members?cityCode=310100&page=1&pageSize=10", headers));
        List<Map<String, Object>> members = (List<Map<String, Object>>) page.get("items");

        assertThat(members).noneMatch(member -> "遗留区级".equals(member.get("nickname")));
        assertThat(members).filteredOn(member -> "晨光".equals(member.get("nickname")))
                .singleElement()
                .satisfies(member -> assertThat(member)
                        .containsEntry("districtCode", "310115")
                        .containsEntry("locationText", "上海市 · 浦东新区")
                        .containsEntry("locationLat", null)
                        .containsEntry("locationLng", null));
    }

    @Test
    void disabledDistrictHidesStoredDistrictAndPreciseProfilesFromAllPublicReads() {
        jdbcTemplate.update("""
                UPDATE food_map_profiles
                SET district_code='310115', location_precision='PRECISE',
                    location_lat=31.2100000, location_lng=121.4900000,
                    location_text='上海市 · 浦东新区 · 公司'
                WHERE user_id=(SELECT id FROM users WHERE email_normalized='map-owner@example.com')
                """);
        jdbcTemplate.update("UPDATE district_catalog SET enabled=false WHERE district_code='310115'");
        HttpHeaders headers = bearerHeaders("map-viewer@example.com");
        ResponseEntity<Map> missingResponse = get(
                "/api/v1/food-map/members/00000000-0000-0000-0000-000000000000", headers);
        assertThat(missingResponse.getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
        Map<String, Object> missing = missingResponse.getBody();

        assertThat((List<Map<String, Object>>) get("/api/v1/food-map/cities", headers).getBody().get("data"))
                .isEmpty();
        Map<String, Object> members = data(get(
                "/api/v1/food-map/members?cityCode=310100&page=1&pageSize=10", headers));
        assertThat(members).containsEntry("total", 0);
        assertThat((List<?>) members.get("items")).isEmpty();
        assertNotFoundPublicMember(headers, MAP_HIDDEN_ID, missing);
        assertNotFoundPublicMember(headers, MAP_OWNER_ID, missing);
    }

    @Test
    void cityDistrictMismatchInStoredProfileIsExcludedFromAggregationAndMembers() {
        jdbcTemplate.update("""
                UPDATE food_map_profiles
                SET city_code='110100'
                WHERE user_id=(SELECT id FROM users WHERE email_normalized='map-open@example.com')
                """);
        HttpHeaders headers = bearerHeaders("map-viewer@example.com");

        List<Map<String, Object>> aggregations = (List<Map<String, Object>>)
                get("/api/v1/food-map/cities", headers).getBody().get("data");
        assertThat(aggregations).noneMatch(row -> "110100".equals(row.get("cityCode")));
        Map<String, Object> members = data(get(
                "/api/v1/food-map/members?cityCode=110100&page=1&pageSize=10", headers));
        assertThat(members).containsEntry("total", 0);
        assertThat((List<?>) members.get("items")).isEmpty();
    }

    @Test
    void nonActiveUsersAndInvalidQueriesCannotReadMapData() {
        assertThat(get("/api/v1/food-map/cities", bearerHeaders("map-pending@example.com")).getStatusCode())
                .isEqualTo(HttpStatus.FORBIDDEN);
        HttpHeaders headers = bearerHeaders("map-viewer@example.com");
        for (String path : List.of(
                "/api/v1/food-map/members",
                "/api/v1/food-map/members?cityCode=999999",
                "/api/v1/food-map/members?cityCode=310100&page=0",
                "/api/v1/food-map/cities?status=INVALID",
                "/api/v1/food-map/cities?tag=INVALID")) {
            assertThat(get(path, headers).getStatusCode()).as(path)
                    .isIn(HttpStatus.BAD_REQUEST, HttpStatus.NOT_FOUND);
        }
    }

    @Test
    void myProfileDefaultsAndRequiresCurrentPrivacyConfirmationWhenEnabling() {
        HttpHeaders headers = bearerHeaders("map-viewer@example.com");
        ResponseEntity<Map> empty = get("/api/v1/food-map/me", headers);
        assertThat(data(empty)).containsEntry("visible", false)
                .containsEntry("locationPrecision", "CITY")
                .containsEntry("moderationStatus", "NORMAL");

        Map<String, Object> payload = new java.util.LinkedHashMap<>();
        payload.put("cityCode", "110100");
        payload.put("locationPrecision", "CITY");
        payload.put("locationLat", 39.9);
        payload.put("locationLng", 116.4);
        payload.put("districtCode", "310115");
        payload.put("markerLabel", "不应保存的标记");
        payload.put("locationText", "不应保存的精确位置");
        payload.put("availabilityStatus", "OPEN_TO_MEET");
        payload.put("foodTags", List.of("COFFEE", "CITY_WALK"));
        payload.put("message", "周末可以一起吃饭");
        payload.put("visible", true);
        assertThat(put("/api/v1/food-map/me", headers, payload).getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);

        payload.put("privacyPolicyVersion", "2026-07-v1");
        ResponseEntity<Map> saved = put("/api/v1/food-map/me", headers, payload);
        assertThat(saved.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(data(saved)).containsEntry("cityCode", "110100")
                .containsEntry("locationLat", null).containsEntry("locationLng", null)
                .containsEntry("districtCode", null).containsEntry("locationText", null).containsEntry("visible", true)
                .containsEntry("privacyPolicyVersion", "2026-07-v1");
        assertThat((List<Object>) data(saved).get("foodTags")).containsExactly("CITY_WALK", "COFFEE");
        assertThat(data(saved).get("privacyConfirmedAt")).isNotNull();
        assertThat(storedProfile("map-viewer@example.com"))
                .containsEntry("district_code", null)
                .containsEntry("location_lat", null)
                .containsEntry("location_lng", null)
                .containsEntry("location_text", null);
    }

    @Test
    void profileUpdateValidatesLocationTagsAndContactBearingMessage() {
        HttpHeaders headers = bearerHeaders("map-viewer@example.com");
        Map<String, Object> base = new java.util.LinkedHashMap<>();
        base.put("cityCode", "310100");
        base.put("locationPrecision", "DISTRICT");
        base.put("availabilityStatus", "LIMITED_AVAILABILITY");
        base.put("foodTags", List.of("COFFEE", "COFFEE"));
        base.put("visible", false);
        assertThat(put("/api/v1/food-map/me", headers, base).getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);

        base.put("foodTags", List.of("COFFEE"));
        assertThat(put("/api/v1/food-map/me", headers, base).getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        base.put("districtCode", "310115");
        base.put("locationLat", 31.22);
        base.put("locationLng", 121.48);
        base.put("message", "微信: abcdef88");
        assertThat(put("/api/v1/food-map/me", headers, base).getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        base.put("message", "提前约就好");
        assertThat(put("/api/v1/food-map/me", headers, base).getStatusCode()).isEqualTo(HttpStatus.OK);
    }

    @Test
    void districtUpdateIgnoresLegacyLocationTextAndUsesControlledCatalogNames() {
        HttpHeaders headers = bearerHeaders("map-old@example.com");
        Map<String, Object> payload = new java.util.LinkedHashMap<>();
        payload.put("cityCode", "310100");
        payload.put("districtCode", "310115");
        payload.put("locationPrecision", "DISTRICT");
        payload.put("locationLat", 31.22);
        payload.put("locationLng", 121.48);
        payload.put("markerLabel", "不应进入区级文本");
        payload.put("locationText", "陆家嘴某号楼 13900000000");
        payload.put("availabilityStatus", "OPEN_TO_MEET");
        payload.put("foodTags", List.of("COFFEE"));
        payload.put("visible", true);
        payload.put("privacyPolicyVersion", "2026-07-v1");

        ResponseEntity<Map> saved = put("/api/v1/food-map/me", headers, payload);

        assertThat(saved.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(data(saved)).containsEntry("districtCode", "310115")
                .containsEntry("locationText", "上海市 · 浦东新区");
        assertThat(storedProfile("map-old@example.com"))
                .containsEntry("district_code", "310115")
                .containsEntry("location_text", "上海市 · 浦东新区");
        assertThat(data(get("/api/v1/food-map/me", headers)))
                .containsEntry("locationText", "上海市 · 浦东新区");
        Map<String, Object> memberPage = data(get(
                "/api/v1/food-map/members?cityCode=310100&keyword=旧版", bearerHeaders("map-open@example.com")));
        assertThat((List<Map<String, Object>>) memberPage.get("items"))
                .singleElement()
                .satisfies(member -> assertThat(member)
                        .containsEntry("districtCode", "310115")
                        .containsEntry("locationText", "上海市 · 浦东新区")
                        .containsEntry("locationLat", null)
                        .containsEntry("locationLng", null));
    }

    @Test
    void districtMustBeEnabledAndBelongToSelectedCity() {
        HttpHeaders headers = bearerHeaders("map-hidden@example.com");
        Map<String, Object> payload = validNonCityPayload("DISTRICT");

        payload.put("districtCode", "110101");
        assertThat(put("/api/v1/food-map/me", headers, payload).getStatusCode())
                .isEqualTo(HttpStatus.BAD_REQUEST);

        payload.put("districtCode", "999999");
        assertThat(put("/api/v1/food-map/me", headers, payload).getStatusCode())
                .isEqualTo(HttpStatus.BAD_REQUEST);

        payload.put("districtCode", "310104");
        assertThat(put("/api/v1/food-map/me", headers, payload).getStatusCode())
                .isEqualTo(HttpStatus.BAD_REQUEST);
    }

    @Test
    void preciseMarkerLabelIsTrimmedBoundedAndUsedInServerGeneratedText() {
        HttpHeaders headers = bearerHeaders("map-open@example.com");
        Map<String, Object> payload = validNonCityPayload("PRECISE");
        payload.put("markerLabel", "  公司  ");
        payload.put("visible", true);
        payload.put("privacyPolicyVersion", "2026-07-v1");

        ResponseEntity<Map> saved = put("/api/v1/food-map/me", headers, payload);

        assertThat(saved.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(data(saved)).containsEntry("districtCode", "310115")
                .containsEntry("locationText", "上海市 · 浦东新区 · 公司");
        Map<String, Object> memberPage = data(get(
                "/api/v1/food-map/members?cityCode=310100&keyword=晨光", bearerHeaders("map-old@example.com")));
        assertThat((List<Map<String, Object>>) memberPage.get("items"))
                .singleElement()
                .satisfies(member -> assertThat(member)
                        .containsEntry("districtCode", "310115")
                        .containsEntry("locationText", "上海市 · 浦东新区 · 公司")
                        .containsEntry("locationLat", 31.22)
                        .containsEntry("locationLng", 121.48));

        payload.put("markerLabel", "   ");
        assertThat(put("/api/v1/food-map/me", headers, payload).getStatusCode())
                .isEqualTo(HttpStatus.BAD_REQUEST);
        payload.put("markerLabel", "点".repeat(81));
        assertThat(put("/api/v1/food-map/me", headers, payload).getStatusCode())
                .isEqualTo(HttpStatus.BAD_REQUEST);
    }

    @Test
    void preciseProfileReusesOnlySameLocationTextWhenMarkerLabelIsOmitted() {
        HttpHeaders headers = bearerHeaders("map-old@example.com");
        Map<String, Object> payload = validNonCityPayload("PRECISE");
        payload.put("markerLabel", "公司");

        ResponseEntity<Map> created = put("/api/v1/food-map/me", headers, payload);

        assertThat(created.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(data(created)).containsEntry("locationText", "上海市 · 浦东新区 · 公司");

        payload.put("locationLat", 31.2200000);
        payload.put("locationLng", 121.4800000);
        payload.remove("markerLabel");
        payload.put("message", "只改留言");
        payload.put("locationText", "恶意旧位置文本");
        ResponseEntity<Map> reused = put("/api/v1/food-map/me", headers, payload);

        assertThat(reused.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(data(reused)).containsEntry("locationText", "上海市 · 浦东新区 · 公司")
                .containsEntry("message", "只改留言");
        assertThat(storedProfile("map-old@example.com"))
                .containsEntry("location_text", "上海市 · 浦东新区 · 公司");

        payload.put("locationLat", 31.23);
        assertThat(put("/api/v1/food-map/me", headers, payload).getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);

        payload.put("locationLat", 31.2200000);
        payload.put("markerLabel", "   ");
        assertThat(put("/api/v1/food-map/me", headers, payload).getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);

        payload.put("markerLabel", "新公司");
        ResponseEntity<Map> renamed = put("/api/v1/food-map/me", headers, payload);
        assertThat(renamed.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(data(renamed)).containsEntry("locationText", "上海市 · 浦东新区 · 新公司");
    }

    @Test
    void v6LegacyPreciseProfileWithoutDistrictCannotReuseTextWhenDistrictIsSupplied() {
        jdbcTemplate.update("""
                UPDATE food_map_profiles
                SET district_code=null, location_precision='PRECISE',
                    location_lat=31.2200000, location_lng=121.4800000,
                    location_text='世纪大道100号 联系方式 13900000000', visible=false
                WHERE user_id=(SELECT id FROM users WHERE email_normalized='map-old@example.com')
                """);
        HttpHeaders ownerHeaders = bearerHeaders("map-old@example.com");
        Map<String, Object> before = storedProfile("map-old@example.com");
        Map<String, Object> payload = validNonCityPayload("PRECISE");

        ResponseEntity<Map> rejected = put("/api/v1/food-map/me", ownerHeaders, payload);

        assertThat(rejected.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(rejected.getBody()).containsEntry("message", "精确标记点名称不能为空且不能超过80字");
        assertThat(storedProfile("map-old@example.com")).containsAllEntriesOf(before);
        Map<String, Object> publicMembers = data(get(
                "/api/v1/food-map/members?cityCode=310100&keyword=旧版", bearerHeaders("map-viewer@example.com")));
        assertThat(publicMembers).containsEntry("total", 0);
        assertThat(publicMembers.toString()).doesNotContain("世纪大道100号", "13900000000");
    }

    @Test
    void visibleCityProfileRequiresFreshConfirmationBeforeUpgradingPrecision() {
        HttpHeaders headers = bearerHeaders("map-owner@example.com");
        OffsetDateTime originalConfirmedAt = OffsetDateTime.parse("2026-06-01T08:00:00Z");
        jdbcTemplate.update("""
                UPDATE food_map_profiles
                SET privacy_confirmed_at = ?
                WHERE user_id = (SELECT id FROM users WHERE email_normalized = ?)
                """, originalConfirmedAt, "map-owner@example.com");
        Map<String, Object> payload = new java.util.LinkedHashMap<>();
        payload.put("cityCode", "310100");
        payload.put("locationPrecision", "DISTRICT");
        payload.put("districtCode", "310115");
        payload.put("locationLat", 31.2304);
        payload.put("locationLng", 121.4737);
        payload.put("availabilityStatus", "OPEN_TO_MEET");
        payload.put("foodTags", List.of("COFFEE"));
        payload.put("message", "一起喝咖啡");
        payload.put("visible", true);

        assertThat(put("/api/v1/food-map/me", headers, payload).getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(storedPrecision("map-owner@example.com")).isEqualTo("CITY");
        assertThat(storedConfirmationTime("map-owner@example.com")).isEqualTo(originalConfirmedAt);

        payload.put("privacyPolicyVersion", "2026-07-v1");
        ResponseEntity<Map> upgraded = put("/api/v1/food-map/me", headers, payload);

        assertThat(upgraded.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(data(upgraded)).containsEntry("locationPrecision", "DISTRICT")
                .containsEntry("districtCode", "310115")
                .containsEntry("locationText", "上海市 · 浦东新区")
                .containsEntry("privacyPolicyVersion", "2026-07-v1");
        assertThat(storedPrecision("map-owner@example.com")).isEqualTo("DISTRICT");
        assertThat(storedConfirmationTime("map-owner@example.com")).isAfter(originalConfirmedAt);
    }

    @Test
    void visibilityPatchPreservesProfileFieldsAndDoesNotRestoreAdminHiddenState() {
        Integer auditCountBefore = adminAuditCount();
        HttpHeaders openHeaders = bearerHeaders("map-open@example.com");
        Map<String, Object> before = storedProfile("map-open@example.com");
        before.remove("visible");
        List<String> beforeTags = storedTags("map-open@example.com");

        ResponseEntity<Map> closed = patch(
                "/api/v1/food-map/me/visibility", openHeaders, Map.of("visible", false));

        assertThat(closed.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(data(closed)).containsEntry("visible", false)
                .containsEntry("locationPrecision", "DISTRICT")
                .containsEntry("districtCode", "310115")
                .containsEntry("locationText", "上海市 · 浦东新区")
                .containsEntry("moderationStatus", "NORMAL");
        Map<String, Object> after = storedProfile("map-open@example.com");
        assertThat(after).containsAllEntriesOf(before).containsEntry("visible", false);
        assertThat(storedTags("map-open@example.com")).isEqualTo(beforeTags);

        HttpHeaders hiddenHeaders = bearerHeaders("map-hidden@example.com");
        Map<String, Object> hiddenAuditBefore = storedHiddenAudit("map-hidden@example.com");
        ResponseEntity<Map> hidden = patch(
                "/api/v1/food-map/me/visibility", hiddenHeaders, Map.of("visible", false));
        assertThat(data(hidden)).containsEntry("visible", false).containsEntry("moderationStatus", "HIDDEN");
        assertThat(storedProfile("map-hidden@example.com")).containsEntry("moderation_status", "HIDDEN");
        assertThat(storedHiddenAudit("map-hidden@example.com")).isEqualTo(hiddenAuditBefore);
        assertThat(adminAuditCount()).isEqualTo(auditCountBefore);

        assertThat(patch("/api/v1/food-map/me/visibility", openHeaders, Map.of("visible", true)).getStatusCode())
                .isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(patch("/api/v1/food-map/me/visibility", bearerHeaders("map-viewer@example.com"),
                Map.of("visible", false)).getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
    }

    private ResponseEntity<Map> get(String path, HttpHeaders headers) {
        return restTemplate.exchange(url(path), HttpMethod.GET, new HttpEntity<>(headers), Map.class);
    }

    private static void assertPublicMemberDetailFields(Map<String, Object> detail) {
        assertThat(detail).containsOnlyKeys(
                "userId", "nickname", "avatarAssetId", "cityCode", "districtCode", "locationPrecision",
                "locationLat", "locationLng", "locationText", "availabilityStatus", "foodTags", "message",
                "updatedAt");
        assertThat(detail).doesNotContainKeys("realName", "contacts", "email", "emailNormalized", "passwordHash");
    }

    private void assertNotFoundPublicMember(HttpHeaders headers, String targetId, Map<String, Object> missing) {
        ResponseEntity<Map> response = get("/api/v1/food-map/members/" + targetId, headers);
        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
        assertThat(response.getBody()).containsEntry("code", missing.get("code"))
                .containsEntry("message", missing.get("message"))
                .containsEntry("data", missing.get("data"))
                .doesNotContainKeys("email", "emailNormalized", "realName", "locationText", "locationLat", "locationLng");
    }

    private ResponseEntity<Map> put(String path, HttpHeaders headers, Map<String, Object> body) {
        return restTemplate.exchange(url(path), HttpMethod.PUT, new HttpEntity<>(body, headers), Map.class);
    }

    private ResponseEntity<Map> patch(String path, HttpHeaders headers, Map<String, Object> body) {
        return restTemplate.exchange(url(path), HttpMethod.PATCH, new HttpEntity<>(body, headers), Map.class);
    }

    private Map<String, Object> storedProfile(String email) {
        return jdbcTemplate.queryForMap("""
                SELECT city_code, district_code, location_precision, location_lat, location_lng, location_text,
                       availability_status, message, moderation_status, privacy_policy_version,
                       privacy_confirmed_at, visible
                FROM food_map_profiles
                WHERE user_id = (SELECT id FROM users WHERE email_normalized = ?)
                """, email);
    }

    private List<String> storedTags(String email) {
        return jdbcTemplate.queryForList("""
                SELECT tag FROM food_map_profile_tags
                WHERE profile_id = (
                    SELECT id FROM food_map_profiles
                    WHERE user_id = (SELECT id FROM users WHERE email_normalized = ?)
                ) AND deleted_at IS NULL
                ORDER BY tag
                """, String.class, email);
    }

    private Map<String, Object> storedHiddenAudit(String email) {
        return jdbcTemplate.queryForMap("""
                SELECT moderation_status, hidden_at, hidden_by
                FROM food_map_profiles
                WHERE user_id = (SELECT id FROM users WHERE email_normalized = ?)
                """, email);
    }

    private Integer adminAuditCount() {
        return jdbcTemplate.queryForObject("SELECT COUNT(*) FROM admin_audit_logs", Integer.class);
    }

    private void insertLegacyDistrictProfile() {
        jdbcTemplate.update("""
                INSERT INTO users (id,real_name,nickname,email_normalized,password_hash,role,account_status,
                    directory_visible,show_real_name,show_avatar,current_city_code)
                VALUES ('82000000-0000-0000-0000-000000000007','遗留资料','遗留区级',
                    'map-legacy@example.com','$2a$10$9y8gNrjkh25TcuWz4Erh8Onv3fASoIsBxG3SZtc8xyN0Kgl/AUrl2',
                    'USER','ACTIVE',true,true,false,'310100')
                """);
        jdbcTemplate.update("""
                INSERT INTO food_map_profiles (id,user_id,city_code,district_code,location_precision,
                    location_lat,location_lng,location_text,availability_status,visible,moderation_status,
                    privacy_policy_version,privacy_confirmed_at)
                VALUES ('83000000-0000-0000-0000-000000000005',
                    '82000000-0000-0000-0000-000000000007','310100',null,'DISTRICT',
                    31.2000000,121.4000000,'不可信遗留文本','OPEN_TO_MEET',true,'NORMAL',
                    '2026-07-v1',current_timestamp)
                """);
    }

    private static Map<String, Object> validNonCityPayload(String precision) {
        Map<String, Object> payload = new java.util.LinkedHashMap<>();
        payload.put("cityCode", "310100");
        payload.put("districtCode", "310115");
        payload.put("locationPrecision", precision);
        payload.put("locationLat", 31.22);
        payload.put("locationLng", 121.48);
        payload.put("availabilityStatus", "OPEN_TO_MEET");
        payload.put("foodTags", List.of());
        payload.put("visible", false);
        return payload;
    }

    private HttpHeaders bearerHeaders(String email) {
        ResponseEntity<Map> login = restTemplate.postForEntity(
                url("/api/v1/auth/login"), Map.of("email", email, "password", "password123456"), Map.class);
        assertThat(login.getStatusCode()).isEqualTo(HttpStatus.OK);
        HttpHeaders headers = new HttpHeaders();
        headers.setBearerAuth((String) data(login).get("accessToken"));
        return headers;
    }

    private String storedPrecision(String email) {
        return jdbcTemplate.queryForObject("""
                SELECT location_precision
                FROM food_map_profiles
                WHERE user_id = (SELECT id FROM users WHERE email_normalized = ?)
                """, String.class, email);
    }

    private OffsetDateTime storedConfirmationTime(String email) {
        return jdbcTemplate.queryForObject("""
                SELECT privacy_confirmed_at
                FROM food_map_profiles
                WHERE user_id = (SELECT id FROM users WHERE email_normalized = ?)
                """, OffsetDateTime.class, email);
    }

    private String url(String path) {
        return "http://localhost:" + port + path;
    }

    private static Map<String, Object> data(ResponseEntity<Map> response) {
        return (Map<String, Object>) response.getBody().get("data");
    }
}
