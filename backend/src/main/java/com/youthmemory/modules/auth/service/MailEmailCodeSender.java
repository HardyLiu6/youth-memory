package com.youthmemory.modules.auth.service;

import com.youthmemory.modules.auth.config.AdmissionProperties;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.core.task.TaskExecutor;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.stereotype.Service;

/**
 * 基于 Spring Mail 的邮箱验证码发送适配器。
 *
 * @author LJD
 */
@Service
public class MailEmailCodeSender implements EmailCodeSender {

    private static final Logger LOGGER = LoggerFactory.getLogger(MailEmailCodeSender.class);

    private final ObjectProvider<JavaMailSender> mailSenderProvider;
    private final AdmissionProperties properties;
    private final TaskExecutor mailTaskExecutor;

    /**
     * 创建 SMTP 邮箱验证码发送适配器。
     *
     * @param mailSenderProvider Spring 邮件发送器提供器
     * @param properties 准入配置
     * @param mailTaskExecutor 邮件投递任务执行器
     * @author LJD
     */
    public MailEmailCodeSender(
            ObjectProvider<JavaMailSender> mailSenderProvider,
            AdmissionProperties properties,
            @Qualifier("applicationTaskExecutor") TaskExecutor mailTaskExecutor) {
        this.mailSenderProvider = mailSenderProvider;
        this.properties = properties;
        this.mailTaskExecutor = mailTaskExecutor;
    }

    /**
     * 异步投递简单文本邮箱验证码邮件，避免 SMTP 耗时进入公开接口响应链路。
     *
     * @param email 规范化后的收件邮箱
     * @param code 六位数字验证码
     * @author LJD
     */
    @Override
    public void sendCode(String email, String code) {
        String from = properties.getEmailFrom();
        if (from == null || from.isBlank()) {
            LOGGER.warn("邮箱验证码邮件未发送：发件地址未配置");
            return;
        }
        JavaMailSender mailSender = mailSenderProvider.getIfAvailable();
        if (mailSender == null) {
            LOGGER.warn("邮箱验证码邮件未发送：邮件服务未配置");
            return;
        }
        try {
            mailTaskExecutor.execute(() -> sendCodeNow(mailSender, from.trim(), email, code));
        } catch (RuntimeException exception) {
            LOGGER.warn("邮箱验证码邮件投递任务提交失败，请检查任务执行器配置");
        }
    }

    private void sendCodeNow(JavaMailSender mailSender, String from, String email, String code) {
        SimpleMailMessage message = new SimpleMailMessage();
        message.setFrom(from);
        message.setTo(email);
        message.setSubject("青春档案馆邮箱验证码");
        message.setText("你的青春档案馆邮箱验证码是 " + code + "，"
                + emailCodeTtlMinutes() + " 分钟内有效。若非本人操作，请忽略本邮件。");
        try {
            mailSender.send(message);
        } catch (RuntimeException exception) {
            LOGGER.warn("邮箱验证码邮件发送失败，请检查邮件服务配置");
        }
    }

    private long emailCodeTtlMinutes() {
        int ttlSeconds = Math.max(1, properties.getEmailCodeTtlSeconds());
        return Math.max(1L, (ttlSeconds + 59L) / 60L);
    }
}
