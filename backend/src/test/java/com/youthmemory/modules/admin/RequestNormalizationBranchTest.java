package com.youthmemory.modules.admin;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.exc.InvalidFormatException;
import com.fasterxml.jackson.databind.exc.UnrecognizedPropertyException;
import com.youthmemory.modules.admin.dto.AdminFoodMapActionRequest;
import com.youthmemory.modules.admin.dto.AdminInviteCodeCreateRequest;
import com.youthmemory.modules.admin.dto.AdminInviteCodeDisableRequest;
import com.youthmemory.modules.auth.dto.ReapplyRequest;
import com.youthmemory.modules.auth.dto.SendVerifyCodeRequest;
import com.youthmemory.modules.foodmap.dto.UpdateFoodMapProfileRequest;
import com.youthmemory.modules.foodmap.service.AvailabilityStatus;
import com.youthmemory.modules.foodmap.service.FoodTag;
import com.youthmemory.modules.foodmap.service.LocationPrecision;
import com.youthmemory.modules.user.card.CardAccent;
import com.youthmemory.modules.user.card.CardAvatarShape;
import com.youthmemory.modules.user.card.CardBackground;
import com.youthmemory.modules.user.card.CardStyleResponse;
import com.youthmemory.modules.user.card.UpdateCardStyleRequest;
import com.youthmemory.modules.user.dto.UpdateMyContactsRequest;
import jakarta.validation.Validation;
import jakarta.validation.Validator;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class RequestNormalizationBranchTest {

    private static final ObjectMapper JSON = new ObjectMapper();
    private static final Validator VALIDATOR = Validation.buildDefaultValidatorFactory().getValidator();

    @Test
    void foodMapGovernanceRequestPreservesNullsAndReportsMissingReasonSafely() {
        AdminFoodMapActionRequest request = new AdminFoodMapActionRequest(null, null, null);

        assertThat(request.profileId()).isNull();
        assertThat(request.action()).isNull();
        assertThat(request.reason()).isNull();
        assertThat(request.toString()).contains("reason=[none]");
    }

    @Test
    void foodMapGovernanceRequestTrimsFieldsAndRedactsNonBlankReason() {
        AdminFoodMapActionRequest request = new AdminFoodMapActionRequest(" profile ", " HIDE ", " private ");

        assertThat(request.profileId()).isEqualTo("profile");
        assertThat(request.action()).isEqualTo("HIDE");
        assertThat(request.reason()).isEqualTo("private");
        assertThat(request.toString()).contains("reason=[redacted]").doesNotContain("private");
    }

    @Test
    void foodMapGovernanceRequestTreatsBlankReasonAsAbsentInSafeSummary() {
        AdminFoodMapActionRequest request = new AdminFoodMapActionRequest("", "RESTORE", "   ");

        assertThat(request.reason()).isEmpty();
        assertThat(request.toString()).contains("reason=[none]");
    }

    @Test
    void inviteCreationDefaultsNullInputsAndOmitsNoteFromSummary() {
        AdminInviteCodeCreateRequest request = new AdminInviteCodeCreateRequest(null, null, null);

        assertThat(request.maxUses()).isOne();
        assertThat(request.note()).isNull();
        assertThat(request.toString()).contains("note=[none]");
    }

    @Test
    void inviteCreationNormalizesBlankAndRedactsTrimmedNotes() {
        assertThat(new AdminInviteCodeCreateRequest(2, null, "  ").note()).isNull();

        AdminInviteCodeCreateRequest request = new AdminInviteCodeCreateRequest(3, null, " alumni batch ");
        assertThat(request.note()).isEqualTo("alumni batch");
        assertThat(request.toString()).contains("note=[redacted]").doesNotContain("alumni batch");
    }

    @Test
    void inviteDisableRequestNormalizesNullableFieldsAndConvenienceAction() {
        AdminInviteCodeDisableRequest nullable = new AdminInviteCodeDisableRequest(null, null, "  ");
        AdminInviteCodeDisableRequest convenience = new AdminInviteCodeDisableRequest(" id ", " reason ");

        assertThat(nullable.id()).isNull();
        assertThat(nullable.action()).isNull();
        assertThat(nullable.reason()).isNull();
        assertThat(nullable.toString()).contains("reason=[none]");
        assertThat(convenience.id()).isEqualTo("id");
        assertThat(convenience.action()).isEqualTo("DISABLE");
        assertThat(convenience.toString()).contains("reason=[redacted]").doesNotContain("reason ");
    }

    @Test
    void verificationRequestTrimsPresentValuesAndPreservesNulls() {
        SendVerifyCodeRequest normalized = new SendVerifyCodeRequest(" user@example.com ", " REGISTER ");
        SendVerifyCodeRequest nullable = new SendVerifyCodeRequest(null, null);

        assertThat(normalized.email()).isEqualTo("user@example.com");
        assertThat(normalized.purpose()).isEqualTo("REGISTER");
        assertThat(nullable.email()).isNull();
        assertThat(nullable.purpose()).isNull();
    }

    @Test
    void reapplyRequestDistinguishesNullBlankAndTrimmedOptionalFields() {
        ReapplyRequest request = new ReapplyRequest(" name ", null, 2026, "  ", " software ");

        assertThat(request.realName()).isEqualTo("name");
        assertThat(request.nickname()).isNull();
        assertThat(request.className()).isNull();
        assertThat(request.major()).isEqualTo("software");
    }

    @Test
    void foodMapUpdateDefaultsNullableCollectionAndPrecision() {
        UpdateFoodMapProfileRequest request = new UpdateFoodMapProfileRequest(
                "310100", null, null, null, null, null, AvailabilityStatus.OPEN_TO_MEET,
                null, null, true, "v1");

        assertThat(request.locationPrecision()).isEqualTo(LocationPrecision.CITY);
        assertThat(request.foodTags()).isEmpty();
    }

    @Test
    void foodMapUpdateCopiesProvidedTagsToAnImmutableList() {
        List<FoodTag> source = new ArrayList<>(List.of(FoodTag.HOT_POT));
        UpdateFoodMapProfileRequest request = new UpdateFoodMapProfileRequest(
                "310100", "310115", null, null, "  公司  ", LocationPrecision.DISTRICT,
                AvailabilityStatus.OPEN_TO_MEET,
                source, null, true, "v1");
        source.clear();

        assertThat(request.foodTags()).containsExactly(FoodTag.HOT_POT);
        assertThat(request.markerLabel()).isEqualTo("公司");
        assertThatThrownBy(() -> request.foodTags().clear()).isInstanceOf(UnsupportedOperationException.class);
    }

    @Test
    void contactsReplacementHandlesNullAndDefensivelyCopiesProvidedList() {
        UpdateMyContactsRequest nullable = new UpdateMyContactsRequest(null);
        List<com.youthmemory.modules.user.dto.UserContactRequest> source = new ArrayList<>();
        UpdateMyContactsRequest copied = new UpdateMyContactsRequest(source);
        source.add(null);

        assertThat(nullable.contacts()).isNull();
        assertThat(nullable.toString()).contains("count=0");
        assertThat(copied.contacts()).isEmpty();
        assertThat(copied.toString()).contains("count=0");
    }

    @Test
    void cardStyleDefaultsUseTheDocumentedImmutableValues() {
        CardStyleResponse defaults = CardStyleResponse.defaults();

        assertThat(defaults.background()).isEqualTo(CardBackground.GRAIN);
        assertThat(defaults.backgroundAssetId()).isNull();
        assertThat(defaults.accent()).isEqualTo(CardAccent.DEFAULT);
        assertThat(defaults.avatarShape()).isEqualTo(CardAvatarShape.CIRCLE);
        assertThat(defaults.showAvatar()).isTrue();
        assertThat(defaults.showRealNameBadge()).isTrue();
        assertThat(defaults.showBio()).isTrue();
        assertThat(defaults.showCity()).isTrue();
        assertThat(defaults.showGraduationYear()).isTrue();
        assertThat(defaults.showClassName()).isTrue();
        assertThat(defaults.showCurrentStatus()).isTrue();
    }

    @Test
    void cardStyleUpdateRequiresAllEnumeratedStyleChoices() {
        UpdateCardStyleRequest request = new UpdateCardStyleRequest(
                null, null, null, true, true, true, true, true, true, true);

        assertThat(VALIDATOR.validate(request))
                .extracting(violation -> violation.getPropertyPath().toString())
                .containsExactlyInAnyOrder("background", "accent", "avatarShape");
    }

    @Test
    void cardStyleUpdateRejectsClientProvidedAssetIdAndUnknownEnumAtJsonBinding() {
        String withAssetId = """
                {"background":"CUSTOM","backgroundAssetId":"%s","accent":"DEFAULT","avatarShape":"CIRCLE",
                "showAvatar":true,"showRealNameBadge":true,"showBio":true,"showCity":true,
                "showGraduationYear":true,"showClassName":true,"showCurrentStatus":true}
                """.formatted(UUID.randomUUID());
        String withUnknownBackground = """
                {"background":"UNKNOWN","accent":"DEFAULT","avatarShape":"CIRCLE",
                "showAvatar":true,"showRealNameBadge":true,"showBio":true,"showCity":true,
                "showGraduationYear":true,"showClassName":true,"showCurrentStatus":true}
                """;

        assertThatThrownBy(() -> JSON.readValue(withAssetId, UpdateCardStyleRequest.class))
                .isInstanceOf(UnrecognizedPropertyException.class);
        assertThatThrownBy(() -> JSON.readValue(withUnknownBackground, UpdateCardStyleRequest.class))
                .isInstanceOf(InvalidFormatException.class);
    }
}
