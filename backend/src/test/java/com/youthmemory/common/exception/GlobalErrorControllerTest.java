package com.youthmemory.common.exception;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.when;

import com.youthmemory.common.api.ApiResponse;
import com.youthmemory.common.api.ApiResultCode;
import jakarta.servlet.RequestDispatcher;
import jakarta.servlet.http.HttpServletRequest;
import java.lang.reflect.RecordComponent;
import java.time.LocalDateTime;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;

@ExtendWith(MockitoExtension.class)
@SuppressWarnings("null") // JDT cannot infer non-null contracts across AssertJ extractors.
class GlobalErrorControllerTest {

    @Mock
    private HttpServletRequest request;

    private final GlobalErrorController controller = new GlobalErrorController();

    @Test
    void forwardedNotFoundStatusUsesUnifiedNotFoundResponse() {
        when(request.getAttribute(RequestDispatcher.ERROR_STATUS_CODE)).thenReturn(404);

        ResponseEntity<ApiResponse<Void>> response = controller.error(request);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
        assertThat(response.getBody()).extracting("code", "message")
                .containsExactly(ApiResultCode.NOT_FOUND.getCode(), ApiResultCode.NOT_FOUND.getMessage());
    }

    @Test
    void unknownNumericStatusFallsBackWithoutExposingContainerStatus() {
        when(request.getAttribute(RequestDispatcher.ERROR_STATUS_CODE)).thenReturn(599);

        ResponseEntity<ApiResponse<Void>> response = controller.error(request);

        assertInternalError(response);
        assertRawStatusNotExposed(response.getBody(), 599);
        assertThat(ApiResponse.class.getRecordComponents())
                .extracting(RecordComponent::getName)
                .containsExactly("code", "message", "data", "timestamp");
    }

    @Test
    void timestampContainingUnknownStatusDigitsIsNotContainerStatusDisclosure() {
        ApiResponse<Void> body = new ApiResponse<>(
                ApiResultCode.INTERNAL_ERROR.getCode(),
                ApiResultCode.INTERNAL_ERROR.getMessage(),
                null,
                LocalDateTime.of(2026, 7, 26, 11, 50, 58, 599_000_000));

        assertRawStatusNotExposed(body, 599);
        assertThat(body.timestamp()).isEqualTo(LocalDateTime.of(2026, 7, 26, 11, 50, 58, 599_000_000));
    }

    @Test
    void missingStatusAttributeFallsBackToInternalError() {
        assertInternalError(controller.error(request));
    }

    @Test
    void nonIntegerStatusAttributeFallsBackWithoutReflectingItsValue() {
        when(request.getAttribute(RequestDispatcher.ERROR_STATUS_CODE)).thenReturn("secret-status-detail");

        ResponseEntity<ApiResponse<Void>> response = controller.error(request);

        assertInternalError(response);
        assertThat(response.getBody().message()).doesNotContain("secret-status-detail");
    }

    private static void assertInternalError(ResponseEntity<ApiResponse<Void>> response) {
        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.INTERNAL_SERVER_ERROR);
        assertThat(response.getBody()).isNotNull();
        assertThat(response.getBody().code()).isEqualTo(ApiResultCode.INTERNAL_ERROR.getCode());
        assertThat(response.getBody().message()).isEqualTo(ApiResultCode.INTERNAL_ERROR.getMessage());
        assertThat(response.getBody().data()).isNull();
        assertThat(response.getBody().timestamp()).isNotNull();
    }

    private static void assertRawStatusNotExposed(ApiResponse<?> body, int rawStatus) {
        assertThat(body).isNotNull();
        assertThat(body.code()).isNotEqualTo(rawStatus);
        assertThat(body.message()).doesNotContain(Integer.toString(rawStatus));
    }
}
