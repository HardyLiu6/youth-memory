package com.youthmemory.modules.user;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.youthmemory.common.api.ApiResultCode;
import com.youthmemory.common.exception.BusinessException;
import com.youthmemory.modules.activity.service.MemberActivityService;
import com.youthmemory.modules.user.entity.UserEntity;
import com.youthmemory.modules.user.repository.UserRepository;
import com.youthmemory.modules.user.service.UserGovernanceService;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

@ExtendWith(MockitoExtension.class)
class UserGovernanceServiceTest {

    private static final UUID USER_ID = UUID.fromString("10000000-0000-0000-0000-000000000099");

    @Mock private UserRepository userRepository;
    @Mock private MemberActivityService activityService;
    private UserGovernanceService service;

    @BeforeEach
    void setUp() {
        service = new UserGovernanceService(userRepository, activityService);
    }

    @ParameterizedTest
    @MethodSource("blankStatusAndPages")
    void blankStatusAndPageValuesAreNormalized(String status, int page, int pageSize, int expectedSize) {
        when(userRepository.pageForAdmin(null, 1, expectedSize)).thenReturn(new Page<>(1, expectedSize, 0));

        var response = service.listUsers(status, page, pageSize);

        assertThat(response.page()).isEqualTo(1);
        assertThat(response.pageSize()).isEqualTo(expectedSize);
        verify(userRepository).pageForAdmin(null, 1, expectedSize);
    }

    @ParameterizedTest
    @MethodSource("emailMasks")
    void governanceProjectionMasksEmailToAWhitelistedShape(String email, String expected) {
        UserEntity user = user(email);
        Page<UserEntity> page = new Page<>(1, 20, 1);
        page.setRecords(List.of(user));
        when(userRepository.pageForAdmin(null, 1, 20)).thenReturn(page);

        String masked = service.listUsers(null, 1, 20).items().getFirst().emailMasked();

        assertThat(masked).isEqualTo(expected);
        if (email != null && !email.isBlank()) {
            assertThat(masked).isNotEqualTo(email);
        }
    }

    @Test
    void invalidStatusIsRejectedBeforeRepositoryAccess() {
        assertThatThrownBy(() -> service.listUsers("UNKNOWN", 1, 20))
                .isInstanceOfSatisfying(BusinessException.class,
                        exception -> assertThat(exception.getResultCode()).isEqualTo(ApiResultCode.BAD_REQUEST));
        verify(userRepository, never()).pageForAdmin(org.mockito.ArgumentMatchers.any(),
                org.mockito.ArgumentMatchers.anyInt(), org.mockito.ArgumentMatchers.anyInt());
    }

    @Test
    void missingUserDetailReturnsNotFound() {
        when(userRepository.findById(USER_ID)).thenReturn(Optional.empty());
        assertThatThrownBy(() -> service.getUser(USER_ID))
                .isInstanceOfSatisfying(BusinessException.class,
                        exception -> assertThat(exception.getResultCode()).isEqualTo(ApiResultCode.NOT_FOUND));
    }

    private static java.util.stream.Stream<Arguments> blankStatusAndPages() {
        return java.util.stream.Stream.of(
                Arguments.of(null, 0, 0, 20),
                Arguments.of("", -2, -1, 20),
                Arguments.of("   ", 1, 51, 50));
    }

    private static java.util.stream.Stream<Arguments> emailMasks() {
        return java.util.stream.Stream.of(
                Arguments.of(null, ""),
                Arguments.of("invalid", "***"),
                Arguments.of("a@example.com", "a***@***.com"),
                Arguments.of("alice@example.com", "a***@***.com"),
                Arguments.of("alice@localhost", "a***@***"));
    }

    private static UserEntity user(String email) {
        UserEntity user = new UserEntity();
        user.setId(USER_ID);
        user.setEmailNormalized(email);
        user.setRealName("姓名");
        user.setRole("USER");
        user.setAccountStatus("ACTIVE");
        return user;
    }
}
