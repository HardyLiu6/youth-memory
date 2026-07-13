package com.youthmemory.modules.invite;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.youthmemory.modules.invite.repository.InviteCodeRepository;
import com.youthmemory.modules.invite.service.InviteCodeAdmissionService;
import java.time.OffsetDateTime;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

@ExtendWith(MockitoExtension.class)
class InviteCodeAdmissionServiceTest {

    @Mock
    private InviteCodeRepository inviteCodeRepository;

    @Test
    void consumeUsableCodeDelegatesAtomicConsumptionToRepository() {
        OffsetDateTime now = OffsetDateTime.parse("2026-07-13T01:00:00Z");
        String codeHash = "a".repeat(64);
        when(inviteCodeRepository.consumeUsableCode(codeHash, now)).thenReturn(true);

        boolean consumed = new InviteCodeAdmissionService(inviteCodeRepository)
                .consumeUsableCode(codeHash, now);

        assertThat(consumed).isTrue();
        verify(inviteCodeRepository).consumeUsableCode(codeHash, now);
    }
}
