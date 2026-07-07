package com.youthmemory.common.persistence;

import java.nio.ByteBuffer;
import java.sql.CallableStatement;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Types;
import java.util.UUID;
import org.apache.ibatis.type.BaseTypeHandler;
import org.apache.ibatis.type.JdbcType;
import org.apache.ibatis.type.MappedJdbcTypes;
import org.apache.ibatis.type.MappedTypes;

/**
 * MyBatis UUID 类型处理器，兼容 PostgreSQL UUID、字符串和 H2 二进制返回值。
 *
 * @author LJD
 */
@MappedTypes(UUID.class)
@MappedJdbcTypes(value = {JdbcType.OTHER, JdbcType.VARCHAR, JdbcType.BINARY}, includeNullJdbcType = true)
public class UuidTypeHandler extends BaseTypeHandler<UUID> {

    /**
     * 设置非空 UUID 参数。
     *
     * @param preparedStatement 预编译语句
     * @param index 参数位置
     * @param parameter UUID 参数值
     * @param jdbcType JDBC 类型
     * @throws SQLException 数据库访问异常
     */
    @Override
    public void setNonNullParameter(
            PreparedStatement preparedStatement,
            int index,
            UUID parameter,
            JdbcType jdbcType) throws SQLException {
        if (jdbcType == JdbcType.VARCHAR) {
            preparedStatement.setString(index, parameter.toString());
            return;
        }
        preparedStatement.setObject(index, parameter, Types.OTHER);
    }

    /**
     * 按列名读取可为空 UUID 结果。
     *
     * @param resultSet 查询结果集
     * @param columnName 列名
     * @return UUID 值或 {@code null}
     * @throws SQLException 数据库访问异常
     */
    @Override
    public UUID getNullableResult(ResultSet resultSet, String columnName) throws SQLException {
        return toUuid(resultSet.getObject(columnName));
    }

    /**
     * 按列索引读取可为空 UUID 结果。
     *
     * @param resultSet 查询结果集
     * @param columnIndex 列索引
     * @return UUID 值或 {@code null}
     * @throws SQLException 数据库访问异常
     */
    @Override
    public UUID getNullableResult(ResultSet resultSet, int columnIndex) throws SQLException {
        return toUuid(resultSet.getObject(columnIndex));
    }

    /**
     * 从存储过程调用结果中读取可为空 UUID。
     *
     * @param callableStatement 存储过程调用语句
     * @param columnIndex 列索引
     * @return UUID 值或 {@code null}
     * @throws SQLException 数据库访问异常
     */
    @Override
    public UUID getNullableResult(CallableStatement callableStatement, int columnIndex) throws SQLException {
        return toUuid(callableStatement.getObject(columnIndex));
    }

    private static UUID toUuid(Object value) {
        if (value == null) {
            return null;
        }
        if (value instanceof UUID uuid) {
            return uuid;
        }
        if (value instanceof String text && !text.isBlank()) {
            return UUID.fromString(text);
        }
        if (value instanceof byte[] bytes && bytes.length == 16) {
            ByteBuffer buffer = ByteBuffer.wrap(bytes);
            return new UUID(buffer.getLong(), buffer.getLong());
        }
        return UUID.fromString(value.toString());
    }
}
