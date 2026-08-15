package com.youthmemory.modules.user.service;

import com.youthmemory.common.api.ApiResultCode;
import com.youthmemory.common.api.PageResponse;
import com.youthmemory.common.exception.BusinessException;
import com.youthmemory.common.security.CurrentUserService;
import com.youthmemory.modules.user.dto.ContactRevealRequest;
import com.youthmemory.modules.user.dto.ContactRevealResponse;
import com.youthmemory.modules.user.dto.DirectoryUserResponse;
import com.youthmemory.modules.user.dto.PublicUserProfileResponse;
import com.youthmemory.modules.user.dto.UserContactResponse;
import com.youthmemory.modules.user.card.CardStyleResponse;
import com.youthmemory.modules.user.card.UserCardStyleService;
import com.youthmemory.modules.user.entity.ContactViewLogEntity;
import com.youthmemory.modules.user.entity.UserContactEntity;
import com.youthmemory.modules.user.repository.ContactViewLogRepository;
import com.youthmemory.modules.user.repository.DirectoryUserProjection;
import com.youthmemory.modules.user.repository.UserContactRepository;
import com.youthmemory.modules.user.repository.UserRepository;
import java.time.Clock;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Collection;
import java.util.UUID;
import java.util.Map;
import java.util.stream.Collectors;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 同学录查询与受控联系方式明文查看服务。
 *
 * @author LJD
 */
@Service
public class DirectoryService {

    private static final int DISPLAY_SECONDS = 60;
    private static final int MAX_USER_AGENT_LENGTH = 512;

    private final CurrentUserService currentUserService;
    private final UserRepository userRepository;
    private final UserContactRepository contactRepository;
    private final ContactViewLogRepository viewLogRepository;
    private final ContactRevealRateLimiter rateLimiter;
    private final ContactEncryptionService encryptionService;
    private final ContactMaskingService maskingService;
    private final OriginIpMasker originIpMasker;
    private final Clock clock;
    private final UserCardStyleService cardStyleService;

    /**
     * 创建同学录服务。
     *
     * @param currentUserService 当前用户校验服务
     * @param userRepository 用户仓储
     * @param contactRepository 联系方式仓储
     * @param viewLogRepository 查看审计仓储
     * @param rateLimiter 联系方式查看限流器
     * @param encryptionService 联系方式加解密服务
     * @param maskingService 联系方式脱敏服务
     * @param originIpMasker 请求来源 IP 脱敏组件
     * @param clock 应用时钟
     * @param cardStyleService 名片样式服务
     * @author LJD
     */
    public DirectoryService(
            CurrentUserService currentUserService,
            UserRepository userRepository,
            UserContactRepository contactRepository,
            ContactViewLogRepository viewLogRepository,
            ContactRevealRateLimiter rateLimiter,
            ContactEncryptionService encryptionService,
            ContactMaskingService maskingService,
            OriginIpMasker originIpMasker,
            Clock clock,
            UserCardStyleService cardStyleService) {
        this.currentUserService = currentUserService;
        this.userRepository = userRepository;
        this.contactRepository = contactRepository;
        this.viewLogRepository = viewLogRepository;
        this.rateLimiter = rateLimiter;
        this.encryptionService = encryptionService;
        this.maskingService = maskingService;
        this.originIpMasker = originIpMasker;
        this.clock = clock;
        this.cardStyleService = cardStyleService;
    }

    /**
     * 分页查询应用统一隐私谓词后的同学录。
     *
     * @param viewerId 查看者主键
     * @param keyword 昵称或允许展示的真实姓名关键字
     * @param cityCode 受控城市编码
     * @param currentStatus 当前状态
     * @param className 班级名称
     * @param graduationYear 毕业年份
     * @param page 从 1 开始的页码
     * @param pageSize 每页记录数
     * @return 同学录分页响应
     * @author LJD
     */
    @Transactional(readOnly = true)
    public PageResponse<DirectoryUserResponse> listDirectory(
            UUID viewerId, String keyword, String cityCode, String currentStatus,
            String className, Short graduationYear, int page, int pageSize) {
        currentUserService.requireActive(viewerId);
        var result = userRepository.pageDirectory(
                keyword, cityCode, currentStatus, className, graduationYear,
                page, pageSize);
        Map<UUID, List<UserContactResponse>> contactsByUser = loadVisibleContacts(result.items());
        List<DirectoryUserResponse> responses = result.items().stream()
                .map(user -> toResponse(user, contactsByUser.getOrDefault(user.userId(), List.of())))
                .toList();
        return PageResponse.of(responses, page, pageSize, result.total());
    }

    /**
     * 查询应用同一可见性谓词后的目录用户详情。
     *
     * @param viewerId 查看者主键
     * @param targetUserId 目标用户主键
     * @return 经隐私过滤的目录详情
     * @author LJD
     */
    @Transactional(readOnly = true)
    public PublicUserProfileResponse getDirectoryUser(UUID viewerId, UUID targetUserId) {
        currentUserService.requireActive(viewerId);
        return userRepository.findDirectoryById(targetUserId)
                .map(user -> toPublicResponse(user, loadVisibleContacts(List.of(user))
                        .getOrDefault(user.userId(), List.of()), cardStyleService.get(user.userId())))
                .orElseThrow(() -> new BusinessException(ApiResultCode.NOT_FOUND));
    }

    /**
     * 为其他成员发现模块批量提供公开联系方式的脱敏投影。
     * 调用者只能获得对 ACTIVE 成员公开的记录，不返回明文、密文或密钥标识。
     *
     * @param viewerId 当前查看者主键
     * @param targetUserIds 当前页面中的目标用户主键集合
     * @return 目标用户主键到脱敏联系方式列表的不可变映射
     * @author LJD
     */
    @Transactional(readOnly = true)
    public Map<UUID, List<UserContactResponse>> listMaskedVisibleContacts(
            UUID viewerId, Collection<UUID> targetUserIds) {
        currentUserService.requireActive(viewerId);
        if (targetUserIds == null || targetUserIds.isEmpty()) {
            return Map.of();
        }
        List<DirectoryUserProjection> targets = targetUserIds.stream()
                .distinct()
                .map(userId -> new DirectoryUserProjection(
                        userId, null, null, null, null, null, null, null, null, null))
                .toList();
        return Map.copyOf(loadVisibleContacts(targets));
    }

    /**
     * 在查看者数据库行锁保护下查看一条公开联系方式并追加成功审计。
     *
     * @param viewerId 查看者主键
     * @param targetUserId 目标用户主键
     * @param request 查看请求
     * @param remoteIp 请求来源 IP
     * @param userAgent 请求 User-Agent
     * @return 单条联系方式明文响应
     * @author LJD
     */
    @Transactional
    public ContactRevealResponse revealContact(
            UUID viewerId,
            UUID targetUserId,
            ContactRevealRequest request,
            String remoteIp,
            String userAgent) {
        if (viewerId.equals(targetUserId)) {
            throw new BusinessException(ApiResultCode.BAD_REQUEST);
        }
        Map<UUID, String> lockedStatuses = userRepository.lockAccountStatusesInStableOrder(viewerId, targetUserId);
        String viewerStatus = lockedStatuses.get(viewerId);
        if (viewerStatus == null) {
            throw new BusinessException(ApiResultCode.FORBIDDEN);
        }
        if (!"ACTIVE".equals(viewerStatus)) {
            throw new BusinessException(ApiResultCode.ACCOUNT_NOT_ACTIVE);
        }
        if (!"ACTIVE".equals(lockedStatuses.get(targetUserId))) {
            throw new BusinessException(ApiResultCode.NOT_FOUND);
        }
        userRepository.findDirectoryById(targetUserId)
                .orElseThrow(() -> new BusinessException(ApiResultCode.NOT_FOUND));
        ContactType contactType = request.contactType();
        UserContactEntity contact = contactRepository.findVisibleActiveByUserIdAndType(targetUserId, contactType)
                .orElseThrow(() -> new BusinessException(ApiResultCode.NOT_FOUND));
        rateLimiter.checkAllowed(viewerId, targetUserId, contactType);

        String plaintext = encryptionService.decrypt(contact.getEncryptionKeyId(), contact.getEncryptedValue());
        ContactViewLogEntity log = new ContactViewLogEntity();
        log.setId(UUID.randomUUID());
        log.setViewerId(viewerId);
        log.setTargetUserId(targetUserId);
        log.setContactType(contactType);
        log.setViewerIp(originIpMasker.mask(remoteIp));
        log.setUserAgent(truncate(userAgent, MAX_USER_AGENT_LENGTH));
        log.setCreatedAt(OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC));
        viewLogRepository.insert(log);
        return new ContactRevealResponse(contactType, plaintext, DISPLAY_SECONDS);
    }

    private DirectoryUserResponse toResponse(
            DirectoryUserProjection user, List<UserContactResponse> contacts) {
        return new DirectoryUserResponse(
                user.userId(), user.nickname(), user.realName(), user.className(), user.major(),
                user.graduationYear(), user.currentCityCode(), user.currentStatus(), user.bio(),
                user.avatarAssetId(), contacts);
    }

    private static PublicUserProfileResponse toPublicResponse(
            DirectoryUserProjection user,
            List<UserContactResponse> contacts,
            CardStyleResponse style) {
        return new PublicUserProfileResponse(
                user.userId(),
                user.nickname(),
                style.showRealNameBadge() ? user.realName() : null,
                style.showClassName() ? user.className() : null,
                user.major(),
                style.showGraduationYear() ? user.graduationYear() : null,
                style.showCity() ? user.currentCityCode() : null,
                style.showCurrentStatus() ? user.currentStatus() : null,
                style.showBio() ? user.bio() : null,
                style.showAvatar() ? user.avatarAssetId() : null,
                contacts,
                style);
    }

    private Map<UUID, List<UserContactResponse>> loadVisibleContacts(List<DirectoryUserProjection> users) {
        List<UUID> userIds = users.stream().map(user -> user.userId()).toList();
        return contactRepository.findVisibleActiveByUserIds(userIds).stream()
                .collect(Collectors.groupingBy(
                        contact -> contact.getUserId(),
                        Collectors.mapping(this::toMaskedContact, Collectors.toUnmodifiableList())));
    }

    private UserContactResponse toMaskedContact(UserContactEntity contact) {
        String plaintext = encryptionService.decrypt(contact.getEncryptionKeyId(), contact.getEncryptedValue());
        return new UserContactResponse(
                contact.getContactType(), maskingService.mask(contact.getContactType(), plaintext), true);
    }

    private static String truncate(String value, int maximumLength) {
        return value == null || value.length() <= maximumLength ? value : value.substring(0, maximumLength);
    }
}
