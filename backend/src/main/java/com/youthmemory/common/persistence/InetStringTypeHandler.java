package com.youthmemory.common.persistence;

import java.sql.CallableStatement;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Types;
import org.apache.ibatis.type.BaseTypeHandler;
import org.apache.ibatis.type.JdbcType;
import org.apache.ibatis.type.MappedJdbcTypes;
import org.apache.ibatis.type.MappedTypes;

/**
 * 将脱敏 IP 文本安全映射到 PostgreSQL {@code INET}，并兼容 H2 字符串测试列。
 *
 * @author LJD
 */
@MappedTypes(String.class)
@MappedJdbcTypes(value = {JdbcType.OTHER, JdbcType.VARCHAR}, includeNullJdbcType = true)
public class InetStringTypeHandler extends BaseTypeHandler<String> {

    /**
     * 按数据库类型绑定非空 IP 文本。
     *
     * @param statement 预编译语句
     * @param index 参数位置
     * @param parameter 已脱敏 IP 文本
     * @param jdbcType JDBC 类型
     * @throws SQLException 数据库访问异常
     * @author LJD
     */
    @Override
    public void setNonNullParameter(
            PreparedStatement statement,
            int index,
            String parameter,
            JdbcType jdbcType) throws SQLException {
        String databaseProductName = statement.getConnection().getMetaData().getDatabaseProductName();
        if ("PostgreSQL".equalsIgnoreCase(databaseProductName)) {
            statement.setObject(index, parameter, Types.OTHER);
            return;
        }
        statement.setString(index, parameter);
    }

    /**
     * 按列名读取可为空 IP 文本。
     *
     * @param resultSet 查询结果集
     * @param columnName 列名
     * @return IP 文本或 {@code null}
     * @throws SQLException 数据库访问异常
     * @author LJD
     */
    @Override
    public String getNullableResult(ResultSet resultSet, String columnName) throws SQLException {
        return toText(resultSet.getObject(columnName));
    }

    /**
     * 按列索引读取可为空 IP 文本。
     *
     * @param resultSet 查询结果集
     * @param columnIndex 列索引
     * @return IP 文本或 {@code null}
     * @throws SQLException 数据库访问异常
     * @author LJD
     */
    @Override
    public String getNullableResult(ResultSet resultSet, int columnIndex) throws SQLException {
        return toText(resultSet.getObject(columnIndex));
    }

    /**
     * 从存储过程结果读取可为空 IP 文本。
     *
     * @param statement 存储过程调用语句
     * @param columnIndex 列索引
     * @return IP 文本或 {@code null}
     * @throws SQLException 数据库访问异常
     * @author LJD
     */
    @Override
    public String getNullableResult(CallableStatement statement, int columnIndex) throws SQLException {
        return toText(statement.getObject(columnIndex));
    }

    private static String toText(Object value) {
        return value == null ? null : value.toString();
    }
}
