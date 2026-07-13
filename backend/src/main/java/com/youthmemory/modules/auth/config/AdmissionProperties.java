package com.youthmemory.modules.auth.config;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.stereotype.Component;

/**
 * 成员准入流程配置，集中维护邀请码、邮箱验证码和准入写操作限流参数。
 *
 * @author LJD
 */
@Component
@ConfigurationProperties(prefix = "app.admission")
public class AdmissionProperties {

    private String inviteCodePepper;

    private int emailCodeTtlSeconds = 300;

    private int emailCodeResendSeconds = 60;

    private int emailCodeHourlyLimit = 5;

    private int emailCodeMaxAttempts = 5;

    private int registerMinuteLimit = 5;

    private int loginMinuteLimit = 10;

    private int reapplyMinuteLimit = 3;

    private int adminWriteMinuteLimit = 60;

    /**
     * 系统发送邮箱地址，由 APP_ADMISSION_EMAIL_FROM 在运行时注入。
     */
    private String emailFrom;

    /**
     * 获取邀请码哈希 Pepper。
     *
     * @return 邀请码哈希 Pepper
     */
    public String getInviteCodePepper() {
        return inviteCodePepper;
    }

    /**
     * 设置邀请码哈希 Pepper。
     *
     * @param inviteCodePepper 邀请码哈希 Pepper
     */
    public void setInviteCodePepper(String inviteCodePepper) {
        this.inviteCodePepper = inviteCodePepper;
    }

    /**
     * 获取邮箱验证码有效期秒数。
     *
     * @return 邮箱验证码有效期秒数
     */
    public int getEmailCodeTtlSeconds() {
        return emailCodeTtlSeconds;
    }

    /**
     * 设置邮箱验证码有效期秒数。
     *
     * @param emailCodeTtlSeconds 邮箱验证码有效期秒数
     */
    public void setEmailCodeTtlSeconds(int emailCodeTtlSeconds) {
        this.emailCodeTtlSeconds = emailCodeTtlSeconds;
    }

    /**
     * 获取邮箱验证码重发间隔秒数。
     *
     * @return 邮箱验证码重发间隔秒数
     */
    public int getEmailCodeResendSeconds() {
        return emailCodeResendSeconds;
    }

    /**
     * 设置邮箱验证码重发间隔秒数。
     *
     * @param emailCodeResendSeconds 邮箱验证码重发间隔秒数
     */
    public void setEmailCodeResendSeconds(int emailCodeResendSeconds) {
        this.emailCodeResendSeconds = emailCodeResendSeconds;
    }

    /**
     * 获取邮箱验证码每小时发送上限。
     *
     * @return 每小时发送上限
     */
    public int getEmailCodeHourlyLimit() {
        return emailCodeHourlyLimit;
    }

    /**
     * 设置邮箱验证码每小时发送上限。
     *
     * @param emailCodeHourlyLimit 每小时发送上限
     */
    public void setEmailCodeHourlyLimit(int emailCodeHourlyLimit) {
        this.emailCodeHourlyLimit = emailCodeHourlyLimit;
    }

    /**
     * 获取邮箱验证码最大校验失败次数。
     *
     * @return 最大校验失败次数
     */
    public int getEmailCodeMaxAttempts() {
        return emailCodeMaxAttempts;
    }

    /**
     * 设置邮箱验证码最大校验失败次数。
     *
     * @param emailCodeMaxAttempts 最大校验失败次数
     */
    public void setEmailCodeMaxAttempts(int emailCodeMaxAttempts) {
        this.emailCodeMaxAttempts = emailCodeMaxAttempts;
    }

    /**
     * 获取注册每分钟限流次数。
     *
     * @return 每分钟限流次数
     */
    public int getRegisterMinuteLimit() {
        return registerMinuteLimit;
    }

    /**
     * 设置注册每分钟限流次数。
     *
     * @param registerMinuteLimit 每分钟限流次数
     */
    public void setRegisterMinuteLimit(int registerMinuteLimit) {
        this.registerMinuteLimit = registerMinuteLimit;
    }

    /**
     * 获取登录每分钟限流次数。
     *
     * @return 每分钟限流次数
     */
    public int getLoginMinuteLimit() {
        return loginMinuteLimit;
    }

    /**
     * 设置登录每分钟限流次数。
     *
     * @param loginMinuteLimit 每分钟限流次数
     */
    public void setLoginMinuteLimit(int loginMinuteLimit) {
        this.loginMinuteLimit = loginMinuteLimit;
    }

    /**
     * 获取被拒账号重新提交每分钟限流次数。
     *
     * @return 每分钟限流次数
     */
    public int getReapplyMinuteLimit() {
        return reapplyMinuteLimit;
    }

    /**
     * 设置被拒账号重新提交每分钟限流次数。
     *
     * @param reapplyMinuteLimit 每分钟限流次数
     */
    public void setReapplyMinuteLimit(int reapplyMinuteLimit) {
        this.reapplyMinuteLimit = reapplyMinuteLimit;
    }

    /**
     * 获取后台准入写操作每分钟限流次数。
     *
     * @return 每分钟限流次数
     */
    public int getAdminWriteMinuteLimit() {
        return adminWriteMinuteLimit;
    }

    /**
     * 设置后台准入写操作每分钟限流次数。
     *
     * @param adminWriteMinuteLimit 每分钟限流次数
     */
    public void setAdminWriteMinuteLimit(int adminWriteMinuteLimit) {
        this.adminWriteMinuteLimit = adminWriteMinuteLimit;
    }

    /**
     * 获取系统发送邮箱地址。
     *
     * @return 系统发送邮箱地址
     */
    public String getEmailFrom() {
        return emailFrom;
    }

    /**
     * 设置系统发送邮箱地址。
     *
     * @param emailFrom 系统发送邮箱地址
     */
    public void setEmailFrom(String emailFrom) {
        this.emailFrom = emailFrom;
    }
}
