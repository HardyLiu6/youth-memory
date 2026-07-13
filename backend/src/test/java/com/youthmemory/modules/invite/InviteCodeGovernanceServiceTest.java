package com.youthmemory.modules.invite;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.youthmemory.modules.auth.service.InviteCodeHashService;
import com.youthmemory.modules.invite.entity.InviteCodeEntity;
import com.youthmemory.modules.invite.repository.InviteCodeRepository;
import com.youthmemory.modules.invite.service.InviteCodeGovernanceService;
import java.time.Clock;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

@ExtendWith(MockitoExtension.class)
class InviteCodeGovernanceServiceTest {

    private static final UUID ADMIN_ID = UUID.fromString("00000000-0000-0000-0000-000000000501");
    private static final UUID INVITE_ID = UUID.fromString("00000000-0000-0000-0000-000000000511");
    private static final OffsetDateTime NOW = OffsetDateTime.ofInstant(
            Instant.parse("2026-07-12T03:00:00Z"), ZoneOffset.UTC);

    @Mock
    private InviteCodeRepository repository;
    @Mock
    private InviteCodeHashService hashService;

    private InviteCodeGovernanceService service;

    @BeforeEach
    void setUp() {
        service = new InviteCodeGovernanceService(
                repository, hashService, Clock.fixed(NOW.toInstant(), ZoneOffset.UTC));
    }

    @Test
    void createReturnsAtLeast128BitPlaintextAndPersistsOnlyItsHmac() {
        when(hashService.hash(any())).thenReturn("a".repeat(64));

        var result = service.create(3, null, "校友活动批次", ADMIN_ID);

        assertThat(result.plaintext()).matches("^[A-Za-z0-9_-]{22,}$");
        ArgumentCaptor<String> plaintext = ArgumentCaptor.forClass(String.class);
        verify(hashService).hash(plaintext.capture());
        assertThat(plaintext.getValue()).isEqualTo(result.plaintext());
        ArgumentCaptor<InviteCodeEntity> stored = ArgumentCaptor.forClass(InviteCodeEntity.class);
        verify(repository).insert(stored.capture());
        assertThat(stored.getValue().getCodeHash()).isEqualTo("a".repeat(64));
        assertThat(stored.getValue().toString()).doesNotContain(result.plaintext());
    }

    @Test
    void listReturnsStableSafeViewsWithoutHashOrPlaintext() {
        InviteCodeEntity entity = new InviteCodeEntity();
        entity.setId(INVITE_ID);
        entity.setCodeHash("secret-hash");
        entity.setMaxUses(2);
        entity.setUsedCount(1);
        entity.setDisabled(false);
        entity.setCreatedAt(NOW);
        Page<InviteCodeEntity> stored = new Page<>(1, 20, 1);
        stored.setRecords(List.of(entity));
        when(repository.page(false, 1, 20)).thenReturn(stored);

        var result = service.list(false, 1, 20);

        assertThat(result.items()).singleElement().satisfies(view -> {
            assertThat(view.id()).isEqualTo(INVITE_ID);
            assertThat(view.toString()).doesNotContain("secret-hash", "plaintext");
        });
    }

    @Test
    void disableUsesConditionalRepositoryTransition() {
        when(repository.disableIfEnabled(INVITE_ID, ADMIN_ID, NOW)).thenReturn(true);

        assertThat(service.disable(INVITE_ID, ADMIN_ID)).isTrue();

        verify(repository).disableIfEnabled(INVITE_ID, ADMIN_ID, NOW);
    }
}
