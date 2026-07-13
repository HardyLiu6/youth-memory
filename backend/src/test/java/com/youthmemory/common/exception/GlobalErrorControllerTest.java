package com.youthmemory.common.exception;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.when;

import com.youthmemory.common.api.ApiResultCode;
import jakarta.servlet.RequestDispatcher;
import jakarta.servlet.http.HttpServletRequest;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;

@ExtendWith(MockitoExtension.class)
class GlobalErrorControllerTest {

    @Mock
    private HttpServletRequest request;

    private final GlobalErrorController controller = new GlobalErrorController();

    @Test
    void forwardedNotFoundStatusUsesUnifiedNotFoundResponse() {
        when(request.getAttribute(RequestDispatcher.ERROR_STATUS_CODE)).thenReturn(404);

        ResponseEntity<?> response = controller.error(request);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
        assertThat(response.getBody()).extracting("code", "message")
                .containsExactly(ApiResultCode.NOT_FOUND.getCode(), ApiResultCode.NOT_FOUND.getMessage());
    }

    @Test
    void unknownNumericStatusFallsBackWithoutExposingContainerStatus() {
        when(request.getAttribute(RequestDispatcher.ERROR_STATUS_CODE)).thenReturn(599);

        ResponseEntity<?> response = controller.error(request);

        assertInternalError(response);
        assertThat(response.getBody().toString()).doesNotContain("599");
    }

    @Test
    void missingStatusAttributeFallsBackToInternalError() {
        assertInternalError(controller.error(request));
    }

    @Test
    void nonIntegerStatusAttributeFallsBackWithoutReflectingItsValue() {
        when(request.getAttribute(RequestDispatcher.ERROR_STATUS_CODE)).thenReturn("secret-status-detail");

        ResponseEntity<?> response = controller.error(request);

        assertInternalError(response);
        assertThat(response.getBody().toString()).doesNotContain("secret-status-detail");
    }

    private static void assertInternalError(ResponseEntity<?> response) {
        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.INTERNAL_SERVER_ERROR);
        assertThat(response.getBody()).extracting("code", "message")
                .containsExactly(ApiResultCode.INTERNAL_ERROR.getCode(), ApiResultCode.INTERNAL_ERROR.getMessage());
    }
}
