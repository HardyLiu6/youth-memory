package com.youthmemory.support;

import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

/**
 * Shared PostgreSQL Testcontainers fixture for integration tests that need real database semantics.
 *
 * @author LJD
 */
@Testcontainers
@SuppressWarnings("resource") // The Testcontainers extension owns the shared static container lifecycle.
public abstract class PostgresTestContainerSupport {

    /**
     * PostgreSQL 16 test database managed by the JUnit Testcontainers extension.
     */
    @Container
    protected static final PostgreSQLContainer<?> POSTGRES = new PostgreSQLContainer<>("postgres:16-alpine")
            .withDatabaseName("youth_memory_test")
            .withUsername("youth_memory")
            .withPassword("youth_memory_test_password");
}
