package com.youthmemory.common.persistence;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.nio.ByteBuffer;
import java.sql.CallableStatement;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.Types;
import java.util.UUID;
import org.apache.ibatis.type.JdbcType;
import org.junit.jupiter.api.Test;

class UuidTypeHandlerTest {
    private final UuidTypeHandler handler = new UuidTypeHandler();

    @Test
    void bindsUuidAsTextForVarcharColumnsAndAsNativeValueOtherwise() throws Exception {
        UUID value = UUID.randomUUID();
        PreparedStatement statement = mock(PreparedStatement.class);

        handler.setNonNullParameter(statement, 1, value, JdbcType.VARCHAR);
        handler.setNonNullParameter(statement, 2, value, JdbcType.OTHER);

        verify(statement).setString(1, value.toString());
        verify(statement).setObject(2, value, Types.OTHER);
    }

    @Test
    void readsNullNativeAndTextUuidRepresentations() throws Exception {
        UUID value = UUID.randomUUID();
        ResultSet resultSet = mock(ResultSet.class);
        when(resultSet.getObject("null_id")).thenReturn(null);
        when(resultSet.getObject("native_id")).thenReturn(value);
        when(resultSet.getObject(3)).thenReturn(value.toString());

        assertThat(handler.getNullableResult(resultSet, "null_id")).isNull();
        assertThat(handler.getNullableResult(resultSet, "native_id")).isEqualTo(value);
        assertThat(handler.getNullableResult(resultSet, 3)).isEqualTo(value);
    }

    @Test
    void readsSixteenByteUuidAndFallsBackToObjectText() throws Exception {
        UUID value = UUID.randomUUID();
        byte[] bytes = ByteBuffer.allocate(16)
                .putLong(value.getMostSignificantBits())
                .putLong(value.getLeastSignificantBits())
                .array();
        CallableStatement callable = mock(CallableStatement.class);
        ResultSet resultSet = mock(ResultSet.class);
        when(callable.getObject(1)).thenReturn(bytes);
        when(resultSet.getObject(2)).thenReturn(new StringBuilder(value.toString()));

        assertThat(handler.getNullableResult(callable, 1)).isEqualTo(value);
        assertThat(handler.getNullableResult(resultSet, 2)).isEqualTo(value);
    }

    @Test
    void rejectsBlankTextAndWrongLengthBinaryValues() throws Exception {
        ResultSet resultSet = mock(ResultSet.class);
        when(resultSet.getObject(1)).thenReturn("   ");
        when(resultSet.getObject(2)).thenReturn(new byte[15]);

        assertThatThrownBy(() -> handler.getNullableResult(resultSet, 1))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> handler.getNullableResult(resultSet, 2))
                .isInstanceOf(IllegalArgumentException.class);
    }
}
