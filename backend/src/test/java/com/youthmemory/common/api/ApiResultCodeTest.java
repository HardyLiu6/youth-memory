package com.youthmemory.common.api;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.stream.Stream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import org.springframework.http.HttpStatus;

class ApiResultCodeTest {

    @Test
    void nullHttpStatusFallsBackToInternalError() {
        assertThat(ApiResultCode.fromHttpStatus(null)).isEqualTo(ApiResultCode.INTERNAL_ERROR);
    }

    @ParameterizedTest(name = "{0} maps to {1}")
    @MethodSource("explicitStatusMappings")
    void explicitHttpStatusesMapToTheirPublicResultCodes(HttpStatus status, ApiResultCode expected) {
        assertThat(ApiResultCode.fromHttpStatus(status)).isEqualTo(expected);
    }

    @ParameterizedTest
    @MethodSource("unmappedStatuses")
    void unmappedHttpStatusesDoNotExposeUnexpectedStatusDetails(HttpStatus status) {
        assertThat(ApiResultCode.fromHttpStatus(status)).isEqualTo(ApiResultCode.INTERNAL_ERROR);
    }

    private static Stream<Arguments> explicitStatusMappings() {
        return Stream.of(
                Arguments.of(HttpStatus.BAD_REQUEST, ApiResultCode.BAD_REQUEST),
                Arguments.of(HttpStatus.UNAUTHORIZED, ApiResultCode.UNAUTHORIZED),
                Arguments.of(HttpStatus.FORBIDDEN, ApiResultCode.FORBIDDEN),
                Arguments.of(HttpStatus.NOT_FOUND, ApiResultCode.NOT_FOUND),
                Arguments.of(HttpStatus.METHOD_NOT_ALLOWED, ApiResultCode.METHOD_NOT_ALLOWED),
                Arguments.of(HttpStatus.CONFLICT, ApiResultCode.CONFLICT),
                Arguments.of(HttpStatus.TOO_MANY_REQUESTS, ApiResultCode.TOO_MANY_REQUESTS));
    }

    private static Stream<HttpStatus> unmappedStatuses() {
        return Stream.of(HttpStatus.OK, HttpStatus.CREATED, HttpStatus.INTERNAL_SERVER_ERROR);
    }
}
