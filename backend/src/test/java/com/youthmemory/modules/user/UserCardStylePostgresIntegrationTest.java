package com.youthmemory.modules.user;

import static org.assertj.core.api.Assertions.assertThat;

import com.youthmemory.modules.user.card.CardAccent;
import com.youthmemory.modules.user.card.CardAvatarShape;
import com.youthmemory.modules.user.card.CardBackground;
import com.youthmemory.modules.user.card.UpdateCardStyleRequest;
import com.youthmemory.modules.user.card.UserCardStyleRepository;
import com.youthmemory.support.PostgresTestContainerSupport;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.jdbc.Sql;

@SpringBootTest(properties = {"debug=false", "app.admin.bootstrap.enabled=false"})
@Sql(scripts = "/db/testdata/user-profile-directory.sql")
class UserCardStylePostgresIntegrationTest extends PostgresTestContainerSupport {

    private static final UUID OWNER_ID = UUID.fromString("70000000-0000-0000-0000-000000000001");
    private static final UUID ASSET_ID = UUID.fromString("82000000-0000-0000-0000-000000000001");
    private static final OffsetDateTime NOW = OffsetDateTime.of(
            2026, 8, 6, 8, 0, 0, 0, ZoneOffset.UTC);

    @Autowired private UserCardStyleRepository repository;
    @Autowired private JdbcTemplate jdbcTemplate;

    @DynamicPropertySource
    static void postgresProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", POSTGRES::getJdbcUrl);
        registry.add("spring.datasource.username", POSTGRES::getUsername);
        registry.add("spring.datasource.password", POSTGRES::getPassword);
        registry.add("spring.datasource.driver-class-name", POSTGRES::getDriverClassName);
        registry.add("spring.flyway.enabled", () -> "true");
    }

    @Test
    void builtInUpsertPersistsAFullReplacementAndRejectsAStaleVersion() {
        UpdateCardStyleRequest first = request(CardBackground.GRAIN, CardAccent.DEFAULT, true);
        UpdateCardStyleRequest replacement = request(CardBackground.BLUEPRINT, CardAccent.BLUE, false);

        assertThat(repository.upsertBuiltIn(OWNER_ID, first, null, OWNER_ID, NOW)).isTrue();
        assertThat(repository.upsertBuiltIn(OWNER_ID, replacement, 0, OWNER_ID, NOW.plusSeconds(1))).isTrue();
        assertThat(repository.upsertBuiltIn(OWNER_ID, first, 0, OWNER_ID, NOW.plusSeconds(2))).isFalse();

        UserCardStyleRepository.StoredCardStyle stored = repository.findByUserId(OWNER_ID).orElseThrow();
        assertThat(stored.version()).isEqualTo(1);
        assertThat(stored.style().background()).isEqualTo(CardBackground.BLUEPRINT);
        assertThat(stored.style().accent()).isEqualTo(CardAccent.BLUE);
        assertThat(stored.style().showAvatar()).isFalse();
        assertThat(stored.style().showCurrentStatus()).isFalse();
    }

    @Test
    void customBindingCanBeConditionallyBoundAndClearedWithoutLeakingPastVersions() {
        insertBackgroundAsset();
        assertThat(repository.bindCustom(OWNER_ID, ASSET_ID, null, OWNER_ID, NOW)).isTrue();

        UserCardStyleRepository.StoredCardStyle custom = repository.lockByUserId(OWNER_ID).orElseThrow();
        assertThat(custom.style().background()).isEqualTo(CardBackground.CUSTOM);
        assertThat(custom.style().backgroundAssetId()).isEqualTo(ASSET_ID);

        assertThat(repository.clearBindingIfMatches(
                OWNER_ID, ASSET_ID, custom.version() - 1, OWNER_ID, NOW.plusSeconds(1))).isFalse();
        assertThat(repository.clearBindingIfMatches(
                OWNER_ID, ASSET_ID, custom.version(), OWNER_ID, NOW.plusSeconds(1))).isTrue();
        assertThat(repository.findByUserId(OWNER_ID).orElseThrow().style().background())
                .isEqualTo(CardBackground.GRAIN);
    }

    @Test
    void everyReadAndWriteIgnoresSoftDeletedStyleRows() {
        assertThat(repository.upsertBuiltIn(
                OWNER_ID, request(CardBackground.WARM, CardAccent.GREEN, true), null, OWNER_ID, NOW)).isTrue();
        jdbcTemplate.update(
                "UPDATE user_card_styles SET deleted_at = ? WHERE user_id = ?", NOW.plusSeconds(1), OWNER_ID);
        insertBackgroundAsset();

        assertThat(repository.findByUserId(OWNER_ID)).isEmpty();
        assertThat(repository.lockByUserId(OWNER_ID)).isEmpty();
        assertThat(repository.upsertBuiltIn(
                OWNER_ID, request(CardBackground.GRAIN, CardAccent.DEFAULT, true), null,
                OWNER_ID, NOW.plusSeconds(2))).isFalse();
        assertThat(repository.bindCustom(
                OWNER_ID, ASSET_ID, null, OWNER_ID, NOW.plusSeconds(2))).isFalse();
        assertThat(repository.clearBindingIfMatches(
                OWNER_ID, ASSET_ID, 0, OWNER_ID, NOW.plusSeconds(2))).isFalse();
    }

    @Test
    void concurrentUpdatesWithTheSameVersionAllowExactlyOneWinner() throws Exception {
        assertThat(repository.upsertBuiltIn(
                OWNER_ID, request(CardBackground.GRAIN, CardAccent.DEFAULT, true), null, OWNER_ID, NOW)).isTrue();
        CountDownLatch ready = new CountDownLatch(2);
        CountDownLatch start = new CountDownLatch(1);
        ExecutorService executor = Executors.newFixedThreadPool(2);
        try {
            Future<Boolean> blue = executor.submit(() -> concurrentUpdate(
                    request(CardBackground.BLUEPRINT, CardAccent.BLUE, false), ready, start));
            Future<Boolean> green = executor.submit(() -> concurrentUpdate(
                    request(CardBackground.CAMPUS, CardAccent.GREEN, true), ready, start));
            assertThat(ready.await(10, TimeUnit.SECONDS)).isTrue();
            start.countDown();

            assertThat(List.of(blue.get(10, TimeUnit.SECONDS), green.get(10, TimeUnit.SECONDS)))
                    .containsExactlyInAnyOrder(true, false);
        } finally {
            start.countDown();
            executor.shutdownNow();
        }

        assertThat(repository.findByUserId(OWNER_ID).orElseThrow().version()).isEqualTo(1);
    }

    private boolean concurrentUpdate(
            UpdateCardStyleRequest request, CountDownLatch ready, CountDownLatch start) throws InterruptedException {
        ready.countDown();
        assertThat(start.await(10, TimeUnit.SECONDS)).isTrue();
        return repository.upsertBuiltIn(OWNER_ID, request, 0, OWNER_ID, NOW.plusSeconds(1));
    }

    private void insertBackgroundAsset() {
        jdbcTemplate.update(
                """
                INSERT INTO media_assets (
                    id, owner_id, bucket_name, object_key, content_type, size_bytes,
                    sha256, purpose, status
                ) VALUES (?, ?, 'private-media', 'card-backgrounds/random.webp',
                    'image/webp', 128,
                    'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
                    'PROFILE_CARD_BACKGROUND', 'ACTIVE')
                """,
                ASSET_ID, OWNER_ID);
    }

    private static UpdateCardStyleRequest request(
            CardBackground background, CardAccent accent, boolean visible) {
        return new UpdateCardStyleRequest(
                background, accent, CardAvatarShape.SQUIRCLE,
                visible, !visible, visible, !visible, visible, !visible, visible);
    }
}
