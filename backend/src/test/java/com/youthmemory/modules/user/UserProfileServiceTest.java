package com.youthmemory.modules.user;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.doReturn;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.spy;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.youthmemory.common.api.ApiResultCode;
import com.youthmemory.common.exception.BusinessException;
import com.youthmemory.common.security.CurrentUser;
import com.youthmemory.common.security.CurrentUserService;
import com.youthmemory.modules.user.dto.MyProfileResponse;
import com.youthmemory.modules.user.dto.UpdateMyContactsRequest;
import com.youthmemory.modules.user.dto.UpdateMyProfileRequest;
import com.youthmemory.modules.user.dto.UserContactRequest;
import com.youthmemory.modules.user.config.ContactEncryptionProperties;
import com.youthmemory.modules.user.entity.UserContactEntity;
import com.youthmemory.modules.user.entity.UserEntity;
import com.youthmemory.modules.user.repository.UserContactRepository;
import com.youthmemory.modules.user.repository.UserRepository;
import com.youthmemory.modules.user.repository.UserProfileUpdateCommand;
import com.youthmemory.modules.user.service.ContactEncryptionService;
import com.youthmemory.modules.user.service.ContactMaskingService;
import com.youthmemory.modules.user.service.ContactType;
import com.youthmemory.modules.user.service.EncryptedContactValue;
import com.youthmemory.modules.user.service.UserProfileService;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Base64;
import java.util.Collections;
import java.util.HashMap;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InOrder;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

@ExtendWith(MockitoExtension.class)
class UserProfileServiceTest {

    private static final UUID USER_ID = UUID.fromString("10000000-0000-0000-0000-000000000001");
    private static final UUID AVATAR_ID = UUID.fromString("20000000-0000-0000-0000-000000000001");
    private static final Instant NOW = Instant.parse("2026-07-11T12:00:00Z");

    @Mock private CurrentUserService currentUserService;
    @Mock private UserRepository userRepository;
    @Mock private UserContactRepository contactRepository;
    private ContactEncryptionService encryptionService;
    @Mock private ContactMaskingService maskingService;

    private UserProfileService service;

    @BeforeEach
    void setUp() {
        ContactEncryptionProperties properties = new ContactEncryptionProperties();
        properties.setCurrentKeyId("TEST_V1");
        properties.setKeys(new HashMap<>(java.util.Map.of("TEST_V1", Base64.getEncoder().encodeToString(
                "0123456789abcdef0123456789abcdef".getBytes(StandardCharsets.UTF_8)))));
        encryptionService = spy(new ContactEncryptionService(properties));
        service = new UserProfileService(
                currentUserService,
                userRepository,
                contactRepository,
                encryptionService,
                maskingService,
                Clock.fixed(NOW, ZoneOffset.UTC));
    }

    @Test
    void activeOwnerCanReadProfileWithoutAccountSecrets() {
        allowActive();
        UserEntity user = activeUser(true);
        user.setEmailNormalized("login@example.com");
        user.setPasswordHash("password-hash");
        when(userRepository.findById(USER_ID)).thenReturn(Optional.of(user));
        when(contactRepository.findActiveByUserId(USER_ID)).thenReturn(List.of());

        MyProfileResponse response = service.getMyProfile(USER_ID);

        assertThat(response.nickname()).isEqualTo("昵称");
        assertThat(response.avatarAssetId()).isEqualTo(AVATAR_ID);
        assertThat(response.toString()).doesNotContain("login@example.com", "password-hash");
        verify(currentUserService).requireActive(USER_ID);
    }

    @Test
    void nonActiveOwnerIsRejectedBeforeAnyProfileAccess() {
        when(currentUserService.requireActive(USER_ID))
                .thenThrow(new BusinessException(ApiResultCode.ACCOUNT_NOT_ACTIVE));

        assertThatThrownBy(() -> service.getMyProfile(USER_ID))
                .isInstanceOfSatisfying(BusinessException.class,
                        exception -> assertThat(exception.getResultCode())
                                .isEqualTo(ApiResultCode.ACCOUNT_NOT_ACTIVE));

        verifyNoInteractions(userRepository, contactRepository, encryptionService, maskingService);
    }

    @Test
    void activeOwnerCanUpdateOnlyWhitelistedProfileAndPrivacyFields() {
        allowActive();
        UpdateMyProfileRequest request = profileRequest("WORKING");
        when(userRepository.lockAccountStatusById(USER_ID)).thenReturn(Optional.of("ACTIVE"));
        when(userRepository.updateProfile(eq(USER_ID), any(UserProfileUpdateCommand.class),
                eq(USER_ID), any(OffsetDateTime.class)))
                .thenReturn(true);
        when(userRepository.findById(USER_ID)).thenReturn(Optional.of(updatedUser()));
        when(contactRepository.findActiveByUserId(USER_ID)).thenReturn(List.of());

        MyProfileResponse response = service.updateProfile(USER_ID, request);

        assertThat(response.nickname()).isEqualTo("新昵称");
        assertThat(response.directoryVisible()).isTrue();
        ArgumentCaptor<UserProfileUpdateCommand> captor = ArgumentCaptor.forClass(UserProfileUpdateCommand.class);
        verify(userRepository).updateProfile(eq(USER_ID), captor.capture(), eq(USER_ID),
                eq(OffsetDateTime.ofInstant(NOW, ZoneOffset.UTC)));
        verify(userRepository).lockAccountStatusById(USER_ID);
        assertThat(captor.getValue().nickname()).isEqualTo(request.nickname());
        assertThat(captor.getValue().realName()).isEqualTo(request.realName());
        assertThat(captor.getValue().currentStatus()).isEqualTo(request.currentStatus());
        assertThat(UpdateMyProfileRequest.class.getRecordComponents())
                .extracting(component -> component.getName())
                .containsExactly("nickname", "realName", "className", "major", "graduationYear",
                        "currentCityCode", "currentStatus", "bio", "directoryVisible", "showRealName",
                        "showAvatar");
    }

    @Test
    void hiddenAvatarIsOmittedFromProfileResponse() {
        allowActive();
        when(userRepository.findById(USER_ID)).thenReturn(Optional.of(activeUser(false)));
        when(contactRepository.findActiveByUserId(USER_ID)).thenReturn(List.of());

        assertThat(service.getMyProfile(USER_ID).avatarAssetId()).isNull();
    }

    @Test
    void invalidCurrentStatusIsRejectedWithoutEchoingInputOrWriting() {
        allowActive();
        String sensitiveInvalidValue = "PRIVATE_STATUS_VALUE";

        assertThatThrownBy(() -> service.updateProfile(USER_ID, profileRequest(sensitiveInvalidValue)))
                .isInstanceOfSatisfying(BusinessException.class, exception -> {
                    assertThat(exception.getResultCode()).isEqualTo(ApiResultCode.BAD_REQUEST);
                    assertThat(exception.getMessage()).doesNotContain(sensitiveInvalidValue);
                });
        verify(userRepository, never()).updateProfile(any(), any(), any(), any());
    }

    @Test
    void writingContactsEncryptsValuesAndNeverUsesLoginEmailAsAContact() {
        allowActive();
        when(userRepository.lockAccountStatusById(USER_ID)).thenReturn(Optional.of("ACTIVE"));
        String plaintext = "public@example.net";
        when(maskingService.mask(ContactType.EMAIL, plaintext)).thenReturn("pu****@example.net");

        var response = service.replaceContacts(USER_ID, new UpdateMyContactsRequest(List.of(
                new UserContactRequest(ContactType.EMAIL, plaintext, true))));

        ArgumentCaptor<UserContactEntity> captor = ArgumentCaptor.forClass(UserContactEntity.class);
        verify(contactRepository).upsert(captor.capture());
        UserContactEntity stored = captor.getValue();
        assertThat(new String(stored.getEncryptedValue(), StandardCharsets.UTF_8)).doesNotContain(plaintext);
        assertThat(encryptionService.decrypt(stored.getEncryptionKeyId(), stored.getEncryptedValue()))
                .isEqualTo(plaintext);
        assertThat(stored.getContactType()).isEqualTo(ContactType.EMAIL);
        assertThat(stored.getUserId()).isEqualTo(USER_ID);
        assertThat(response).singleElement().satisfies(contact -> {
            assertThat(contact.maskedValue()).isEqualTo("pu****@example.net");
            assertThat(contact.toString()).doesNotContain(plaintext, "TEST_V1");
        });
        verify(userRepository, never()).findById(any());
        verify(contactRepository).softDeleteTypesExcept(
                USER_ID, Set.of(ContactType.EMAIL), USER_ID, OffsetDateTime.ofInstant(NOW, ZoneOffset.UTC));
    }

    @Test
    void replaceContactsLocksAndConfirmsActiveBeforeAnyContactWrite() {
        allowActive();
        when(userRepository.lockAccountStatusById(USER_ID)).thenReturn(Optional.of("ACTIVE"));
        when(maskingService.mask(any(), any())).thenReturn("****");

        service.replaceContacts(USER_ID, new UpdateMyContactsRequest(List.of(contact(ContactType.QQ, "12345"))));

        InOrder order = inOrder(userRepository, contactRepository);
        order.verify(userRepository).lockAccountStatusById(USER_ID);
        order.verify(contactRepository).upsert(any());
    }

    @Test
    void lockedNonActiveAccountRejectsReplacementWithoutSensitiveOperations() {
        allowActive();
        when(userRepository.lockAccountStatusById(USER_ID)).thenReturn(Optional.of("DISABLED"));

        assertThatThrownBy(() -> service.replaceContacts(
                USER_ID, new UpdateMyContactsRequest(List.of(contact(ContactType.QQ, "12345")))))
                .isInstanceOfSatisfying(BusinessException.class,
                        exception -> assertThat(exception.getResultCode()).isEqualTo(ApiResultCode.ACCOUNT_NOT_ACTIVE));

        verifyNoInteractions(encryptionService, maskingService, contactRepository);
    }

    @Test
    void invalidContactBatchesFailBeforeEncryptionOrAnyRepositoryWrite() {
        allowActive();
        when(userRepository.lockAccountStatusById(USER_ID)).thenReturn(Optional.of("ACTIVE"));
        List<UpdateMyContactsRequest> invalidRequests = List.of(
                new UpdateMyContactsRequest(List.of(
                        new UserContactRequest(ContactType.QQ, "one", true),
                        new UserContactRequest(ContactType.QQ, "two", false))),
                new UpdateMyContactsRequest(List.of(
                        contact(ContactType.WECHAT, "1"), contact(ContactType.QQ, "2"),
                        contact(ContactType.PHONE, "3"), contact(ContactType.EMAIL, "4"),
                        contact(ContactType.WEIBO, "5"), contact(ContactType.XIAOHONGSHU, "6"),
                        contact(ContactType.DOUYIN, "7"), contact(ContactType.OTHER, "8"),
                        contact(ContactType.WECHAT, "9"))),
                new UpdateMyContactsRequest(List.of(contact(ContactType.WECHAT, "   "))),
                new UpdateMyContactsRequest(List.of(contact(ContactType.WECHAT, "x".repeat(201)))));

        for (UpdateMyContactsRequest request : invalidRequests) {
            assertThatThrownBy(() -> service.replaceContacts(USER_ID, request))
                    .isInstanceOf(BusinessException.class);
        }

        verifyNoInteractions(encryptionService, maskingService, contactRepository);
    }

    @Test
    void nullContactShapesFailBeforeEncryptionMaskingOrRepositoryAccess() {
        allowActive();
        when(userRepository.lockAccountStatusById(USER_ID)).thenReturn(Optional.of("ACTIVE"));
        List<UpdateMyContactsRequest> invalidRequests = new java.util.ArrayList<>();
        invalidRequests.add(null);
        invalidRequests.add(new UpdateMyContactsRequest(null));
        invalidRequests.add(new UpdateMyContactsRequest(Collections.singletonList(null)));
        invalidRequests.add(new UpdateMyContactsRequest(List.of(new UserContactRequest(null, "value", true))));
        invalidRequests.add(new UpdateMyContactsRequest(List.of(new UserContactRequest(ContactType.QQ, null, true))));
        invalidRequests.add(new UpdateMyContactsRequest(List.of(new UserContactRequest(ContactType.QQ, "value", null))));

        for (UpdateMyContactsRequest request : invalidRequests) {
            assertThatThrownBy(() -> service.replaceContacts(USER_ID, request))
                    .isInstanceOfSatisfying(BusinessException.class,
                            exception -> assertThat(exception.getResultCode()).isEqualTo(ApiResultCode.BAD_REQUEST));
        }

        verifyNoInteractions(encryptionService, maskingService, contactRepository);
    }

    @Test
    void replaceContactsSoftDeletesExactlyTheOmittedTypesAfterAllUpserts() {
        allowActive();
        when(userRepository.lockAccountStatusById(USER_ID)).thenReturn(Optional.of("ACTIVE"));
        when(maskingService.mask(any(), any())).thenReturn("****");

        service.replaceContacts(USER_ID, new UpdateMyContactsRequest(List.of(
                contact(ContactType.PHONE, "13800138000"), contact(ContactType.WECHAT, "wechat-id"))));

        InOrder order = inOrder(contactRepository);
        order.verify(contactRepository, times(2)).upsert(any(UserContactEntity.class));
        order.verify(contactRepository).softDeleteTypesExcept(
                USER_ID, Set.of(ContactType.PHONE, ContactType.WECHAT), USER_ID,
                OffsetDateTime.ofInstant(NOW, ZoneOffset.UTC));
    }

    @Test
    void emptyContactListClearsAllActiveContacts() {
        allowActive();
        when(userRepository.lockAccountStatusById(USER_ID)).thenReturn(Optional.of("ACTIVE"));

        assertThat(service.replaceContacts(USER_ID, new UpdateMyContactsRequest(List.of()))).isEmpty();

        verify(contactRepository).softDeleteTypesExcept(
                USER_ID, Set.of(), USER_ID, OffsetDateTime.ofInstant(NOW, ZoneOffset.UTC));
        verify(contactRepository, never()).upsert(any());
    }

    @Test
    void contactResponsesAreMaskedAndSortedByEnumOrder() {
        allowActive();
        UserContactEntity email = storedContact(ContactType.EMAIL, "email-cipher", true);
        UserContactEntity wechat = storedContact(ContactType.WECHAT, "wechat-cipher", false);
        when(userRepository.findById(USER_ID)).thenReturn(Optional.of(activeUser(true)));
        when(contactRepository.findActiveByUserId(USER_ID)).thenReturn(List.of(email, wechat));
        doReturn("public@example.net").when(encryptionService).decrypt("V1", email.getEncryptedValue());
        doReturn("wechat-secret").when(encryptionService).decrypt("V1", wechat.getEncryptedValue());
        when(maskingService.mask(ContactType.EMAIL, "public@example.net")).thenReturn("pu****@example.net");
        when(maskingService.mask(ContactType.WECHAT, "wechat-secret")).thenReturn("wec****cret");

        var contacts = service.getMyProfile(USER_ID).contacts();

        assertThat(contacts).extracting(contact -> contact.type())
                .containsExactly(ContactType.WECHAT, ContactType.EMAIL);
        assertThat(contacts).extracting(contact -> contact.maskedValue())
                .containsExactly("wec****cret", "pu****@example.net");
        assertThat(contacts).extracting(contact -> contact.visibleToActiveUsers())
                .containsExactly(false, true);
        assertThat(contacts.toString()).doesNotContain("wechat-secret", "public@example.net", "cipher");
    }

    @Test
    void contactRequestsHaveSafeStringRepresentations() {
        String secret = "private-contact-value";
        UserContactRequest contact = new UserContactRequest(ContactType.WECHAT, secret, true);
        UpdateMyContactsRequest batch = new UpdateMyContactsRequest(List.of(contact));

        assertThat(contact.toString()).doesNotContain(secret);
        assertThat(batch.toString()).doesNotContain(secret);
    }

    @Test
    void profileRequestStringRepresentationRedactsPersonalValues() {
        UpdateMyProfileRequest request = profileRequest("WORKING");

        assertThat(request.toString()).doesNotContain(
                request.nickname(), request.realName(), request.className(), request.major(),
                request.currentCityCode(), request.bio());
    }

    @Test
    void unicodeWhitespaceContactsAreRejectedAndEmojiLengthUsesCodePoints() {
        allowActive();
        when(userRepository.lockAccountStatusById(USER_ID)).thenReturn(Optional.of("ACTIVE"));

        assertThatThrownBy(() -> service.replaceContacts(USER_ID, new UpdateMyContactsRequest(List.of(
                contact(ContactType.QQ, "\u3000\u00a0"))))).isInstanceOf(BusinessException.class);

        String twoHundredEmoji = "😀".repeat(200);
        when(maskingService.mask(ContactType.OTHER, twoHundredEmoji)).thenReturn("****");
        assertThat(service.replaceContacts(USER_ID, new UpdateMyContactsRequest(List.of(
                contact(ContactType.OTHER, twoHundredEmoji))))).hasSize(1);
    }

    private void allowActive() {
        when(currentUserService.requireActive(USER_ID)).thenReturn(new CurrentUser(USER_ID, "USER", "ACTIVE"));
    }

    private static UpdateMyProfileRequest profileRequest(String currentStatus) {
        return new UpdateMyProfileRequest("新昵称", "新姓名", "软件一班", "软件工程", (short) 2026,
                "310100", currentStatus, "专注后端", true, false, true);
    }

    private static UserContactRequest contact(ContactType type, String value) {
        return new UserContactRequest(type, value, true);
    }

    private static UserEntity activeUser(boolean showAvatar) {
        UserEntity user = new UserEntity();
        user.setId(USER_ID);
        user.setNickname("昵称");
        user.setRealName("真实姓名");
        user.setClassName("软件一班");
        user.setMajor("软件工程");
        user.setGraduationYear((short) 2026);
        user.setCurrentCityCode("310100");
        user.setCurrentStatus("WORKING");
        user.setBio("简介");
        user.setAvatarAssetId(AVATAR_ID);
        user.setDirectoryVisible(true);
        user.setShowRealName(false);
        user.setShowAvatar(showAvatar);
        user.setAccountStatus("ACTIVE");
        return user;
    }

    private static UserEntity updatedUser() {
        UserEntity user = activeUser(true);
        user.setNickname("新昵称");
        user.setRealName("新姓名");
        user.setBio("专注后端");
        return user;
    }

    private static UserContactEntity storedContact(ContactType type, String ciphertext, boolean visible) {
        UserContactEntity contact = new UserContactEntity();
        contact.setId(UUID.randomUUID());
        contact.setUserId(USER_ID);
        contact.setContactType(type);
        contact.setEncryptedValue(ciphertext.getBytes(StandardCharsets.UTF_8));
        contact.setEncryptionKeyId("V1");
        contact.setVisibleToActiveUsers(visible);
        return contact;
    }
}
