package com.youthmemory.modules.invite;

import static org.assertj.core.api.Assertions.assertThat;

import com.youthmemory.modules.invite.entity.InviteCodeEntity;
import com.youthmemory.modules.invite.repository.InviteCodeMapper;
import com.youthmemory.modules.invite.repository.InviteCodeRepository;
import java.lang.reflect.Field;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.jdbc.Sql;

@SpringBootTest(properties = "debug=false")
@Sql(statements = {
        "DROP TABLE IF EXISTS invite_codes",
        """
        CREATE TABLE invite_codes (
            id UUID DEFAULT RANDOM_UUID() PRIMARY KEY,
            code_hash CHAR(64) NOT NULL,
            hash_algorithm VARCHAR(32) NOT NULL DEFAULT 'HMAC_SHA256',
            max_uses INTEGER NOT NULL DEFAULT 1,
            used_count INTEGER NOT NULL DEFAULT 0,
            expires_at TIMESTAMP WITH TIME ZONE,
            disabled BOOLEAN NOT NULL DEFAULT false,
            disabled_at TIMESTAMP WITH TIME ZONE,
            disabled_by UUID,
            note VARCHAR(128),
            created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
            created_by UUID,
            updated_by UUID,
            deleted_at TIMESTAMP WITH TIME ZONE,
            version INTEGER NOT NULL DEFAULT 0,
            CONSTRAINT ck_invite_codes_hash_algorithm CHECK (hash_algorithm = 'HMAC_SHA256'),
            CONSTRAINT ck_invite_codes_hash CHECK (REGEXP_LIKE(code_hash, '^[0-9a-f]{64}$')),
            CONSTRAINT ck_invite_codes_max_uses CHECK (max_uses >= 1),
            CONSTRAINT ck_invite_codes_used_count CHECK (used_count >= 0 AND used_count <= max_uses),
            CONSTRAINT ck_invite_codes_disabled_at CHECK (disabled = false OR disabled_at IS NOT NULL)
        );
        """,
        "CREATE UNIQUE INDEX uk_invite_codes_hash ON invite_codes(code_hash)"
})
@SuppressWarnings("null") // JDT cannot infer non-null contracts across AssertJ extractors.
class InviteCodeRepositoryTest {

    private static final OffsetDateTime NOW = OffsetDateTime.of(2026, 7, 9, 12, 0, 0, 0, ZoneOffset.UTC);
    private static final UUID ADMIN_ID = UUID.fromString("00000000-0000-0000-0000-000000000401");
    private static final UUID CREATOR_ID = UUID.fromString("00000000-0000-0000-0000-000000000402");

    @Autowired
    private InviteCodeRepository inviteCodeRepository;

    @Autowired
    private InviteCodeMapper inviteCodeMapper;

    @Autowired
    private JdbcTemplate jdbcTemplate;

    @Test
    void activeUnusedCodeConsumesOnceAndIncrementsUsedCount() {
        String codeHash = hash('a');
        InviteCodeEntity entity = inviteCode(codeHash);
        entity.setMaxUses(1);
        entity.setUsedCount(0);
        entity.setExpiresAt(NOW.plusDays(1));
        inviteCodeRepository.insert(entity);

        boolean consumed = inviteCodeRepository.consumeUsableCode(codeHash, NOW);

        assertThat(consumed).isTrue();
        assertThat(inviteCodeRepository.findByHash(codeHash))
                .isPresent()
                .get()
                .extracting(InviteCodeEntity::getUsedCount)
                .isEqualTo(1);
    }

    @Test
    void unusableCodesReturnFalseWithoutDistinguishingReason() {
        insertDisabledCode(hash('b'));
        insertExpiredCode(hash('c'));
        insertExhaustedCode(hash('d'));
        insertSoftDeletedCode(hash('e'));

        List<String> hashes = List.of(hash('b'), hash('c'), hash('d'), hash('e'), hash('f'));

        assertThat(hashes)
                .allSatisfy(codeHash -> assertThat(inviteCodeRepository.consumeUsableCode(codeHash, NOW)).isFalse());
    }

    @Test
    void creationStoresHashOnlyAndNeverStoresPlaintext() {
        String plaintext = "P0-INVITE-PLAINTEXT";
        String codeHash = hash('1');
        InviteCodeEntity entity = inviteCode(codeHash);
        entity.setNote("内部备注");

        inviteCodeRepository.insert(entity);

        Map<String, Object> row = jdbcTemplate.queryForMap("SELECT * FROM invite_codes WHERE id = ?", entity.getId());
        assertThat(row.get("CODE_HASH")).isEqualTo(codeHash);
        assertThat(row.values())
                .filteredOn(value -> value != null)
                .map(Object::toString)
                .noneSatisfy(value -> assertThat(value).contains(plaintext));
        assertThat(InviteCodeEntity.class.getDeclaredFields())
                .extracting(Field::getName)
                .doesNotContain("code", "plainText", "plaintext", "inviteCode");
    }

    @Test
    void entityMappingUsesV1InviteCodeColumnSet() {
        UUID id = UUID.fromString("00000000-0000-0000-0000-000000000411");
        UUID disabledBy = UUID.fromString("00000000-0000-0000-0000-000000000412");
        UUID createdBy = UUID.fromString("00000000-0000-0000-0000-000000000413");
        UUID updatedBy = UUID.fromString("00000000-0000-0000-0000-000000000414");
        OffsetDateTime disabledAt = NOW.minusHours(2);
        OffsetDateTime deletedAt = NOW.plusDays(5);
        InviteCodeEntity entity = inviteCode(hash('2'));
        entity.setId(id);
        entity.setHashAlgorithm("HMAC_SHA256");
        entity.setMaxUses(5);
        entity.setUsedCount(3);
        entity.setExpiresAt(NOW.plusDays(2));
        entity.setDisabled(true);
        entity.setDisabledAt(disabledAt);
        entity.setDisabledBy(disabledBy);
        entity.setNote("映射测试");
        entity.setCreatedBy(createdBy);
        entity.setUpdatedBy(updatedBy);
        entity.setDeletedAt(deletedAt);
        entity.setVersion(7);

        inviteCodeRepository.insert(entity);

        InviteCodeEntity stored = inviteCodeMapper.selectById(id);
        assertThat(stored.getCodeHash()).isEqualTo(hash('2'));
        assertThat(stored.getHashAlgorithm()).isEqualTo("HMAC_SHA256");
        assertThat(stored.getMaxUses()).isEqualTo(5);
        assertThat(stored.getUsedCount()).isEqualTo(3);
        assertThat(stored.getExpiresAt()).isEqualTo(NOW.plusDays(2));
        assertThat(stored.getDisabled()).isTrue();
        assertThat(stored.getDisabledAt()).isEqualTo(disabledAt);
        assertThat(stored.getDisabledBy()).isEqualTo(disabledBy);
        assertThat(stored.getNote()).isEqualTo("映射测试");
        assertThat(stored.getCreatedBy()).isEqualTo(createdBy);
        assertThat(stored.getUpdatedBy()).isEqualTo(updatedBy);
        assertThat(stored.getDeletedAt()).isEqualTo(deletedAt);
        assertThat(stored.getVersion()).isEqualTo(7);
    }

    @Test
    void findByHashIgnoresSoftDeletedCodes() {
        String codeHash = hash('3');
        insertSoftDeletedCode(codeHash);

        Optional<InviteCodeEntity> stored = inviteCodeRepository.findByHash(codeHash);

        assertThat(stored).isEmpty();
    }

    @Test
    void disableMarksCodeUnusableAndRecordsAdmin() {
        String codeHash = hash('4');
        InviteCodeEntity entity = inviteCode(codeHash);
        inviteCodeRepository.insert(entity);

        inviteCodeRepository.disable(entity.getId(), ADMIN_ID, NOW);

        InviteCodeEntity stored = inviteCodeRepository.findByHash(codeHash).orElseThrow();
        assertThat(stored.getDisabled()).isTrue();
        assertThat(stored.getDisabledAt()).isEqualTo(NOW);
        assertThat(stored.getDisabledBy()).isEqualTo(ADMIN_ID);
        assertThat(stored.getUpdatedBy()).isEqualTo(ADMIN_ID);
        assertThat(inviteCodeRepository.consumeUsableCode(codeHash, NOW)).isFalse();
    }

    private void insertDisabledCode(String codeHash) {
        InviteCodeEntity entity = inviteCode(codeHash);
        entity.setDisabled(true);
        entity.setDisabledAt(NOW.minusHours(1));
        inviteCodeRepository.insert(entity);
    }

    private void insertExpiredCode(String codeHash) {
        InviteCodeEntity entity = inviteCode(codeHash);
        entity.setExpiresAt(NOW.minusNanos(1));
        inviteCodeRepository.insert(entity);
    }

    private void insertExhaustedCode(String codeHash) {
        InviteCodeEntity entity = inviteCode(codeHash);
        entity.setMaxUses(2);
        entity.setUsedCount(2);
        inviteCodeRepository.insert(entity);
    }

    private void insertSoftDeletedCode(String codeHash) {
        InviteCodeEntity entity = inviteCode(codeHash);
        entity.setDeletedAt(NOW.minusHours(1));
        inviteCodeRepository.insert(entity);
    }

    private static InviteCodeEntity inviteCode(String codeHash) {
        InviteCodeEntity entity = new InviteCodeEntity();
        entity.setId(UUID.randomUUID());
        entity.setCodeHash(codeHash);
        entity.setHashAlgorithm("HMAC_SHA256");
        entity.setMaxUses(1);
        entity.setUsedCount(0);
        entity.setExpiresAt(NOW.plusDays(1));
        entity.setDisabled(false);
        entity.setCreatedAt(NOW.minusDays(1));
        entity.setUpdatedAt(NOW.minusDays(1));
        entity.setCreatedBy(CREATOR_ID);
        entity.setVersion(0);
        return entity;
    }

    private static String hash(char character) {
        return String.valueOf(character).repeat(64);
    }
}
