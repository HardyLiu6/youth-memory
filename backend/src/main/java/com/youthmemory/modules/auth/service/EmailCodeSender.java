package com.youthmemory.modules.auth.service;

/**
 * 邮箱验证码发送端口，用于隔离 SMTP 等外部发送实现。
 *
 * @author LJD
 */
@FunctionalInterface
public interface EmailCodeSender {

    /**
     * 发送邮箱验证码。
     *
     * @param email 规范化后的收件邮箱
     * @param code 六位数字验证码
     * @author LJD
     */
    void sendCode(String email, String code);
}
