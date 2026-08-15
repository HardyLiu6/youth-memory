package com.youthmemory.modules.user;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.youthmemory.common.api.ApiResultCode;
import com.youthmemory.common.exception.BusinessException;
import com.youthmemory.common.security.CurrentUserService;
import com.youthmemory.modules.user.dto.ContactRevealRequest;
import com.youthmemory.modules.user.card.UserCardStyleService;
import com.youthmemory.modules.user.card.CardAccent;
import com.youthmemory.modules.user.card.CardAvatarShape;
import com.youthmemory.modules.user.card.CardBackground;
import com.youthmemory.modules.user.card.CardStyleResponse;
import com.youthmemory.modules.user.entity.ContactViewLogEntity;
import com.youthmemory.modules.user.entity.UserContactEntity;
import com.youthmemory.modules.user.repository.ContactViewLogRepository;
import com.youthmemory.modules.user.repository.UserContactRepository;
import com.youthmemory.modules.user.repository.UserRepository;
import com.youthmemory.modules.user.service.ContactEncryptionService;
import com.youthmemory.modules.user.service.ContactMaskingService;
import com.youthmemory.modules.user.service.ContactRevealRateLimiter;
import com.youthmemory.modules.user.service.ContactType;
import com.youthmemory.modules.user.service.DirectoryService;
import com.youthmemory.modules.user.service.OriginIpMasker;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

@ExtendWith(MockitoExtension.class)
class DirectoryServiceTest {

    private static final UUID VIEWER_ID = UUID.fromString("10000000-0000-0000-0000-000000000011");
    private static final UUID TARGET_ID = UUID.fromString("10000000-0000-0000-0000-000000000012");

    @Mock private CurrentUserService currentUserService;
    @Mock private UserRepository userRepository;
    @Mock private UserContactRepository contactRepository;
    @Mock private ContactViewLogRepository viewLogRepository;
    @Mock private ContactRevealRateLimiter rateLimiter;
    @Mock private ContactEncryptionService encryptionService;
    @Mock private ContactMaskingService maskingService;
    @Mock private OriginIpMasker originIpMasker;
    @Mock private UserCardStyleService cardStyleService;
    private DirectoryService service;

    @BeforeEach
    void setUp() {
        service = new DirectoryService(currentUserService, userRepository, contactRepository,
                viewLogRepository, rateLimiter, encryptionService, maskingService, originIpMasker,
                Clock.fixed(Instant.parse("2026-07-13T01:00:00Z"), ZoneOffset.UTC), cardStyleService);
    }

    @Test
    void nullAndEmptyContactTargetsReturnEmptyWithoutRepositoryRead() {
        assertThat(service.listMaskedVisibleContacts(VIEWER_ID, null)).isEmpty();
        assertThat(service.listMaskedVisibleContacts(VIEWER_ID, List.of())).isEmpty();
        verifyNoInteractions(contactRepository, encryptionService, maskingService);
    }

    @Test
    void publicDetailStyleCanOnlyHideFieldsAlreadyAllowedByDirectoryProjection() {
        var projection = new com.youthmemory.modules.user.repository.DirectoryUserProjection(
                TARGET_ID, "昵称", null, "计科一班", "计算机", (short) 2024,
                "310100", "WORKING", "简介", null);
        CardStyleResponse style = new CardStyleResponse(
                CardBackground.FILMSTRIP, null, CardAccent.BLUE, CardAvatarShape.SQUIRCLE,
                true, true, false, false, false, false, false);
        when(userRepository.findDirectoryById(TARGET_ID)).thenReturn(Optional.of(projection));
        when(contactRepository.findVisibleActiveByUserIds(List.of(TARGET_ID))).thenReturn(List.of());
        when(cardStyleService.get(TARGET_ID)).thenReturn(style);

        var response = service.getDirectoryUser(VIEWER_ID, TARGET_ID);

        assertThat(response.nickname()).isEqualTo("昵称");
        assertThat(response.major()).isEqualTo("计算机");
        assertThat(response.realName()).isNull();
        assertThat(response.avatarAssetId()).isNull();
        assertThat(response.className()).isNull();
        assertThat(response.graduationYear()).isNull();
        assertThat(response.currentCityCode()).isNull();
        assertThat(response.currentStatus()).isNull();
        assertThat(response.bio()).isNull();
        assertThat(response.cardStyle()).isEqualTo(style);
    }

    @Test
    void publicDetailStyleHidesAllowedRealNameAndAvatarWhenCardSwitchesAreOff() {
        UUID avatarId = UUID.fromString("20000000-0000-0000-0000-000000000012");
        var projection = new com.youthmemory.modules.user.repository.DirectoryUserProjection(
                TARGET_ID, "昵称", "允许公开姓名", "计科一班", "计算机", (short) 2024,
                "310100", "WORKING", "简介", avatarId);
        CardStyleResponse style = new CardStyleResponse(
                CardBackground.GRAIN, null, CardAccent.DEFAULT, CardAvatarShape.CIRCLE,
                false, false, true, true, true, true, true);
        when(userRepository.findDirectoryById(TARGET_ID)).thenReturn(Optional.of(projection));
        when(contactRepository.findVisibleActiveByUserIds(List.of(TARGET_ID))).thenReturn(List.of());
        when(cardStyleService.get(TARGET_ID)).thenReturn(style);

        var response = service.getDirectoryUser(VIEWER_ID, TARGET_ID);

        assertThat(response.realName()).isNull();
        assertThat(response.avatarAssetId()).isNull();
        assertThat(response.className()).isEqualTo("计科一班");
        assertThat(response.bio()).isEqualTo("简介");
    }

    @Test
    void missingViewerLockIsForbiddenBeforeContactOrAuditAccess() {
        when(userRepository.lockAccountStatusesInStableOrder(VIEWER_ID, TARGET_ID))
                .thenReturn(Map.of(TARGET_ID, "ACTIVE"));

        assertThatThrownBy(() -> service.revealContact(VIEWER_ID, TARGET_ID,
                new ContactRevealRequest(ContactType.WECHAT), "192.168.1.2", null))
                .isInstanceOfSatisfying(BusinessException.class,
                        exception -> assertThat(exception.getResultCode()).isEqualTo(ApiResultCode.FORBIDDEN));

        verify(userRepository, never()).findDirectoryById(TARGET_ID);
        verifyNoInteractions(contactRepository, rateLimiter, encryptionService, viewLogRepository);
    }

    @Test
    void nullUserAgentIsStoredAsNullOnSuccessfulReveal() {
        when(userRepository.lockAccountStatusesInStableOrder(VIEWER_ID, TARGET_ID))
                .thenReturn(Map.of(VIEWER_ID, "ACTIVE", TARGET_ID, "ACTIVE"));
        when(userRepository.findDirectoryById(TARGET_ID)).thenReturn(Optional.of(
                new com.youthmemory.modules.user.repository.DirectoryUserProjection(
                        TARGET_ID, "昵称", null, null, null, null, null, null, null, null)));
        UserContactEntity contact = new UserContactEntity();
        contact.setUserId(TARGET_ID);
        contact.setContactType(ContactType.WECHAT);
        contact.setEncryptionKeyId("V1");
        contact.setEncryptedValue(new byte[] {1, 2, 3});
        when(contactRepository.findVisibleActiveByUserIdAndType(TARGET_ID, ContactType.WECHAT))
                .thenReturn(Optional.of(contact));
        when(encryptionService.decrypt("V1", contact.getEncryptedValue())).thenReturn("wechat-secret");
        when(originIpMasker.mask("192.168.1.2")).thenReturn("192.168.1.0/24");

        var response = service.revealContact(VIEWER_ID, TARGET_ID,
                new ContactRevealRequest(ContactType.WECHAT), "192.168.1.2", null);

        assertThat(response.value()).isEqualTo("wechat-secret");
        ArgumentCaptor<ContactViewLogEntity> captor = ArgumentCaptor.forClass(ContactViewLogEntity.class);
        verify(viewLogRepository).insert(captor.capture());
        assertThat(captor.getValue().getUserAgent()).isNull();
        assertThat(captor.getValue().getViewerIp()).isEqualTo("192.168.1.0/24");
    }
}
