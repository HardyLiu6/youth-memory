package com.youthmemory.modules.admin.service;

import com.youthmemory.modules.admin.config.AdminBootstrapProperties;
import com.youthmemory.modules.user.service.UserAccountService;
import java.util.Locale;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

/**
 * 管理员账号引导服务，负责在本地或首次部署时创建初始管理员。
 *
 * @author LJD
 */
@Service
public class AdminBootstrapService {

    private final AdminBootstrapProperties properties;
    private final UserAccountService userAccountService;
    private final PasswordEncoder passwordEncoder;

    /**
     * 创建管理员账号引导服务。
     *
     * @param properties 管理员引导配置
     * @param userAccountService 用户账号应用服务
     * @param passwordEncoder 密码编码器
     * @author LJD
     */
    public AdminBootstrapService(
            AdminBootstrapProperties properties,
            UserAccountService userAccountService,
            PasswordEncoder passwordEncoder) {
        this.properties = properties;
        this.userAccountService = userAccountService;
        this.passwordEncoder = passwordEncoder;
    }

    /**
     * 仅当配置启用且系统尚无管理员时创建初始管理员账号。
     *
     * @author LJD
     */
    public void bootstrapAdmin() {
        if (!properties.isEnabled()
                || !StringUtils.hasText(properties.getEmail())
                || !StringUtils.hasText(properties.getPassword())) {
            return;
        }

        String emailNormalized = properties.getEmail().trim().toLowerCase(Locale.ROOT);
        userAccountService.bootstrapInitialAdmin(emailNormalized, passwordEncoder.encode(properties.getPassword()));
    }
}
