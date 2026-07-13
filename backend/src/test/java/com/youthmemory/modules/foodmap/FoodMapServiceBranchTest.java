package com.youthmemory.modules.foodmap;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.youthmemory.common.exception.BusinessException;
import com.youthmemory.common.security.CurrentUserService;
import com.youthmemory.modules.foodmap.config.FoodMapProperties;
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
import org.junit.jupiter.api.Test;

class FoodMapServiceBranchTest {
    private static final UUID USER_ID = UUID.randomUUID();
    private static final String POLICY_VERSION = "2026-07-v1";

    private final FoodMapRepository repository = mock(FoodMapRepository.class);
    private final UserAccountService accountService = mock(UserAccountService.class);
    private final FoodMapService service = new FoodMapService(repository, mock(CurrentUserService.class),
            mock(DirectoryService.class), new FoodMapProperties(POLICY_VERSION, "policy"), accountService);

    @Test
    void nonCityPrecisionRequiresBothCoordinatesAndNonBlankDescription() {
        when(repository.enabledCityExists("310100")).thenReturn(true);

        assertInvalid(profile(LocationPrecision.DISTRICT, null, bd("121"), "Pudong", null));
        assertInvalid(profile(LocationPrecision.DISTRICT, bd("31"), null, "Pudong", null));
        assertInvalid(profile(LocationPrecision.DISTRICT, bd("31"), bd("121"), null, null));
        assertInvalid(profile(LocationPrecision.DISTRICT, bd("31"), bd("121"), "  ", null));

        verify(repository, never()).upsert(any(), any(), any(), any());
    }

    @Test
    void coordinatesOutsideSupportedBoundsAreRejectedAtEachBoundary() {
        when(repository.enabledCityExists("310100")).thenReturn(true);

        assertInvalid(profile(LocationPrecision.CITY, bd("2.99"), null, null, null));
        assertInvalid(profile(LocationPrecision.CITY, bd("54.01"), null, null, null));
        assertInvalid(profile(LocationPrecision.CITY, null, bd("72.99"), null, null));
        assertInvalid(profile(LocationPrecision.CITY, null, bd("136.01"), null, null));
    }

    @Test
    void contactBearingMessagesAreRejectedWhileNullMessageIsAccepted() {
        when(repository.enabledCityExists("310100")).thenReturn(true);
        MyFoodMapProfileResponse stored = stored(false, POLICY_VERSION);
        when(repository.findMine(USER_ID)).thenReturn(Optional.empty(), Optional.of(stored));

        assertInvalid(profile(LocationPrecision.CITY, null, null, null, "mail me at user@example.com"));
        assertInvalid(profile(LocationPrecision.CITY, null, null, null, "wechat: alumni2026"));

        UpdateFoodMapProfileRequest request = profile(LocationPrecision.CITY, null, null, null, null);
        assertThat(service.updateMine(USER_ID, request)).isEqualTo(stored);
        verify(repository).upsert(USER_ID, request, null, null);
    }

    @Test
    void visibleProfileWithCurrentConfirmationKeepsExistingConfirmation() {
        when(repository.enabledCityExists("310100")).thenReturn(true);
        OffsetDateTime confirmedAt = OffsetDateTime.parse("2026-07-01T08:00:00Z");
        MyFoodMapProfileResponse existing = new MyFoodMapProfileResponse(
                "310100", null, null, null, LocationPrecision.CITY, AvailabilityStatus.OPEN_TO_MEET,
                List.of(), null, true, ModerationStatus.NORMAL, POLICY_VERSION, confirmedAt, confirmedAt);
        when(repository.findMine(USER_ID)).thenReturn(Optional.of(existing), Optional.of(existing));
        UpdateFoodMapProfileRequest request = visibleProfile("stale-client-version");

        assertThat(service.updateMine(USER_ID, request)).isEqualTo(existing);

        verify(repository).upsert(USER_ID, request, POLICY_VERSION, confirmedAt);
    }

    @Test
    void enablingHiddenProfileRequiresCurrentPolicyAndRefreshesConfirmation() {
        when(repository.enabledCityExists("310100")).thenReturn(true);
        MyFoodMapProfileResponse hidden = stored(false, "old-version");
        when(repository.findMine(USER_ID)).thenReturn(Optional.of(hidden));

        assertThatThrownBy(() -> service.updateMine(USER_ID, visibleProfile("old-version")))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("隐私协议");
        verify(repository, never()).upsert(any(), any(), any(), any());
    }

    private void assertInvalid(UpdateFoodMapProfileRequest request) {
        assertThatThrownBy(() -> service.updateMine(USER_ID, request)).isInstanceOf(BusinessException.class);
    }

    private static UpdateFoodMapProfileRequest profile(LocationPrecision precision, BigDecimal lat,
            BigDecimal lng, String text, String message) {
        return new UpdateFoodMapProfileRequest("310100", lat, lng, text, precision,
                AvailabilityStatus.OPEN_TO_MEET, List.of(), message, false, null);
    }

    private static UpdateFoodMapProfileRequest visibleProfile(String policyVersion) {
        return new UpdateFoodMapProfileRequest("310100", null, null, null, LocationPrecision.CITY,
                AvailabilityStatus.OPEN_TO_MEET, List.of(), null, true, policyVersion);
    }

    private static MyFoodMapProfileResponse stored(boolean visible, String policyVersion) {
        return new MyFoodMapProfileResponse("310100", null, null, null, LocationPrecision.CITY,
                AvailabilityStatus.OPEN_TO_MEET, List.of(), null, visible, ModerationStatus.NORMAL,
                policyVersion, null, null);
    }

    private static BigDecimal bd(String value) {
        return new BigDecimal(value);
    }
}
