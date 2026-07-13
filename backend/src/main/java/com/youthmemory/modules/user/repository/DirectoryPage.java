package com.youthmemory.modules.user.repository;

import java.util.List;

/**
 * 同学录仓储分页结果。
 *
 * @param items 当前页安全投影
 * @param total 过滤后的总记录数
 * @author LJD
 */
public record DirectoryPage(List<DirectoryUserProjection> items, long total) {

    /** 创建不可变分页结果。 @author LJD */
    public DirectoryPage {
        items = items == null ? List.of() : List.copyOf(items);
    }
}
