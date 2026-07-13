package com.youthmemory.modules.admin.config;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.stereotype.Component;

/**
 * 管理员引导账号配置。
 *
 * @author LJD
 */
@Component
@ConfigurationProperties(prefix = "app.admin.bootstrap")
public class AdminBootstrapProperties {

    private boolean enabled = false;

    private String email;

    private String password;

    /**
     * 判断是否启用管理员账号引导。
     *
     * @return 是否启用
     * @author LJD
     */
    public boolean isEnabled() {
        return enabled;
    }

    /**
     * 设置是否启用管理员账号引导。
     *
     * @param enabled 是否启用
     * @author LJD
     */
    public void setEnabled(boolean enabled) {
        this.enabled = enabled;
    }

    /**
     * 获取管理员登录邮箱。
     *
     * @return 管理员登录邮箱
     * @author LJD
     */
    public String getEmail() {
        return email;
    }

    /**
     * 设置管理员登录邮箱。
     *
     * @param email 管理员登录邮箱
     * @author LJD
     */
    public void setEmail(String email) {
        this.email = email;
    }

    /**
     * 获取管理员初始密码。
     *
     * @return 管理员初始密码
     * @author LJD
     */
    public String getPassword() {
        return password;
    }

    /**
     * 设置管理员初始密码。
     *
     * @param password 管理员初始密码
     * @author LJD
     */
    public void setPassword(String password) {
        this.password = password;
    }
}
