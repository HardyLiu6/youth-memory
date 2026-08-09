package com.youthmemory.modules.foodmap;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.youthmemory.common.api.ApiResultCode;
import com.youthmemory.common.exception.BusinessException;
import com.youthmemory.common.security.CurrentUserService;
import com.youthmemory.modules.activity.service.MemberActivityService;
import com.youthmemory.modules.foodmap.config.FoodMapProperties;
import com.youthmemory.modules.foodmap.dto.DistrictCatalogResponse;
import com.youthmemory.modules.foodmap.dto.MyFoodMapProfileResponse;
import com.youthmemory.modules.foodmap.dto.UpdateFoodMapProfileRequest;
import com.youthmemory.modules.foodmap.repository.FoodMapRepository;
import com.youthmemory.modules.foodmap.service.AvailabilityStatus;
import com.youthmemory.modules.foodmap.service.FoodMapService;
import com.youthmemory.modules.foodmap.service.LocationPrecision;
import com.youthmemory.modules.foodmap.service.ModerationStatus;
import com.youthmemory.modules.user.service.DirectoryService;
import com.youthmemory.modules.user.service.UserAccountService;
import java.math.BigDecimal;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import org.mockito.ArgumentCaptor;

@SuppressWarnings("unchecked") // Mockito consecutive Optional return values create a generic array.
class FoodMapServiceBranchTest {
    private static final UUID USER_ID = UUID.randomUUID();
    private static final String POLICY_VERSION = "2026-07-v1";

    private final FoodMapRepository repository = mock(FoodMapRepository.class);
    private final UserAccountService accountService = mock(UserAccountService.class);
    private final MemberActivityService activityService = mock(MemberActivityService.class);
    private final FoodMapService service = new FoodMapService(repository, mock(CurrentUserService.class),
            mock(DirectoryService.class), new FoodMapProperties(POLICY_VERSION, "policy"), accountService,
            activityService);

    @Test
    void nonCityPrecisionRequiresBothCoordinatesAndPreciseMarkerLabel() {
        when(repository.enabledCityExists("310100")).thenReturn(true);
        allowShanghaiDistrict();

        assertInvalid(profile(LocationPrecision.DISTRICT, null, bd("121"), null, null));
        assertInvalid(profile(LocationPrecision.DISTRICT, bd("31"), null, null, null));
        assertInvalid(profile(LocationPrecision.PRECISE, bd("31"), bd("121"), null, null));
        assertInvalid(profile(LocationPrecision.PRECISE, bd("31"), bd("121"), "  ", null));
        assertInvalid(profile(LocationPrecision.PRECISE, bd("31"), bd("121"), "点".repeat(81), null));

        verify(repository, never()).upsert(any(), any(), any(), any(), any());
    }

    @Test
    void coordinatesOutsideSupportedBoundsAreRejectedAtEachBoundary() {
        when(repository.enabledCityExists("310100")).thenReturn(true);
        allowShanghaiDistrict();

        assertInvalid(profile(LocationPrecision.DISTRICT, bd("2.99"), bd("121"), null, null));
        assertInvalid(profile(LocationPrecision.DISTRICT, bd("54.01"), bd("121"), null, null));
        assertInvalid(profile(LocationPrecision.DISTRICT, bd("31"), bd("72.99"), null, null));
        assertInvalid(profile(LocationPrecision.DISTRICT, bd("31"), bd("136.01"), null, null));
    }

    @Test
    void contactBearingMessagesAreRejectedWhileNullMessageIsAccepted() {
        when(repository.enabledCityExists("310100")).thenReturn(true);
        MyFoodMapProfileResponse stored = stored(false, POLICY_VERSION);
        when(repository.findMine(USER_ID)).thenReturn(
                Optional.empty(), Optional.empty(), Optional.empty(), Optional.of(stored));

        assertInvalid(profile(LocationPrecision.CITY, null, null, null, "mail me at user@example.com"));
        assertInvalid(profile(LocationPrecision.CITY, null, null, null, "wechat: alumni2026"));

        UpdateFoodMapProfileRequest request = profile(LocationPrecision.CITY, null, null, null, null);
        assertThat(service.updateMine(USER_ID, request)).isEqualTo(stored);
        verify(repository).upsert(USER_ID, request, null, null, null);
    }

    @Test
    void visibleProfileWithCurrentConfirmationKeepsExistingConfirmation() {
        when(repository.enabledCityExists("310100")).thenReturn(true);
        OffsetDateTime confirmedAt = OffsetDateTime.parse("2026-07-01T08:00:00Z");
        MyFoodMapProfileResponse existing = new MyFoodMapProfileResponse(
                "310100", null, null, null, null, LocationPrecision.CITY, AvailabilityStatus.OPEN_TO_MEET,
                List.of(), null, true, ModerationStatus.NORMAL, POLICY_VERSION, confirmedAt, confirmedAt);
        when(repository.findMine(USER_ID)).thenReturn(Optional.of(existing), Optional.of(existing));
        UpdateFoodMapProfileRequest request = visibleProfile("stale-client-version");

        assertThat(service.updateMine(USER_ID, request)).isEqualTo(existing);

        verify(repository).upsert(USER_ID, request, null, POLICY_VERSION, confirmedAt);
    }

    @Test
    void numericallyEqualCoordinatesWithDifferentScaleAreAPublicNoOp() {
        when(repository.enabledCityExists("310100")).thenReturn(true);
        allowShanghaiDistrict();
        OffsetDateTime confirmedAt = OffsetDateTime.parse("2026-07-01T08:00:00Z");
        MyFoodMapProfileResponse existing = new MyFoodMapProfileResponse(
                "310100", "310115", bd("31.2300"), bd("121.5000"), "上海市 · 浦东新区",
                LocationPrecision.DISTRICT, AvailabilityStatus.OPEN_TO_MEET, List.of(), null,
                true, ModerationStatus.NORMAL, POLICY_VERSION, confirmedAt, confirmedAt);
        MyFoodMapProfileResponse saved = new MyFoodMapProfileResponse(
                "310100", "310115", bd("31.2300000"), bd("121.5000000"), "上海市 · 浦东新区",
                LocationPrecision.DISTRICT, AvailabilityStatus.OPEN_TO_MEET, List.of(), null,
                true, ModerationStatus.NORMAL, POLICY_VERSION, confirmedAt, confirmedAt.plusMinutes(1));
        when(repository.findMine(USER_ID)).thenReturn(Optional.of(existing), Optional.of(saved));
        UpdateFoodMapProfileRequest request = updateRequest(
                LocationPrecision.DISTRICT, true, "stale-client-version");

        assertThat(service.updateMine(USER_ID, request)).isEqualTo(saved);

        verify(activityService, never()).record(any(), any(), any());
    }

    @Test
    void preciseProfileReusesExistingControlledLocationTextForSameLocationWithoutMarkerLabel() {
        when(repository.enabledCityExists("310100")).thenReturn(true);
        allowShanghaiDistrict();
        MyFoodMapProfileResponse existing = new MyFoodMapProfileResponse(
                "310100", "310115", bd("31.2300"), bd("121.5000"), "上海市 · 浦东新区 · 公司",
                LocationPrecision.PRECISE, AvailabilityStatus.OPEN_TO_MEET, List.of(), "原留言",
                false, ModerationStatus.NORMAL, POLICY_VERSION, null, null);
        MyFoodMapProfileResponse saved = new MyFoodMapProfileResponse(
                "310100", "310115", bd("31.2300000"), bd("121.5000000"), "上海市 · 浦东新区 · 公司",
                LocationPrecision.PRECISE, AvailabilityStatus.OPEN_TO_MEET, List.of(), "新留言",
                false, ModerationStatus.NORMAL, POLICY_VERSION, null, null);
        when(repository.findMine(USER_ID)).thenReturn(Optional.of(existing), Optional.of(saved));
        UpdateFoodMapProfileRequest request = new UpdateFoodMapProfileRequest(
                "310100", "310115", bd("31.2300000"), bd("121.5000000"), null,
                LocationPrecision.PRECISE, AvailabilityStatus.OPEN_TO_MEET, List.of(), "新留言", false, null);

        assertThat(service.updateMine(USER_ID, request)).isEqualTo(saved);

        verify(repository).upsert(USER_ID, request, "上海市 · 浦东新区 · 公司", POLICY_VERSION, null);
    }

    @ParameterizedTest(name = "{0} -> {1} 使用 {2} 时拒绝")
    @MethodSource("precisionUpgradeWithoutCurrentPolicyCases")
    void visiblePrecisionUpgradeRequiresCurrentPolicyWithoutUpsert(LocationPrecision existingPrecision,
            LocationPrecision requestedPrecision, String suppliedPolicyVersion) {
        when(repository.enabledCityExists("310100")).thenReturn(true);
        allowShanghaiDistrict();
        OffsetDateTime confirmedAt = OffsetDateTime.parse("2026-07-01T08:00:00Z");
        MyFoodMapProfileResponse existing = stored(existingPrecision, true, POLICY_VERSION, confirmedAt);
        when(repository.findMine(USER_ID)).thenReturn(Optional.of(existing));

        assertThatThrownBy(() -> service.updateMine(USER_ID,
                updateRequest(requestedPrecision, true, suppliedPolicyVersion)))
                .isInstanceOfSatisfying(BusinessException.class, exception -> {
                    assertThat(exception.getResultCode()).isEqualTo(ApiResultCode.BAD_REQUEST);
                    assertThat(exception).hasMessageContaining("隐私协议");
                });

        verify(repository, never()).upsert(any(), any(), any(), any(), any());
    }

    @ParameterizedTest(name = "{0} -> {1} 刷新确认时间")
    @MethodSource("precisionUpgradeCases")
    void visiblePrecisionUpgradeWithCurrentPolicyRefreshesConfirmation(LocationPrecision existingPrecision,
            LocationPrecision requestedPrecision) {
        when(repository.enabledCityExists("310100")).thenReturn(true);
        allowShanghaiDistrict();
        OffsetDateTime confirmedAt = OffsetDateTime.parse("2026-07-01T08:00:00Z");
        MyFoodMapProfileResponse existing = stored(existingPrecision, true, POLICY_VERSION, confirmedAt);
        MyFoodMapProfileResponse saved = stored(requestedPrecision, true, POLICY_VERSION, confirmedAt.plusDays(1));
        when(repository.findMine(USER_ID)).thenReturn(Optional.of(existing), Optional.of(saved));
        UpdateFoodMapProfileRequest request = updateRequest(requestedPrecision, true, POLICY_VERSION);

        assertThat(service.updateMine(USER_ID, request)).isEqualTo(saved);

        ArgumentCaptor<OffsetDateTime> confirmedAtCaptor = ArgumentCaptor.forClass(OffsetDateTime.class);
        verify(repository).upsert(eq(USER_ID), eq(request), any(), eq(POLICY_VERSION), confirmedAtCaptor.capture());
        assertThat(confirmedAtCaptor.getValue()).isAfter(confirmedAt);
    }

    @ParameterizedTest(name = "{0} -> {1}, visible={2} 不刷新确认")
    @MethodSource("updatesWithoutNewConfirmationCases")
    void samePrecisionDowngradeAndHiddenUpdatesKeepExistingConfirmation(LocationPrecision existingPrecision,
            LocationPrecision requestedPrecision, boolean visible) {
        when(repository.enabledCityExists("310100")).thenReturn(true);
        allowShanghaiDistrict();
        OffsetDateTime confirmedAt = OffsetDateTime.parse("2026-07-01T08:00:00Z");
        MyFoodMapProfileResponse existing = stored(existingPrecision, true, POLICY_VERSION, confirmedAt);
        MyFoodMapProfileResponse saved = stored(requestedPrecision, visible, POLICY_VERSION, confirmedAt);
        when(repository.findMine(USER_ID)).thenReturn(Optional.of(existing), Optional.of(saved));
        UpdateFoodMapProfileRequest request = updateRequest(requestedPrecision, visible, "stale-client-version");

        assertThat(service.updateMine(USER_ID, request)).isEqualTo(saved);

        verify(repository).upsert(eq(USER_ID), eq(request), any(), eq(POLICY_VERSION), eq(confirmedAt));
    }

    @Test
    void enablingHiddenProfileRequiresCurrentPolicyAndRefreshesConfirmation() {
        when(repository.enabledCityExists("310100")).thenReturn(true);
        MyFoodMapProfileResponse hidden = stored(false, "old-version");
        when(repository.findMine(USER_ID)).thenReturn(Optional.of(hidden));

        assertThatThrownBy(() -> service.updateMine(USER_ID, visibleProfile("old-version")))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("隐私协议");
        verify(repository, never()).upsert(any(), any(), any(), any(), any());
    }

    @Test
    void visibilityPatchClosesOnlyAnExistingOwnerProfileAndReturnsStoredHiddenState() {
        MyFoodMapProfileResponse visible = new MyFoodMapProfileResponse(
                "310100", "310115", bd("31.2300"), bd("121.5000"), "上海市 · 浦东新区",
                LocationPrecision.DISTRICT, AvailabilityStatus.OPEN_TO_MEET, List.of(), "周末可约",
                true, ModerationStatus.HIDDEN, POLICY_VERSION, null, null);
        MyFoodMapProfileResponse hidden = new MyFoodMapProfileResponse(
                "310100", "310115", bd("31.2300"), bd("121.5000"), "上海市 · 浦东新区",
                LocationPrecision.DISTRICT, AvailabilityStatus.OPEN_TO_MEET, List.of(), "周末可约",
                false, ModerationStatus.HIDDEN, POLICY_VERSION, null, null);
        when(repository.updateOwnerVisibility(USER_ID, false)).thenReturn(true);
        when(repository.findMine(USER_ID)).thenReturn(Optional.of(visible), Optional.of(hidden));

        assertThat(service.updateVisibility(USER_ID, false)).isEqualTo(hidden);

        verify(accountService).lockActiveAccount(USER_ID);
        verify(repository).updateOwnerVisibility(USER_ID, false);
        verify(repository, never()).upsert(any(), any(), any(), any(), any());
    }

    @Test
    void visibilityPatchRejectsMissingProfileAndCannotBypassEnableConfirmation() {
        assertThatThrownBy(() -> service.updateVisibility(USER_ID, false))
                .isInstanceOfSatisfying(BusinessException.class,
                        exception -> assertThat(exception.getResultCode()).isEqualTo(ApiResultCode.NOT_FOUND));
        assertThatThrownBy(() -> service.updateVisibility(USER_ID, true))
                .isInstanceOfSatisfying(BusinessException.class,
                        exception -> assertThat(exception.getResultCode()).isEqualTo(ApiResultCode.BAD_REQUEST));

        verify(repository, never()).updateOwnerVisibility(USER_ID, false);
        verify(repository, never()).updateOwnerVisibility(USER_ID, true);
    }

    @ParameterizedTest(name = "visible={0}, policy={1} 携带当前版本后刷新确认")
    @MethodSource("existingConfirmationTriggerCases")
    void reenablingAndPolicyVersionChangeWithCurrentPolicyRefreshConfirmation(boolean existingVisible,
            String existingPolicyVersion) {
        when(repository.enabledCityExists("310100")).thenReturn(true);
        OffsetDateTime confirmedAt = OffsetDateTime.parse("2026-07-01T08:00:00Z");
        MyFoodMapProfileResponse existing = stored(LocationPrecision.CITY, existingVisible,
                existingPolicyVersion, confirmedAt);
        MyFoodMapProfileResponse saved = stored(LocationPrecision.CITY, true, POLICY_VERSION,
                confirmedAt.plusDays(1));
        when(repository.findMine(USER_ID)).thenReturn(Optional.of(existing), Optional.of(saved));
        UpdateFoodMapProfileRequest request = visibleProfile(POLICY_VERSION);

        assertThat(service.updateMine(USER_ID, request)).isEqualTo(saved);

        ArgumentCaptor<OffsetDateTime> confirmedAtCaptor = ArgumentCaptor.forClass(OffsetDateTime.class);
        verify(repository).upsert(eq(USER_ID), eq(request), isNull(), eq(POLICY_VERSION), confirmedAtCaptor.capture());
        assertThat(confirmedAtCaptor.getValue()).isAfter(confirmedAt);
    }

    private static Stream<Arguments> precisionUpgradeCases() {
        return Stream.of(
                Arguments.of(LocationPrecision.CITY, LocationPrecision.DISTRICT),
                Arguments.of(LocationPrecision.CITY, LocationPrecision.PRECISE),
                Arguments.of(LocationPrecision.DISTRICT, LocationPrecision.PRECISE));
    }

    private static Stream<Arguments> precisionUpgradeWithoutCurrentPolicyCases() {
        return precisionUpgradeCases().flatMap(upgrade -> Stream.of(
                Arguments.of(upgrade.get()[0], upgrade.get()[1], null),
                Arguments.of(upgrade.get()[0], upgrade.get()[1], "old-version")));
    }

    private static Stream<Arguments> updatesWithoutNewConfirmationCases() {
        return Stream.of(
                Arguments.of(LocationPrecision.CITY, LocationPrecision.CITY, true),
                Arguments.of(LocationPrecision.DISTRICT, LocationPrecision.DISTRICT, true),
                Arguments.of(LocationPrecision.PRECISE, LocationPrecision.PRECISE, true),
                Arguments.of(LocationPrecision.PRECISE, LocationPrecision.DISTRICT, true),
                Arguments.of(LocationPrecision.PRECISE, LocationPrecision.CITY, true),
                Arguments.of(LocationPrecision.DISTRICT, LocationPrecision.CITY, true),
                Arguments.of(LocationPrecision.CITY, LocationPrecision.PRECISE, false));
    }

    private static Stream<Arguments> existingConfirmationTriggerCases() {
        return Stream.of(
                Arguments.of(false, POLICY_VERSION),
                Arguments.of(true, "old-version"));
    }

    private void assertInvalid(UpdateFoodMapProfileRequest request) {
        assertThatThrownBy(() -> service.updateMine(USER_ID, request)).isInstanceOf(BusinessException.class);
    }

    private static UpdateFoodMapProfileRequest profile(LocationPrecision precision, BigDecimal lat,
            BigDecimal lng, String markerLabel, String message) {
        String districtCode = precision == LocationPrecision.CITY ? null : "310115";
        return new UpdateFoodMapProfileRequest("310100", districtCode, lat, lng, markerLabel, precision,
                AvailabilityStatus.OPEN_TO_MEET, List.of(), message, false, null);
    }

    private static UpdateFoodMapProfileRequest visibleProfile(String policyVersion) {
        return new UpdateFoodMapProfileRequest("310100", null, null, null, null, LocationPrecision.CITY,
                AvailabilityStatus.OPEN_TO_MEET, List.of(), null, true, policyVersion);
    }

    private static UpdateFoodMapProfileRequest updateRequest(LocationPrecision precision, boolean visible,
            String policyVersion) {
        BigDecimal lat = precision == LocationPrecision.CITY ? null : bd("31.2300");
        BigDecimal lng = precision == LocationPrecision.CITY ? null : bd("121.5000");
        String districtCode = precision == LocationPrecision.CITY ? null : "310115";
        String markerLabel = precision == LocationPrecision.PRECISE ? "公司" : null;
        return new UpdateFoodMapProfileRequest("310100", districtCode, lat, lng, markerLabel, precision,
                AvailabilityStatus.OPEN_TO_MEET, List.of(), null, visible, policyVersion);
    }

    private static MyFoodMapProfileResponse stored(boolean visible, String policyVersion) {
        return stored(LocationPrecision.CITY, visible, policyVersion, null);
    }

    private static MyFoodMapProfileResponse stored(LocationPrecision precision, boolean visible,
            String policyVersion, OffsetDateTime confirmedAt) {
        BigDecimal lat = precision == LocationPrecision.CITY ? null : bd("31.2300");
        BigDecimal lng = precision == LocationPrecision.CITY ? null : bd("121.5000");
        String districtCode = precision == LocationPrecision.CITY ? null : "310115";
        String text = switch (precision) {
            case CITY -> null;
            case DISTRICT -> "上海市 · 浦东新区";
            case PRECISE -> "上海市 · 浦东新区 · 公司";
        };
        return new MyFoodMapProfileResponse("310100", districtCode, lat, lng, text, precision,
                AvailabilityStatus.OPEN_TO_MEET, List.of(), null, visible, ModerationStatus.NORMAL,
                policyVersion, confirmedAt, confirmedAt);
    }

    private void allowShanghaiDistrict() {
        when(repository.findEnabledDistrict("310100", "310115"))
                .thenReturn(Optional.of(new DistrictCatalogResponse(
                        "310100", "上海市", "310115", "浦东新区")));
    }

    private static BigDecimal bd(String value) {
        return new BigDecimal(value);
    }
}
