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

    private static final String RAW_INVITE_CODE = "AbCdEfGhIjKlMnOpQrSt-_";
    private static final String INVITE_CODE_HMAC =
            "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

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

    @Test
    void redactsUnlabeledUrlSafeInviteCodeFromFreeText() {
        AdminAuditService service = new AdminAuditService(adminAuditLogRepository);

        String sanitized = service.sanitizeReasonSummary("活动批次 " + RAW_INVITE_CODE + " 请勿外传");

        assertThat(sanitized)
                .doesNotContain(RAW_INVITE_CODE)
                .contains("活动批次", "[token]", "请勿外传");
    }

    @Test
    void redactsUnlabeledHexHmacFromFreeText() {
        AdminAuditService service = new AdminAuditService(adminAuditLogRepository);

        String sanitized = service.sanitizeReasonSummary("签名 " + INVITE_CODE_HMAC + " 已停用");

        assertThat(sanitized)
                .doesNotContain(INVITE_CODE_HMAC)
                .contains("签名", "[hmac]", "已停用");
    }

    @Test
    void preservesOrdinaryChineseAuditReason() {
        AdminAuditService service = new AdminAuditService(adminAuditLogRepository);

        assertThat(service.sanitizeReasonSummary("校友活动结束后停用"))
                .isEqualTo("校友活动结束后停用");
    }

    @Test
    void preservesStandardUuid() {
        AdminAuditService service = new AdminAuditService(adminAuditLogRepository);

        assertThat(service.sanitizeReasonSummary("关联记录 550e8400-e29b-41d4-a716-446655440000"))
                .isEqualTo("关联记录 550e8400-e29b-41d4-a716-446655440000");
    }

    @Test
    void preservesLongAsciiBusinessIdentifier() {
        AdminAuditService service = new AdminAuditService(adminAuditLogRepository);

        assertThat(service.sanitizeReasonSummary("工单 ORDER-2026-GRADUATION-001 已处理"))
                .isEqualTo("工单 ORDER-2026-GRADUATION-001 已处理");
    }
}
