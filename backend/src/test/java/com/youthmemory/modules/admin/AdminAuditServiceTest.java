package com.youthmemory.modules.admin;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.verify;

import com.youthmemory.modules.admin.entity.AdminAuditLogEntity;
import com.youthmemory.modules.admin.repository.AdminAuditLogRepository;
import com.youthmemory.modules.admin.service.AdminAuditService;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

@ExtendWith(MockitoExtension.class)
class AdminAuditServiceTest {

    @Mock
    private AdminAuditLogRepository adminAuditLogRepository;

    @Test
    void sanitizesSensitiveReasonAndMasksIpWhenAppendingAuditLog() {
        UUID actorId = UUID.randomUUID();
        UUID targetId = UUID.randomUUID();
        AdminAuditService service = new AdminAuditService(adminAuditLogRepository);

        service.append(
                actorId,
                "2001:db8:abcd:12::1",
                "USER",
                targetId,
                "REJECT",
                "联系 test@example.com，手机号 13800138000，链接 https://example.com/private");

        ArgumentCaptor<AdminAuditLogEntity> captor = ArgumentCaptor.forClass(AdminAuditLogEntity.class);
        verify(adminAuditLogRepository).insert(captor.capture());
        AdminAuditLogEntity auditLog = captor.getValue();
        assertThat(auditLog.getId()).isNotNull();
        assertThat(auditLog.getActorId()).isEqualTo(actorId);
        assertThat(auditLog.getActorIp()).isEqualTo("2001:db8:abcd:12:0:0:0:0/64");
        assertThat(auditLog.getTargetType()).isEqualTo("USER");
        assertThat(auditLog.getTargetId()).isEqualTo(targetId);
        assertThat(auditLog.getAction()).isEqualTo("REJECT");
        assertThat(auditLog.getReasonSummary())
                .doesNotContain("test@example.com", "13800138000", "example.com/private");
        assertThat(auditLog.getMetadata()).isNull();
        assertThat(auditLog.getCreatedAt()).isNotNull();
    }

    @Test
    void keepsBlankReasonAsNullAndMasksIpv4ToSubnet() {
        AdminAuditService service = new AdminAuditService(adminAuditLogRepository);

        service.append(UUID.randomUUID(), "192.168.7.42", "USER", UUID.randomUUID(), "DISABLE", "  ");

        ArgumentCaptor<AdminAuditLogEntity> captor = ArgumentCaptor.forClass(AdminAuditLogEntity.class);
        verify(adminAuditLogRepository).insert(captor.capture());
        assertThat(captor.getValue().getActorIp()).isEqualTo("192.168.7.0/24");
        assertThat(captor.getValue().getReasonSummary()).isNull();
    }
}
