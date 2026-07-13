package com.youthmemory.modules.invite.service;

import com.youthmemory.common.api.PageResponse;
import com.youthmemory.modules.auth.service.InviteCodeHashService;
import com.youthmemory.modules.invite.dto.InviteCodeGovernanceCreateResult;
import com.youthmemory.modules.invite.dto.InviteCodeGovernanceView;
import com.youthmemory.modules.invite.entity.InviteCodeEntity;
import com.youthmemory.modules.invite.repository.InviteCodeRepository;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.OffsetDateTime;
import java.util.Base64;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 邀请码模块公开治理服务，封装邀请码实体和仓储访问。
 *
 * @author LJD
 */
@Service
public class InviteCodeGovernanceService {

    private static final int RANDOM_BYTES = 16;
    private static final String HASH_ALGORITHM = "HMAC_SHA256";

    private final InviteCodeRepository repository;
    private final InviteCodeHashService hashService;
    private final Clock clock;
    private final SecureRandom secureRandom;

    /**
     * 创建生产环境邀请码治理服务。
     *
     * @param repository 邀请码仓储
     * @param hashService 邀请码哈希服务
     * @author LJD
     */
    @Autowired
    public InviteCodeGovernanceService(
            InviteCodeRepository repository, InviteCodeHashService hashService) {
        this(repository, hashService, Clock.systemUTC());
    }

    /**
     * 创建可注入时间源的邀请码治理服务。
     *
     * @param repository 邀请码仓储
     * @param hashService 邀请码哈希服务
     * @param clock 时间源
     * @author LJD
     */
    public InviteCodeGovernanceService(
            InviteCodeRepository repository, InviteCodeHashService hashService, Clock clock) {
        this.repository = repository;
        this.hashService = hashService;
        this.clock = clock;
        this.secureRandom = new SecureRandom();
    }

    /**
     * 创建邀请码，仅在结果中一次性返回随机明文，持久化层只接收哈希。
     *
     * @param maxUses 最大使用次数
     * @param expiresAt 过期时间
     * @param note 内部备注
     * @param actorId 创建管理员主键
     * @return 创建结果
     * @author LJD
     */
    @Transactional
    public InviteCodeGovernanceCreateResult create(
            int maxUses, OffsetDateTime expiresAt, String note, UUID actorId) {
        OffsetDateTime now = OffsetDateTime.now(clock);
        String plaintext = generatePlaintext();
        InviteCodeEntity entity = new InviteCodeEntity();
        entity.setId(UUID.randomUUID());
        entity.setCodeHash(hashService.hash(plaintext));
        entity.setHashAlgorithm(HASH_ALGORITHM);
        entity.setMaxUses(maxUses);
        entity.setUsedCount(0);
        entity.setExpiresAt(expiresAt);
        entity.setDisabled(false);
        entity.setNote(note);
        entity.setCreatedAt(now);
        entity.setUpdatedAt(now);
        entity.setCreatedBy(actorId);
        entity.setUpdatedBy(actorId);
        entity.setVersion(0);
        repository.insert(entity);
        return new InviteCodeGovernanceCreateResult(
                entity.getId(), plaintext, maxUses, expiresAt, now);
    }

    /**
     * 分页查询邀请码安全视图。
     *
     * @param disabled 禁用状态筛选
     * @param page 页码
     * @param pageSize 每页数量
     * @return 安全视图分页
     * @author LJD
     */
    @Transactional(readOnly = true)
    public PageResponse<InviteCodeGovernanceView> list(Boolean disabled, int page, int pageSize) {
        var stored = repository.page(disabled, page, pageSize);
        return PageResponse.of(
                stored.getRecords().stream().map(InviteCodeGovernanceService::toView).toList(),
                page,
                pageSize,
                stored.getTotal());
    }

    /**
     * 仅当邀请码仍启用时执行禁用。
     *
     * @param inviteId 邀请码主键
     * @param actorId 管理员主键
     * @return 状态迁移成功时返回 true
     * @author LJD
     */
    @Transactional
    public boolean disable(UUID inviteId, UUID actorId) {
        return repository.disableIfEnabled(inviteId, actorId, OffsetDateTime.now(clock));
    }

    private String generatePlaintext() {
        byte[] bytes = new byte[RANDOM_BYTES];
        secureRandom.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    private static InviteCodeGovernanceView toView(InviteCodeEntity entity) {
        return new InviteCodeGovernanceView(
                entity.getId(),
                entity.getMaxUses(),
                entity.getUsedCount(),
                entity.getExpiresAt(),
                Boolean.TRUE.equals(entity.getDisabled()),
                entity.getDisabledAt(),
                entity.getNote(),
                entity.getCreatedAt());
    }
}
