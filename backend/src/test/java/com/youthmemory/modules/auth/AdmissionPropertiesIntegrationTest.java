package com.youthmemory.modules.auth;

import static org.assertj.core.api.Assertions.assertThat;

import com.youthmemory.YouthMemoryApplication;
import com.youthmemory.modules.auth.config.AdmissionProperties;
import com.youthmemory.modules.auth.service.InviteCodeHashService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Import;

@SpringBootTest(classes = YouthMemoryApplication.class, properties = "debug=false")
class AdmissionPropertiesIntegrationTest {

    private final ApplicationContextRunner contextRunner = new ApplicationContextRunner()
            .withUserConfiguration(AdmissionTestConfig.class)
            .withPropertyValues("debug=false");

    @Autowired
    private AdmissionProperties admissionProperties;

    @Autowired
    private InviteCodeHashService inviteCodeHashService;

    @Test
    void springContextStartsWithTestInviteCodePepper() {
        assertThat(admissionProperties.getInviteCodePepper()).isEqualTo("test-invite-code-pepper-not-secret");
        assertThat(inviteCodeHashService.hash("abc-123")).matches("[0-9a-f]{64}");
    }

    @Test
    void emptyInviteCodePepperFailsContextClearly() {
        contextRunner
                .withPropertyValues("app.admission.invite-code-pepper=")
                .run(context -> {
                    assertThat(context).hasFailed();
                    assertThat(rootCauseMessage(context.getStartupFailure())).contains("INVITE_CODE_PEPPER");
                });
    }

    private static String rootCauseMessage(Throwable throwable) {
        Throwable current = throwable;
        while (current.getCause() != null) {
            current = current.getCause();
        }
        return current.getMessage();
    }

    @Configuration(proxyBeanMethods = false)
    @EnableConfigurationProperties(AdmissionProperties.class)
    @Import(InviteCodeHashService.class)
    static class AdmissionTestConfig {
    }
}
