package com.youthmemory.modules.admin.service;

import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.stereotype.Component;

/**
 * 应用启动后的管理员账号引导入口。
 *
 * @author LJD
 */
@Component
public class AdminBootstrapRunner implements ApplicationRunner {

    private final AdminBootstrapService adminBootstrapService;

    public AdminBootstrapRunner(AdminBootstrapService adminBootstrapService) {
        this.adminBootstrapService = adminBootstrapService;
    }

    /**
     * 启动后执行管理员账号引导。
     *
     * @param args 应用启动参数
     */
    @Override
    public void run(ApplicationArguments args) {
        adminBootstrapService.bootstrapAdmin();
    }
}
