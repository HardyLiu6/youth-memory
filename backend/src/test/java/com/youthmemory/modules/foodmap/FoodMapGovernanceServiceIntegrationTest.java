package com.youthmemory.modules.foodmap;

import static org.assertj.core.api.Assertions.assertThat;

import com.youthmemory.common.api.PageResponse;
import com.youthmemory.modules.foodmap.dto.FoodMapGovernanceProfileResponse;
import com.youthmemory.modules.foodmap.service.FoodMapGovernanceAction;
import com.youthmemory.modules.foodmap.service.FoodMapGovernanceService;
import com.youthmemory.modules.foodmap.service.FoodMapService;
import com.youthmemory.modules.foodmap.service.ModerationStatus;
import com.youthmemory.support.PostgresTestContainerSupport;
import java.lang.reflect.RecordComponent;
import java.util.Arrays;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.jdbc.Sql;

@SpringBootTest(properties = {
        "app.admin.bootstrap.enabled=false",
        "app.food-map.privacy-policy-version=2026-07-v1"
})
@Sql(scripts = "/db/testdata/food-map-api.sql")
@SuppressWarnings("null") // JDT cannot infer non-null contracts across AssertJ extractors.
class FoodMapGovernanceServiceIntegrationTest extends PostgresTestContainerSupport {

    private static final UUID VIEWER_ID = UUID.fromString("82000000-0000-0000-0000-000000000001");
    private static final UUID PROFILE_ID = UUID.fromString("83000000-0000-0000-0000-000000000002");
    private static final UUID ADMIN_ID = UUID.fromString("82000000-0000-0000-0000-000000000001");

    @Autowired
    private FoodMapGovernanceService governanceService;

    @Autowired
    private FoodMapService foodMapService;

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
    void listsGovernanceProfilesWithStablePagingStatusFilterAndWhitelistProjection() {
        jdbcTemplate.update("UPDATE food_map_profiles SET updated_at = '2026-07-01T00:00:00Z'");

        PageResponse<FoodMapGovernanceProfileResponse> page =
                governanceService.listProfiles(ModerationStatus.NORMAL, 1, 2);

        assertThat(page.total()).isEqualTo(3);
        assertThat(page.items()).extracting(FoodMapGovernanceProfileResponse::profileId)
                .containsExactly(
                        UUID.fromString("83000000-0000-0000-0000-000000000003"),
                        UUID.fromString("83000000-0000-0000-0000-000000000002"));
        Set<String> fields = Arrays.stream(FoodMapGovernanceProfileResponse.class.getRecordComponents())
                .map(RecordComponent::getName)
                .collect(Collectors.toSet());
        assertThat(fields).containsExactlyInAnyOrder(
                "profileId", "userId", "nickname", "cityCode", "cityName", "availabilityStatus",
                "message", "visible", "moderationStatus", "hiddenAt", "updatedAt");
        assertThat(fields).doesNotContain(
                "contacts", "email", "locationLat", "locationLng", "locationText", "locationPrecision");
    }

    @Test
    void hideAndRestoreConditionallyUpdateModerationFieldsAndPublicVisibility() {
        assertThat(foodMapService.aggregate(VIEWER_ID, null, null))
                .extracting(item -> item.visibleMemberCount())
                .containsExactly(2L);
        assertThat(foodMapService.members(VIEWER_ID, "310100", "晨光", null, null, 1, 10).total())
                .isEqualTo(1);

        assertThat(governanceService.transitionProfile(PROFILE_ID, ADMIN_ID, FoodMapGovernanceAction.HIDE))
                .isTrue();
        assertThat(governanceService.transitionProfile(PROFILE_ID, ADMIN_ID, FoodMapGovernanceAction.HIDE))
                .isFalse();
        assertThat(jdbcTemplate.queryForMap(
                "SELECT moderation_status, hidden_at, hidden_by, updated_by, visible, privacy_policy_version "
                        + "FROM food_map_profiles WHERE id = ?", PROFILE_ID))
                .containsEntry("moderation_status", "HIDDEN")
                .containsEntry("hidden_by", ADMIN_ID)
                .containsEntry("updated_by", ADMIN_ID)
                .containsEntry("visible", true)
                .containsEntry("privacy_policy_version", "2026-07-v1")
                .matches(row -> row.get("hidden_at") != null);
        assertThat(foodMapService.aggregate(VIEWER_ID, null, null))
                .extracting(item -> item.visibleMemberCount())
                .containsExactly(1L);
        assertThat(foodMapService.members(VIEWER_ID, "310100", "晨光", null, null, 1, 10).total())
                .isZero();

        assertThat(governanceService.transitionProfile(PROFILE_ID, ADMIN_ID, FoodMapGovernanceAction.RESTORE))
                .isTrue();
        assertThat(governanceService.transitionProfile(PROFILE_ID, ADMIN_ID, FoodMapGovernanceAction.RESTORE))
                .isFalse();
        assertThat(jdbcTemplate.queryForMap(
                "SELECT moderation_status, hidden_at, hidden_by, updated_by, visible, privacy_policy_version "
                        + "FROM food_map_profiles WHERE id = ?", PROFILE_ID))
                .containsEntry("moderation_status", "NORMAL")
                .containsEntry("hidden_at", null)
                .containsEntry("hidden_by", null)
                .containsEntry("updated_by", ADMIN_ID)
                .containsEntry("visible", true)
                .containsEntry("privacy_policy_version", "2026-07-v1");
        assertThat(foodMapService.aggregate(VIEWER_ID, null, null))
                .extracting(item -> item.visibleMemberCount())
                .containsExactly(2L);
        assertThat(foodMapService.members(VIEWER_ID, "310100", "晨光", null, null, 1, 10).total())
                .isEqualTo(1);
    }

    @Test
    void missingProfileReturnsFalseWithoutChangingAnotherProfile() {
        assertThat(governanceService.transitionProfile(
                UUID.randomUUID(), ADMIN_ID, FoodMapGovernanceAction.HIDE)).isFalse();
        assertThat(jdbcTemplate.queryForObject(
                "SELECT moderation_status FROM food_map_profiles WHERE id = ?", String.class, PROFILE_ID))
                .isEqualTo("NORMAL");
    }
}
