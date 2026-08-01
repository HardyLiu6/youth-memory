package com.youthmemory.modules.activity.service;

import com.youthmemory.common.api.PageResponse;
import com.youthmemory.common.security.CurrentUserService;
import com.youthmemory.modules.activity.dto.MemberActivity;
import com.youthmemory.modules.activity.repository.MemberActivityRepository;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 成员动态应用服务，负责 ACTIVE 门禁、事件写入和隐私抑制。
 *
 * @author LJD
 */
@Service
public class MemberActivityService {

    private final CurrentUserService currentUserService;
    private final MemberActivityRepository repository;

    /**
     * 创建成员动态服务。
     *
     * @param currentUserService 当前用户门禁
     * @param repository 成员动态仓储
     * @author LJD
     */
    public MemberActivityService(CurrentUserService currentUserService, MemberActivityRepository repository) {
        this.currentUserService = currentUserService;
        this.repository = repository;
    }

    /**
     * 分页读取当前可见的可信成员动态。
     *
     * @param viewerId 查看者 ID
     * @param page 页码
     * @param pageSize 每页数量
     * @return 动态分页
     * @author LJD
     */
    @Transactional(readOnly = true)
    public PageResponse<MemberActivity> list(UUID viewerId, int page, int pageSize) {
        currentUserService.requireActive(viewerId);
        MemberActivityRepository.ActivityPage result = repository.pageVisible(page, pageSize);
        return PageResponse.of(result.items(), page, pageSize, result.total());
    }

    /** @param actorUserId 成员 ID @param type 事件类型 @param scope 可见范围 @author LJD */
    public boolean record(UUID actorUserId, MemberActivityType type, MemberActivityScope scope) {
        return repository.recordIfVisible(actorUserId, type, scope);
    }

    /** @param actorUserId 成员 ID @author LJD */
    public void suppressDirectoryEvents(UUID actorUserId) {
        repository.suppressDirectoryEvents(actorUserId);
    }

    /** @param actorUserId 成员 ID @author LJD */
    public void suppressFoodMapEvents(UUID actorUserId) {
        repository.suppressFoodMapEvents(actorUserId);
    }

    /** @param actorUserId 成员 ID @author LJD */
    public void suppressAllEvents(UUID actorUserId) {
        repository.suppressAllEvents(actorUserId);
    }

    /** @param actorUserId 成员 ID @param type 事件类型 @author LJD */
    public void suppressType(UUID actorUserId, MemberActivityType type) {
        repository.suppressType(actorUserId, type);
    }
}
