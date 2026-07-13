package com.youthmemory.common.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.Test;

class PageResponseTest {

    @Test
    void ofNormalizesInvalidPageAndPageSize() {
        PageResponse<String> response = PageResponse.of(List.of("a"), 0, 0, 1);

        assertThat(response.items()).containsExactly("a");
        assertThat(response.page()).isEqualTo(1);
        assertThat(response.pageSize()).isEqualTo(20);
        assertThat(response.total()).isEqualTo(1);
    }

    @Test
    void ofCapsPageSizeAtFifty() {
        PageResponse<String> response = PageResponse.of(List.of(), 2, 99, 0);

        assertThat(response.page()).isEqualTo(2);
        assertThat(response.pageSize()).isEqualTo(50);
        assertThat(response.total()).isZero();
    }

    @Test
    void ofReplacesNullItemsAndNegativeTotal() {
        PageResponse<String> response = PageResponse.of(null, 1, 10, -5);

        assertThat(response.items()).isEmpty();
        assertThat(response.total()).isZero();
    }

    @Test
    void constructorNormalizesValuesAndCopiesItems() {
        List<String> original = new ArrayList<>(List.of("a"));

        PageResponse<String> response = new PageResponse<>(original, 0, 99, -1);
        original.add("b");

        assertThat(response.items()).containsExactly("a");
        assertThat(response.page()).isEqualTo(1);
        assertThat(response.pageSize()).isEqualTo(50);
        assertThat(response.total()).isZero();
        assertThatThrownBy(() -> response.items().add("c"))
                .isInstanceOf(UnsupportedOperationException.class);
    }
}
