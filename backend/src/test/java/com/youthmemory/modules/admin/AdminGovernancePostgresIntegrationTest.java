package com.youthmemory.modules.admin;

import static org.assertj.core.api.Assertions.assertThat;

import com.youthmemory.modules.admin.entity.AdminAuditLogEntity;
import com.youthmemory.modules.admin.dto.AdminUserActionRequest;
import com.youthmemory.modules.admin.repository.AdminAuditLogRepository;
import com.youthmemory.modules.admin.service.AdminUserGovernanceService;
import com.youthmemory.modules.user.service.UserAccountService;
import com.youthmemory.support.PostgresTestContainerSupport;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.MethodOrderer.OrderAnnotation;
import org.junit.jupiter.api.Order;
import org.junit.jupiter.api.TestMethodOrder;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

@SpringBootTest(properties = {"debug=false", "app.admin.bootstrap.enabled=false"})
@TestMethodOrder(OrderAnnotation.class)
class AdminGovernancePostgresIntegrationTest extends PostgresTestContainerSupport {

    @Autowired
    private AdminAuditLogRepository auditLogRepository;

    @Autowired
    private AdminUserGovernanceService governanceService;

    @Autowired
    private UserAccountService userAccountService;

    @Autowired
    private JdbcTemplate jdbcTemplate;

    @DynamicPropertySource
    static void postgresProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", POSTGRES::getJdbcUrl);
        registry.add("spring.datasource.username", POSTGRES::getUsername);
        registry.add("spring.datasource.password", POSTGRES::getPassword);
        registry.add("spring.datasource.driver-class-name", POSTGRES::getDriverClassName);
        registry.add("spring.flyway.enabled", () -> "true");
    }

    @Test
    @Order(2)
    void myBatisPersistsMaskedActorIpIntoPostgresqlInetColumn() {
        UUID actorId = insertUser("audit-actor@example.test", "USER");
        AdminAuditLogEntity auditLog = new AdminAuditLogEntity();
        auditLog.setId(UUID.randomUUID());
        auditLog.setActorId(actorId);
        auditLog.setActorIp("127.0.0.0/24");
        auditLog.setTargetType("USER");
        auditLog.setTargetId(actorId);
        auditLog.setAction("APPROVE");
        auditLog.setReasonSummary("测试审计");
        auditLog.setCreatedAt(OffsetDateTime.now(ZoneOffset.UTC));

        auditLogRepository.insert(auditLog);

        assertThat(jdbcTemplate.queryForObject(
                "SELECT actor_ip::text FROM admin_audit_logs WHERE id = ?",
                String.class,
                auditLog.getId())).isEqualTo("127.0.0.0/24");
    }

    @Test
    @Order(1)
    void concurrentBootstrapAcrossTransactionsCreatesExactlyOneAdministrator() throws Exception {
        CountDownLatch start = new CountDownLatch(1);
        try (ExecutorService executor = Executors.newFixedThreadPool(2)) {
            Future<Boolean> first = executor.submit(() -> bootstrapAfter(start, "admin-one@example.test"));
            Future<Boolean> second = executor.submit(() -> bootstrapAfter(start, "admin-two@example.test"));

            start.countDown();

            assertThat(first.get() ? 1 : 0).isNotEqualTo(second.get() ? 1 : 0);
        }
        assertThat(jdbcTemplate.queryForObject(
                "SELECT count(*) FROM users WHERE role = 'ADMIN' AND deleted_at IS NULL",
                Integer.class)).isEqualTo(1);
    }

    @Test
    @Order(3)
    void governanceStoresValidMaskedIpv6AndKeepsStoredCidrsStableInResponses() {
        UUID adminId = insertUser("governance-admin@example.test", "ADMIN", "ACTIVE");
        UUID ipv6TargetId = insertUser("ipv6-target@example.test", "USER", "PENDING");
        UUID cidrTargetId = insertUser("cidr-target@example.test", "USER", "PENDING");

        governanceService.patchUser(
                adminId,
                ipv6TargetId,
                new AdminUserActionRequest(null, "APPROVE", "IPv6 审计"),
                "2001:db8:abcd:12::1234");
        governanceService.patchUser(
                adminId,
                cidrTargetId,
                new AdminUserActionRequest(null, "APPROVE", "CIDR 审计"),
                "127.0.0.0/24");

        assertThat(jdbcTemplate.queryForObject(
                "SELECT actor_ip::text FROM admin_audit_logs WHERE target_id = ?",
                String.class,
                ipv6TargetId)).isEqualTo("2001:db8:abcd:12::/64");
        assertThat(governanceService.listAuditLogs(
                        adminId, "USER", cidrTargetId.toString(), "APPROVE", 1, 20)
                .items())
                .singleElement()
                .extracting(response -> response.actorIp())
                .isEqualTo("127.0.0.0/24");
    }

    private boolean bootstrapAfter(CountDownLatch start, String email) throws Exception {
        start.await();
        return userAccountService.bootstrapInitialAdmin(email, "test-password-hash");
    }

    private UUID insertUser(String email, String role) {
        return insertUser(email, role, "ACTIVE");
    }

    private UUID insertUser(String email, String role, String accountStatus) {
        return jdbcTemplate.queryForObject(
                """
                INSERT INTO users (real_name, nickname, email_normalized, password_hash, role, account_status)
                VALUES ('审计测试', '审计', ?, 'test-password-hash', ?, ?)
                RETURNING id
                """,
                UUID.class,
                email,
                role,
                accountStatus);
    }
}
