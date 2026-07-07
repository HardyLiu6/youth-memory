package com.youthmemory.modules.admin.service;

import com.youthmemory.modules.admin.config.AdminBootstrapProperties;
import com.youthmemory.modules.user.entity.UserEntity;
import com.youthmemory.modules.user.repository.UserRepository;
import java.util.Locale;
import java.util.UUID;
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

    private static final String ADMIN_ROLE = "ADMIN";
    private static final String ACTIVE_STATUS = "ACTIVE";

    private final AdminBootstrapProperties properties;
    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;

    public AdminBootstrapService(
            AdminBootstrapProperties properties,
            UserRepository userRepository,
            PasswordEncoder passwordEncoder) {
        this.properties = properties;
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
    }

    /**
     * 如果配置启用且目标邮箱不存在，则创建初始管理员账号。
     */
    public void bootstrapAdmin() {
        if (!properties.isEnabled()
                || !StringUtils.hasText(properties.getEmail())
                || !StringUtils.hasText(properties.getPassword())) {
            return;
        }

        String emailNormalized = properties.getEmail().trim().toLowerCase(Locale.ROOT);
        if (userRepository.findByEmailNormalized(emailNormalized).isPresent()) {
            return;
        }

        UserEntity admin = new UserEntity();
        admin.setId(UUID.randomUUID());
        admin.setRealName("系统管理员");
        admin.setNickname("管理员");
        admin.setEmailNormalized(emailNormalized);
        admin.setPasswordHash(passwordEncoder.encode(properties.getPassword()));
        admin.setRole(ADMIN_ROLE);
        admin.setAccountStatus(ACTIVE_STATUS);
        admin.setDirectoryVisible(false);
        admin.setShowRealName(false);
        admin.setShowAvatar(false);
        admin.setReapplyCount(0);
        userRepository.insert(admin);
    }
}
