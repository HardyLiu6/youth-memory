package com.youthmemory.modules.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.youthmemory.modules.auth.config.AdmissionProperties;
import com.youthmemory.modules.auth.service.MailEmailCodeSender;
import java.time.Duration;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.NullAndEmptySource;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.core.task.SimpleAsyncTaskExecutor;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;

@ExtendWith(MockitoExtension.class)
@SuppressWarnings("null") // JDT cannot infer non-null contracts across Mockito matchers.
class MailEmailCodeSenderTest {

    @Mock
    private ObjectProvider<JavaMailSender> mailSenderProvider;

    @Mock
    private JavaMailSender javaMailSender;

    @Test
    void sendCodeQueuesSmtpDeliveryWithoutBlockingCaller() throws InterruptedException {
        AdmissionProperties properties = new AdmissionProperties();
        properties.setEmailFrom("noreply@example.com");
        properties.setEmailCodeTtlSeconds(300);
        CountDownLatch sendStarted = new CountDownLatch(1);
        CountDownLatch releaseSend = new CountDownLatch(1);
        when(mailSenderProvider.getIfAvailable()).thenReturn(javaMailSender);
        doAnswer(invocation -> {
                    sendStarted.countDown();
                    releaseSend.await(1, TimeUnit.SECONDS);
                    return null;
                })
                .when(javaMailSender)
                .send(any(SimpleMailMessage.class));
        MailEmailCodeSender sender = new MailEmailCodeSender(
                mailSenderProvider,
                properties,
                new SimpleAsyncTaskExecutor("mail-code-test-"));

        long startedAt = System.nanoTime();
        sender.sendCode("user@example.com", "123456");
        long elapsedMillis = Duration.ofNanos(System.nanoTime() - startedAt).toMillis();

        assertThat(elapsedMillis).isLessThan(100);
        assertThat(sendStarted.await(1, TimeUnit.SECONDS)).isTrue();
        releaseSend.countDown();
    }

    @ParameterizedTest(name = "invalid from address [{index}] skips provider lookup")
    @NullAndEmptySource
    @ValueSource(strings = "  ")
    void nullOrBlankFromAddressSkipsProviderLookupAndDelivery(String invalidFromAddress) {
        AdmissionProperties properties = new AdmissionProperties();
        properties.setEmailFrom(invalidFromAddress);
        MailEmailCodeSender sender = new MailEmailCodeSender(mailSenderProvider, properties, Runnable::run);

        sender.sendCode("user@example.com", "123456");

        verifyNoInteractions(mailSenderProvider, javaMailSender);
    }

    @Test
    void missingMailProviderReturnsWithoutSubmittingDeliveryTask() {
        AdmissionProperties properties = new AdmissionProperties();
        properties.setEmailFrom("noreply@example.com");
        when(mailSenderProvider.getIfAvailable()).thenReturn(null);
        MailEmailCodeSender sender = new MailEmailCodeSender(mailSenderProvider, properties, Runnable::run);

        sender.sendCode("user@example.com", "123456");

        verify(mailSenderProvider).getIfAvailable();
        verify(javaMailSender, never()).send(any(SimpleMailMessage.class));
    }
}
