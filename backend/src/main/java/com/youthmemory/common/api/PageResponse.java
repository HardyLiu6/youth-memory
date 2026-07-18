package com.youthmemory.common.api;

import io.swagger.v3.oas.annotations.media.Schema;
import java.util.List;

/**
 * 分页响应数据，字段名对齐前端 PageData 契约。
 *
 * @param items 当前页数据
 * @param page 当前页码，从 1 开始
 * @param pageSize 每页数量，最大 50
 * @param total 总记录数
 * @param <T> 列表元素类型
 * @author LJD
 */
public record PageResponse<T>(
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED) List<T> items,
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED) int page,
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED) int pageSize,
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED) long total) {

    private static final int DEFAULT_PAGE = 1;
    private static final int DEFAULT_PAGE_SIZE = 20;
    private static final int MAX_PAGE_SIZE = 50;

    /**
     * 构造分页响应并保证所有入口使用一致的规范化规则。
     *
     * @author LJD
     */
    public PageResponse {
        items = items == null ? List.of() : List.copyOf(items);
        page = Math.max(DEFAULT_PAGE, page);
        pageSize = normalizePageSize(pageSize);
        total = Math.max(0, total);
    }

    /**
     * 创建分页响应并规范化分页参数。
     *
     * @param items 当前页数据
     * @param page 请求页码
     * @param pageSize 请求每页数量
     * @param total 总记录数
     * @param <T> 列表元素类型
     * @return 分页响应
     * @author LJD
     */
    public static <T> PageResponse<T> of(List<T> items, int page, int pageSize, long total) {
        return new PageResponse<>(items, page, pageSize, total);
    }

    private static int normalizePageSize(int pageSize) {
        if (pageSize <= 0) {
            return DEFAULT_PAGE_SIZE;
        }
        return Math.min(pageSize, MAX_PAGE_SIZE);
    }
}
