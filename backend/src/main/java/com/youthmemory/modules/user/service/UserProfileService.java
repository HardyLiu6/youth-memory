package com.youthmemory.modules.user.service;

import com.youthmemory.common.api.ApiResultCode;
import com.youthmemory.common.exception.BusinessException;
import com.youthmemory.common.security.CurrentUserService;
import com.youthmemory.modules.user.dto.MyProfileResponse;
import com.youthmemory.modules.user.dto.UpdateMyContactsRequest;
import com.youthmemory.modules.user.dto.UpdateMyProfileRequest;
import com.youthmemory.modules.user.dto.UserContactRequest;
import com.youthmemory.modules.user.dto.UserContactResponse;
import com.youthmemory.modules.user.entity.UserContactEntity;
import com.youthmemory.modules.user.entity.UserEntity;
import com.youthmemory.modules.user.repository.UserContactRepository;
import com.youthmemory.modules.user.repository.UserRepository;
import com.youthmemory.modules.user.repository.UserProfileUpdateCommand;
import java.time.Clock;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.EnumSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 用户本人资料与联系方式服务，集中执行账号状态、字段白名单和隐私防护。
 *
 * @author LJD
 */
@Service
public class UserProfileService {

    private static final int MAX_CONTACTS = ContactType.values().length;
    private static final int MAX_CONTACT_LENGTH = 200;
    private static final Set<String> SELF_PROFILE_STATUSES = Set.of("ACTIVE", "PENDING", "REJECTED");
    private static final Set<String> CURRENT_STATUSES = Set.of(
            "WORKING", "POSTGRADUATE", "POSTGRADUATE_PREP", "OVERSEAS",
            "FREELANCE", "JOB_SEEKING", "OTHER");

    private final CurrentUserService currentUserService;
    private final UserRepository userRepository;
    private final UserContactRepository contactRepository;
    private final ContactEncryptionService encryptionService;
    private final ContactMaskingService maskingService;
    private final Clock clock;

    /**
     * 创建用户本人资料服务。
     *
     * @param currentUserService 当前用户状态校验服务
     * @param userRepository 用户仓储
     * @param contactRepository 联系方式仓储
     * @param encryptionService 联系方式加密服务
     * @param maskingService 联系方式脱敏服务
     * @param clock 应用时钟
     * @author LJD
     */
    public UserProfileService(
            CurrentUserService currentUserService,
            UserRepository userRepository,
            UserContactRepository contactRepository,
            ContactEncryptionService encryptionService,
            ContactMaskingService maskingService,
            Clock clock) {
        this.currentUserService = currentUserService;
        this.userRepository = userRepository;
        this.contactRepository = contactRepository;
        this.encryptionService = encryptionService;
        this.maskingService = maskingService;
        this.clock = clock;
    }

    /**
     * 读取当前已认证且未失效用户的本人资料及脱敏联系方式。
     *
     * @param userId 当前用户主键
     * @return 本人资料响应
     * @author LJD
     */
    @Transactional
    public MyProfileResponse getMyProfile(UUID userId) {
        currentUserService.requireSelfProfileAccess(userId);
        String lockedStatus = userRepository.lockAccountStatusForProfileRead(userId)
                .orElseThrow(() -> new BusinessException(ApiResultCode.NOT_FOUND));
        if (!SELF_PROFILE_STATUSES.contains(lockedStatus)) {
            throw new BusinessException(ApiResultCode.ACCOUNT_NOT_ACTIVE);
        }
        return loadProfile(userId);
    }

    /**
     * 更新当前已认证且未失效用户可自助维护的资料白名单字段。
     *
     * @param userId 当前用户主键
     * @param request 资料更新请求
     * @return 更新后的本人资料
     * @author LJD
     */
    @Transactional
    public MyProfileResponse updateProfile(UUID userId, UpdateMyProfileRequest request) {
        currentUserService.requireSelfProfileAccess(userId);
        validateProfile(request);
        String lockedStatus = userRepository.lockAccountStatusById(userId)
                .orElseThrow(() -> new BusinessException(ApiResultCode.NOT_FOUND));
        if (!SELF_PROFILE_STATUSES.contains(lockedStatus)) {
            throw new BusinessException(ApiResultCode.ACCOUNT_NOT_ACTIVE);
        }
        UserProfileUpdateCommand command = new UserProfileUpdateCommand(
                request.nickname(), request.realName(), request.className(), request.major(),
                request.graduationYear(), request.currentCityCode(), request.currentStatus(), request.bio(),
                request.directoryVisible(), request.showRealName(), request.showAvatar());
        boolean updated = userRepository.updateProfile(
                userId, command, userId, OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC));
        if (!updated) {
            throw new BusinessException(ApiResultCode.NOT_FOUND);
        }
        return loadProfile(userId);
    }

    /**
     * 事务性替换当前活跃用户的全部联系方式。
     *
     * @param userId 当前用户主键
     * @param request 完整联系方式列表
     * @return 按类型稳定排序的脱敏联系方式
     * @author LJD
     */
    @Transactional
    public List<UserContactResponse> replaceContacts(UUID userId, UpdateMyContactsRequest request) {
        currentUserService.requireActive(userId);
        String lockedStatus = userRepository.lockAccountStatusById(userId)
                .orElseThrow(() -> new BusinessException(ApiResultCode.NOT_FOUND));
        if (!"ACTIVE".equals(lockedStatus)) {
            throw new BusinessException(ApiResultCode.ACCOUNT_NOT_ACTIVE);
        }
        List<UserContactRequest> contacts = validateContacts(request);
        List<UserContactResponse> responses = new ArrayList<>(contacts.size());
        EnumSet<ContactType> retainedTypes = EnumSet.noneOf(ContactType.class);
        OffsetDateTime now = OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC);

        contacts.stream().sorted(Comparator.comparing(contact -> contact.type())).forEach(contact -> {
            EncryptedContactValue encrypted = encryptionService.encrypt(contact.value());
            UserContactEntity entity = new UserContactEntity();
            entity.setId(UUID.randomUUID());
            entity.setUserId(userId);
            entity.setContactType(contact.type());
            entity.setEncryptedValue(encrypted.ciphertext());
            entity.setEncryptionKeyId(encrypted.keyId());
            entity.setVisibleToActiveUsers(contact.visibleToActiveUsers());
            entity.setCreatedBy(userId);
            entity.setUpdatedBy(userId);
            entity.setCreatedAt(now);
            entity.setUpdatedAt(now);
            contactRepository.upsert(entity);
            retainedTypes.add(contact.type());
            responses.add(new UserContactResponse(
                    contact.type(), maskingService.mask(contact.type(), contact.value()), contact.visibleToActiveUsers()));
        });
        contactRepository.softDeleteTypesExcept(userId, retainedTypes, userId, now);
        return List.copyOf(responses);
    }

    private MyProfileResponse loadProfile(UUID userId) {
        UserEntity user = userRepository.findById(userId)
                .orElseThrow(() -> new BusinessException(ApiResultCode.NOT_FOUND));
        List<UserContactResponse> contacts = contactRepository.findActiveByUserId(userId).stream()
                .map(this::toContactResponse)
                .sorted(Comparator.comparing(contact -> contact.type()))
                .toList();
        boolean showAvatar = Boolean.TRUE.equals(user.getShowAvatar());
        return new MyProfileResponse(
                user.getNickname(), user.getRealName(), user.getClassName(), user.getMajor(),
                user.getGraduationYear(), user.getCurrentCityCode(), user.getCurrentStatus(), user.getBio(),
                Boolean.TRUE.equals(user.getDirectoryVisible()), Boolean.TRUE.equals(user.getShowRealName()),
                showAvatar, showAvatar ? user.getAvatarAssetId() : null, contacts);
    }

    private UserContactResponse toContactResponse(UserContactEntity contact) {
        String plaintext = encryptionService.decrypt(contact.getEncryptionKeyId(), contact.getEncryptedValue());
        return new UserContactResponse(
                contact.getContactType(),
                maskingService.mask(contact.getContactType(), plaintext),
                Boolean.TRUE.equals(contact.getVisibleToActiveUsers()));
    }

    private static void validateProfile(UpdateMyProfileRequest request) {
        if (request == null
                || !hasText(request.realName())
                || tooLong(request.realName(), 64)
                || tooLong(request.nickname(), 64)
                || tooLong(request.className(), 64)
                || tooLong(request.major(), 64)
                || tooLong(request.currentCityCode(), 12)
                || tooLong(request.bio(), 200)
                || request.directoryVisible() == null
                || request.showRealName() == null
                || request.showAvatar() == null
                || request.graduationYear() != null
                        && (request.graduationYear() < 1990 || request.graduationYear() > 2100)
                || request.currentStatus() != null && !CURRENT_STATUSES.contains(request.currentStatus())) {
            throw invalidRequest();
        }
    }

    private static List<UserContactRequest> validateContacts(UpdateMyContactsRequest request) {
        if (request == null || request.contacts() == null || request.contacts().size() > MAX_CONTACTS) {
            throw invalidRequest();
        }
        EnumSet<ContactType> types = EnumSet.noneOf(ContactType.class);
        for (UserContactRequest contact : request.contacts()) {
            if (contact == null
                    || contact.type() == null
                    || !hasText(contact.value())
                    || codePointLength(contact.value()) > MAX_CONTACT_LENGTH
                    || contact.visibleToActiveUsers() == null
                    || !types.add(contact.type())) {
                throw invalidRequest();
            }
        }
        return request.contacts();
    }

    private static boolean hasText(String value) {
        return value != null && !stripUnicodeWhitespace(value).isEmpty();
    }

    private static boolean tooLong(String value, int maxLength) {
        return value != null && codePointLength(value) > maxLength;
    }

    private static int codePointLength(String value) {
        return value.codePointCount(0, value.length());
    }

    private static String stripUnicodeWhitespace(String value) {
        int start = 0;
        int end = value.length();
        while (start < end) {
            int codePoint = value.codePointAt(start);
            if (!Character.isWhitespace(codePoint) && !Character.isSpaceChar(codePoint)) {
                break;
            }
            start += Character.charCount(codePoint);
        }
        while (start < end) {
            int codePoint = value.codePointBefore(end);
            if (!Character.isWhitespace(codePoint) && !Character.isSpaceChar(codePoint)) {
                break;
            }
            end -= Character.charCount(codePoint);
        }
        return value.substring(start, end);
    }

    private static BusinessException invalidRequest() {
        return new BusinessException(ApiResultCode.BAD_REQUEST);
    }
}
