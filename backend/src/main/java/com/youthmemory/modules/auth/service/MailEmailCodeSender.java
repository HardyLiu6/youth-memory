package com.youthmemory.modules.auth.service;

import com.youthmemory.modules.auth.config.AdmissionProperties;
import org.springframework.beans.factory.ObjectProvider;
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

    private final ObjectProvider<JavaMailSender> mailSenderProvider;
    private final AdmissionProperties properties;

    /**
     * 创建 SMTP 邮箱验证码发送适配器。
     *
     * @param mailSenderProvider Spring 邮件发送器提供器
     * @param properties 准入配置
     * @author LJD
     */
    public MailEmailCodeSender(ObjectProvider<JavaMailSender> mailSenderProvider, AdmissionProperties properties) {
        this.mailSenderProvider = mailSenderProvider;
        this.properties = properties;
    }

    /**
     * 发送简单文本邮箱验证码邮件。
     *
     * @param email 规范化后的收件邮箱
     * @param code 六位数字验证码
     * @author LJD
     */
    @Override
    public void sendCode(String email, String code) {
        String from = properties.getEmailFrom();
        if (from == null || from.isBlank()) {
            throw new IllegalStateException("APP_ADMISSION_EMAIL_FROM must be configured for email-code delivery");
        }
        JavaMailSender mailSender = mailSenderProvider.getIfAvailable();
        if (mailSender == null) {
            throw new IllegalStateException("Spring Mail must be configured for email-code delivery");
        }

        SimpleMailMessage message = new SimpleMailMessage();
        message.setFrom(from.trim());
        message.setTo(email);
        message.setSubject("青春档案馆邮箱验证码");
        message.setText("你的青春档案馆邮箱验证码是 " + code + "，"
                + emailCodeTtlMinutes() + " 分钟内有效。若非本人操作，请忽略本邮件。");
        mailSender.send(message);
    }

    private long emailCodeTtlMinutes() {
        int ttlSeconds = Math.max(1, properties.getEmailCodeTtlSeconds());
        return Math.max(1L, (ttlSeconds + 59L) / 60L);
    }
}
