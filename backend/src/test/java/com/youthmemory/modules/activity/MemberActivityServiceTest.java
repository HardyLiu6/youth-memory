package com.youthmemory.modules.activity;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.youthmemory.common.security.CurrentUserService;
import com.youthmemory.modules.activity.dto.MemberActivity;
import com.youthmemory.modules.activity.repository.MemberActivityRepository;
import com.youthmemory.modules.activity.service.MemberActivityService;
import com.youthmemory.modules.activity.service.MemberActivityType;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

@ExtendWith(MockitoExtension.class)
class MemberActivityServiceTest {

    private static final UUID VIEWER_ID = UUID.fromString("00000000-0000-0000-0000-000000000101");

    @Mock
    private CurrentUserService currentUserService;

    @Mock
    private MemberActivityRepository repository;

    @InjectMocks
    private MemberActivityService service;

    @Test
    void listsOnlyControlledProjectionAfterActiveGate() {
        MemberActivity activity = new MemberActivity(
                UUID.fromString("00000000-0000-0000-0000-000000000201"),
                MemberActivityType.FOOD_MAP_STATUS_CHANGED,
                "林同学",
                "上海市",
                "OPEN_TO_MEET",
                OffsetDateTime.parse("2026-07-29T08:00:00Z"));
        when(repository.pageVisible(1, 4)).thenReturn(new MemberActivityRepository.ActivityPage(
                List.of(activity), 1));

        var result = service.list(VIEWER_ID, 1, 4);

        verify(currentUserService).requireActive(VIEWER_ID);
        assertThat(result.items()).containsExactly(activity);
        assertThat(result.total()).isEqualTo(1);
    }

    @Test
    void suppressionIsScopedAndPermanent() {
        service.suppressDirectoryEvents(VIEWER_ID);
        service.suppressFoodMapEvents(VIEWER_ID);
        service.suppressAllEvents(VIEWER_ID);

        verify(repository).suppressDirectoryEvents(VIEWER_ID);
        verify(repository).suppressFoodMapEvents(VIEWER_ID);
        verify(repository).suppressAllEvents(VIEWER_ID);
    }
}
