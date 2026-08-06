package com.youthmemory.modules.foodmap;

import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.youthmemory.modules.foodmap.controller.FoodMapController;
import com.youthmemory.modules.foodmap.dto.MyFoodMapProfileResponse;
import com.youthmemory.modules.foodmap.service.AvailabilityStatus;
import com.youthmemory.modules.foodmap.service.FoodMapService;
import com.youthmemory.modules.foodmap.service.LocationPrecision;
import com.youthmemory.modules.foodmap.service.ModerationStatus;
import java.math.BigDecimal;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

@WebMvcTest(FoodMapController.class)
@SuppressWarnings("null") // JDT cannot infer non-null MockMvc request values.
class FoodMapControllerTest {
    private static final UUID USER_ID = UUID.randomUUID();

    @Autowired private MockMvc mockMvc;
    @MockitoBean private FoodMapService service;

    @Test
    void visibilityPatchReturnsTheStoredProfileWithoutChangingModerationProjection() throws Exception {
        OffsetDateTime updatedAt = OffsetDateTime.parse("2026-07-15T08:00:00Z");
        MyFoodMapProfileResponse hidden = new MyFoodMapProfileResponse(
                "310100", "310115", new BigDecimal("31.2300"), new BigDecimal("121.5000"),
                "上海市 · 浦东新区",
                LocationPrecision.DISTRICT, AvailabilityStatus.OPEN_TO_MEET, List.of(), "周末可约",
                false, ModerationStatus.HIDDEN, "2026-07-v1", updatedAt.minusDays(1), updatedAt);
        when(service.updateVisibility(USER_ID, false)).thenReturn(hidden);

        mockMvc.perform(patch("/api/v1/food-map/me/visibility")
                        .with(jwt().jwt(token -> token.subject(USER_ID.toString())))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"visible\":false}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.visible").value(false))
                .andExpect(jsonPath("$.data.locationPrecision").value("DISTRICT"))
                .andExpect(jsonPath("$.data.locationLat").value(31.23))
                .andExpect(jsonPath("$.data.moderationStatus").value("HIDDEN"));

        verify(service).updateVisibility(USER_ID, false);
    }

    @Test
    void visibilityPatchRejectsMissingOrNullVisibleBeforeCallingService() throws Exception {
        for (String body : List.of("{}", "{\"visible\":null}")) {
            mockMvc.perform(patch("/api/v1/food-map/me/visibility")
                            .with(jwt().jwt(token -> token.subject(USER_ID.toString())))
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(body))
                    .andExpect(status().isBadRequest());
        }
    }
}
