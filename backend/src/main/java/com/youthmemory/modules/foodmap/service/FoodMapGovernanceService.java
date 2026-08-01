package com.youthmemory.modules.foodmap.service;

import com.youthmemory.common.api.PageResponse;
import com.youthmemory.modules.activity.service.MemberActivityService;
import com.youthmemory.modules.foodmap.dto.FoodMapGovernanceProfileResponse;
import com.youthmemory.modules.foodmap.repository.FoodMapRepository;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 供后台模块调用的蹭饭地图治理应用服务。
 *
 * @author LJD
 */
@Service
public class FoodMapGovernanceService {

    private static final int DEFAULT_PAGE = 1;
    private static final int DEFAULT_PAGE_SIZE = 20;
    private static final int MAX_PAGE_SIZE = 50;

    private final FoodMapRepository repository;
    private final MemberActivityService activityService;

    /**
     * 创建地图治理应用服务。
     *
     * @param repository 地图仓储
     * @param activityService 成员动态服务
     * @author LJD
     */
    public FoodMapGovernanceService(FoodMapRepository repository, MemberActivityService activityService) {
        this.repository = repository;
        this.activityService = activityService;
    }

    /**
     * 按治理状态查询地图资料白名单分页。
     *
     * @param moderationStatus 治理状态筛选，为空时查询全部
     * @param page 请求页码
     * @param pageSize 请求每页数量
     * @return 稳定排序的治理资料分页
     * @author LJD
     */
    @Transactional(readOnly = true)
    public PageResponse<FoodMapGovernanceProfileResponse> listProfiles(
            ModerationStatus moderationStatus, int page, int pageSize) {
        int normalizedPage = Math.max(DEFAULT_PAGE, page);
        int normalizedPageSize = pageSize <= 0 ? DEFAULT_PAGE_SIZE : Math.min(pageSize, MAX_PAGE_SIZE);
        FoodMapRepository.GovernancePage result =
                repository.pageForGovernance(moderationStatus, normalizedPage, normalizedPageSize);
        return PageResponse.of(result.items(), normalizedPage, normalizedPageSize, result.total());
    }

    /**
     * 条件执行隐藏或恢复；不存在或当前状态陈旧时不更新。
     *
     * @param profileId 地图资料主键
     * @param adminId 管理员主键
     * @param action 治理动作
     * @return 成功更新一行时返回 true
     * @author LJD
     */
    @Transactional
    public boolean transitionProfile(UUID profileId, UUID adminId, FoodMapGovernanceAction action) {
        OffsetDateTime now = OffsetDateTime.now(ZoneOffset.UTC);
        UUID ownerId = action == FoodMapGovernanceAction.HIDE
                ? repository.findOwnerId(profileId).orElse(null)
                : null;
        boolean updated = switch (action) {
            case HIDE -> repository.hideNormalProfile(profileId, adminId, now);
            case RESTORE -> repository.restoreHiddenProfile(profileId, adminId);
        };
        if (updated && action == FoodMapGovernanceAction.HIDE && ownerId != null) {
            activityService.suppressFoodMapEvents(ownerId);
        }
        return updated;
    }
}
