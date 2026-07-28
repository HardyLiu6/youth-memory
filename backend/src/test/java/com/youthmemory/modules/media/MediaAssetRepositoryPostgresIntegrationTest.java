package com.youthmemory.modules.media;

import static org.assertj.core.api.Assertions.assertThat;

import com.youthmemory.modules.media.entity.MediaAssetEntity;
import com.youthmemory.modules.media.repository.MediaAssetRepository;
import com.youthmemory.support.PostgresTestContainerSupport;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

@SpringBootTest(properties = {"debug=false", "app.admin.bootstrap.enabled=false"})
@SuppressWarnings("null") // JDT cannot infer injected transaction manager nullness.
class MediaAssetRepositoryPostgresIntegrationTest extends PostgresTestContainerSupport {
    private static final UUID OWNER_ID = UUID.fromString("20000000-0000-0000-0000-000000000001");

    @Autowired private MediaAssetRepository repository;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private PlatformTransactionManager transactions;

    @DynamicPropertySource
    static void postgresProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", POSTGRES::getJdbcUrl);
        registry.add("spring.datasource.username", POSTGRES::getUsername);
        registry.add("spring.datasource.password", POSTGRES::getPassword);
        registry.add("spring.flyway.enabled", () -> true);
    }

    @BeforeEach
    void seedOwner() {
        jdbc.execute("TRUNCATE TABLE users CASCADE");
        jdbc.update("""
                INSERT INTO users (id, real_name, email_normalized, password_hash, role, account_status)
                VALUES (?, '媒体测试用户', 'media-tx@example.com', 'hash', 'USER', 'ACTIVE')
                """, OWNER_ID);
    }

    @Test
    void insertCommitsWhenOuterTransactionRollsBack() {
        UUID id = UUID.randomUUID();
        TransactionTemplate outer = new TransactionTemplate(transactions);
        outer.executeWithoutResult(status -> {
            repository.insert(asset(id));
            status.setRollbackOnly();
        });

        assertThat(count(id)).isOne();
        assertThat(jdbc.queryForObject("SELECT status FROM media_assets WHERE id = ?", String.class, id))
                .isEqualTo("TEMPORARY");
    }

    @Test
    void activationCommitsWhenOuterTransactionThrows() {
        UUID id = UUID.randomUUID();
        repository.insert(asset(id));
        try {
            new TransactionTemplate(transactions).executeWithoutResult(status -> {
                assertThat(repository.activateTemporary(id)).isTrue();
                throw new IllegalStateException("outer failure");
            });
        } catch (IllegalStateException expected) {
            assertThat(expected).hasMessage("outer failure");
        }

        assertThat(jdbc.queryForObject("SELECT status FROM media_assets WHERE id = ?", String.class, id))
                .isEqualTo("ACTIVE");
    }

    @Test
    void concurrentActivationSucceedsExactlyOnce() throws Exception {
        UUID id = UUID.randomUUID();
        repository.insert(asset(id));
        CountDownLatch start = new CountDownLatch(1);
        try (var executor = Executors.newFixedThreadPool(2)) {
            var first = executor.submit(() -> { start.await(); return repository.activateTemporary(id); });
            var second = executor.submit(() -> { start.await(); return repository.activateTemporary(id); });
            start.countDown();
            assertThat(List.of(first.get(), second.get())).containsExactlyInAnyOrder(true, false);
        }
    }

    @Test
    void concurrentActivationAndCleanupClaimHaveExactlyOneWinner() throws Exception {
        UUID id = UUID.randomUUID();
        MediaAssetEntity candidate = asset(id);
        candidate.setUpdatedAt(OffsetDateTime.now().minusDays(2));
        repository.insert(candidate);
        OffsetDateTime cutoff = OffsetDateTime.now().minusDays(1);
        CountDownLatch ready = new CountDownLatch(2);
        CountDownLatch start = new CountDownLatch(1);

        try (var executor = Executors.newFixedThreadPool(2)) {
            var activation = executor.submit(() -> {
                ready.countDown();
                start.await();
                return repository.activateTemporary(id);
            });
            var cleanupClaim = executor.submit(() -> {
                ready.countDown();
                start.await();
                return repository.claimTemporaryForDeletion(id, cutoff, OffsetDateTime.now());
            });
            assertThat(ready.await(5, TimeUnit.SECONDS)).isTrue();
            start.countDown();

            assertThat(List.of(
                    activation.get(5, TimeUnit.SECONDS),
                    cleanupClaim.get(5, TimeUnit.SECONDS)))
                    .containsExactlyInAnyOrder(true, false);
        }

        assertThat(jdbc.queryForObject("SELECT status FROM media_assets WHERE id = ?", String.class, id))
                .isIn("ACTIVE", "PENDING_DELETE");
    }

    @Test
    void cleanupClaimPreventsLaterActivationAndCommitsAcrossOuterRollback() {
        UUID id = UUID.randomUUID();
        MediaAssetEntity candidate = asset(id);
        candidate.setUpdatedAt(OffsetDateTime.now().minusDays(2));
        repository.insert(candidate);
        OffsetDateTime cutoff = OffsetDateTime.now().minusDays(1);

        new TransactionTemplate(transactions).executeWithoutResult(status -> {
            assertThat(repository.claimTemporaryForDeletion(id, cutoff, OffsetDateTime.now())).isTrue();
            status.setRollbackOnly();
        });

        assertThat(repository.activateTemporary(id)).isFalse();
        assertThat(jdbc.queryForObject("SELECT status FROM media_assets WHERE id = ?", String.class, id))
                .isEqualTo("PENDING_DELETE");
    }

    @Test
    void pendingCleanupSoftDeleteCommitsAcrossOuterRollback() {
        UUID id = UUID.randomUUID();
        MediaAssetEntity candidate = asset(id);
        candidate.setStatus("PENDING_DELETE");
        repository.insert(candidate);
        OffsetDateTime deletedAt = OffsetDateTime.now();

        new TransactionTemplate(transactions).executeWithoutResult(status -> {
            assertThat(repository.softDeletePending(id, deletedAt)).isTrue();
            status.setRollbackOnly();
        });

        assertThat(jdbc.queryForMap("SELECT status, deleted_at FROM media_assets WHERE id = ?", id))
                .containsEntry("status", "DELETED")
                .containsKey("deleted_at");
    }

    @Test
    void scheduleDeletionIsOwnerOnlyAndIdempotentlyMovesActiveAssetToPendingDelete() {
        UUID id = UUID.randomUUID();
        MediaAssetEntity candidate = asset(id);
        candidate.setStatus("ACTIVE");
        repository.insert(candidate);
        OffsetDateTime now = OffsetDateTime.now();

        assertThat(repository.scheduleDeletion(UUID.randomUUID(), id, now)).isFalse();
        assertThat(repository.scheduleDeletion(OWNER_ID, id, now)).isTrue();
        assertThat(repository.scheduleDeletion(OWNER_ID, id, now.plusSeconds(1))).isTrue();
        assertThat(jdbc.queryForObject("SELECT status FROM media_assets WHERE id = ?", String.class, id))
                .isEqualTo("PENDING_DELETE");
    }

    private long count(UUID id) {
        return jdbc.queryForObject("SELECT count(*) FROM media_assets WHERE id = ?", Long.class, id);
    }

    private static MediaAssetEntity asset(UUID id) {
        MediaAssetEntity asset = new MediaAssetEntity();
        OffsetDateTime now = OffsetDateTime.now();
        asset.setId(id); asset.setOwnerId(OWNER_ID); asset.setBucketName("private-media");
        asset.setObjectKey("temporary/" + id + ".webp"); asset.setContentType("image/webp");
        asset.setSizeBytes(1L); asset.setWidth(1); asset.setHeight(1);
        asset.setSha256("a".repeat(64)); asset.setPurpose("AVATAR"); asset.setStatus("TEMPORARY");
        asset.setCreatedAt(now); asset.setUpdatedAt(now); asset.setCreatedBy(OWNER_ID);
        asset.setUpdatedBy(OWNER_ID); asset.setVersion(0);
        return asset;
    }
}
