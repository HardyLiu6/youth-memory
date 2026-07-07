package com.youthmemory.common.api;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

class ApiResponseFactoryTest {

    @Test
    void successWithoutDataUsesDefaultCodeAndMessage() {
        ApiResponse<Object> response = ApiResponseFactory.success();

        assertThat(response.code()).isEqualTo(ApiResultCode.SUCCESS.getCode());
        assertThat(response.message()).isEqualTo(ApiResultCode.SUCCESS.getMessage());
        assertThat(response.data()).isNull();
        assertThat(response.timestamp()).isNotNull();
    }

    @Test
    void successWithCustomMessageKeepsSuccessCode() {
        ApiResponse<String> response = ApiResponseFactory.success("已保存", "profile");

        assertThat(response.code()).isEqualTo(ApiResultCode.SUCCESS.getCode());
        assertThat(response.message()).isEqualTo("已保存");
        assertThat(response.data()).isEqualTo("profile");
        assertThat(response.timestamp()).isNotNull();
    }

    @Test
    void resultUsesResultCodeMessageAndData() {
        ApiResponse<String> response = ApiResponseFactory.result(ApiResultCode.BAD_REQUEST, "email");

        assertThat(response.code()).isEqualTo(ApiResultCode.BAD_REQUEST.getCode());
        assertThat(response.message()).isEqualTo(ApiResultCode.BAD_REQUEST.getMessage());
        assertThat(response.data()).isEqualTo("email");
        assertThat(response.timestamp()).isNotNull();
    }

    @Test
    void errorSupportsCustomCodeMessageAndData() {
        ApiResponse<String> response = ApiResponseFactory.error(49999, "自定义错误", "detail");

        assertThat(response.code()).isEqualTo(49999);
        assertThat(response.message()).isEqualTo("自定义错误");
        assertThat(response.data()).isEqualTo("detail");
        assertThat(response.timestamp()).isNotNull();
    }
}
