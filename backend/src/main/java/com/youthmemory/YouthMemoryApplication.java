package com.youthmemory;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;

/**
 * 青春档案馆后端应用启动入口。
 *
 * @author LJD
 */
@SpringBootApplication
public class YouthMemoryApplication {

    /**
     * 启动 Spring Boot 应用。
     *
     * @param args 命令行参数
     */
    public static void main(String[] args) {
        SpringApplication.run(YouthMemoryApplication.class, args);
    }
}
