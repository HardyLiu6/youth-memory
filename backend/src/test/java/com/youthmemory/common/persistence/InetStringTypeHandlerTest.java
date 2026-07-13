package com.youthmemory.common.persistence;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.sql.Connection;
import java.sql.DatabaseMetaData;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.Types;
import org.apache.ibatis.type.JdbcType;
import org.junit.jupiter.api.Test;

class InetStringTypeHandlerTest {

    @Test
    void bindsPostgresqlInetAsOtherInsteadOfVarchar() throws Exception {
        PreparedStatement statement = statementFor("PostgreSQL");

        new InetStringTypeHandler().setNonNullParameter(
                statement, 1, "127.0.0.0/24", JdbcType.OTHER);

        verify(statement).setObject(1, "127.0.0.0/24", Types.OTHER);
    }

    @Test
    void bindsH2FixtureColumnAsString() throws Exception {
        PreparedStatement statement = statementFor("H2");

        new InetStringTypeHandler().setNonNullParameter(
                statement, 1, "127.0.0.0/24", JdbcType.VARCHAR);

        verify(statement).setString(1, "127.0.0.0/24");
    }

    @Test
    void readsInetValuesAsText() throws Exception {
        ResultSet resultSet = mock(ResultSet.class);
        when(resultSet.getObject("actor_ip")).thenReturn("127.0.0.0/24");

        assertThat(new InetStringTypeHandler().getNullableResult(resultSet, "actor_ip"))
                .isEqualTo("127.0.0.0/24");
    }

    private static PreparedStatement statementFor(String databaseProductName) throws Exception {
        PreparedStatement statement = mock(PreparedStatement.class);
        Connection connection = mock(Connection.class);
        DatabaseMetaData metadata = mock(DatabaseMetaData.class);
        when(statement.getConnection()).thenReturn(connection);
        when(connection.getMetaData()).thenReturn(metadata);
        when(metadata.getDatabaseProductName()).thenReturn(databaseProductName);
        return statement;
    }
}
