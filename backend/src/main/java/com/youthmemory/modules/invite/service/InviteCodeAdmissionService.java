package com.youthmemory.modules.invite.service;

import com.youthmemory.modules.invite.repository.InviteCodeRepository;
import java.time.OffsetDateTime;
import org.springframework.stereotype.Service;

/**
 * 邀请码准入服务，为其他业务模块提供不暴露持久化细节的一次性消费能力。
 *
 * @author LJD
 */
@Service
public class InviteCodeAdmissionService {

    private final InviteCodeRepository inviteCodeRepository;

    /**
     * 创建邀请码准入服务。
     *
     * @param inviteCodeRepository 邀请码仓储
     * @author LJD
     */
    public InviteCodeAdmissionService(InviteCodeRepository inviteCodeRepository) {
        this.inviteCodeRepository = inviteCodeRepository;
    }

    /**
     * 原子消费当前仍可用的邀请码。
     *
     * @param codeHash 邀请码哈希值
     * @param now 当前时间
     * @return 成功消费时返回 true
     * @author LJD
     */
    public boolean consumeUsableCode(String codeHash, OffsetDateTime now) {
        return inviteCodeRepository.consumeUsableCode(codeHash, now);
    }
}
