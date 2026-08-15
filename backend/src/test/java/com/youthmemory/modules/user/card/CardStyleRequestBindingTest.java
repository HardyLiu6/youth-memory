package com.youthmemory.modules.user.card;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import jakarta.validation.Valid;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

/** 使用 Spring Boot 实际请求绑定器锁定名片更新请求的 fail-closed 边界。 */
@WebMvcTest(controllers = CardStyleRequestBindingTest.CardStyleTestController.class)
@Import(CardStyleRequestBindingTest.CardStyleTestController.class)
@SuppressWarnings("null") // JDT cannot infer non-null Spring Security test post-processors.
class CardStyleRequestBindingTest {

    private static final List<String> DISPLAY_SWITCHES = List.of(
            "showAvatar",
            "showRealNameBadge",
            "showBio",
            "showCity",
            "showGraduationYear",
            "showClassName",
            "showCurrentStatus");

    private static final String VALID_REQUEST = """
            {"background":"GRAIN","accent":"DEFAULT","avatarShape":"CIRCLE",
            "showAvatar":true,"showRealNameBadge":true,"showBio":true,"showCity":true,
            "showGraduationYear":true,"showClassName":true,"showCurrentStatus":true}
            """;

    @Autowired private MockMvc mockMvc;

    @Test
    void rejectsMissingAndNullDisplaySwitchesAfterSpringRequestBinding() throws Exception {
        for (String displaySwitch : DISPLAY_SWITCHES) {
            assertRejected(VALID_REQUEST.replaceFirst(",\\s*\"" + displaySwitch + "\":true", ""));
            assertRejected(VALID_REQUEST.replace(
                    "\"" + displaySwitch + "\":true", "\"" + displaySwitch + "\":null"));
        }
    }

    @Test
    void rejectsAssetBindingUnknownFieldsAndUnknownEnumsWithTheProductionMapper() throws Exception {
        for (String body : List.of(
                VALID_REQUEST.replace("\"accent\":", "\"backgroundAssetId\":\"11111111-1111-1111-1111-111111111111\",\"accent\":"),
                VALID_REQUEST.replace("\"accent\":", "\"unexpected\":true,\"accent\":"),
                VALID_REQUEST.replace("\"background\":\"GRAIN\"", "\"background\":\"UNKNOWN\""))) {
            assertRejected(body);
        }
    }

    private void assertRejected(String body) throws Exception {
        mockMvc.perform(post("/test/card-style")
                        .with(jwt())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isBadRequest());
    }

    @RestController
    static class CardStyleTestController {

        @PostMapping("/test/card-style")
        void update(@Valid @RequestBody UpdateCardStyleRequest request) {
        }
    }
}
