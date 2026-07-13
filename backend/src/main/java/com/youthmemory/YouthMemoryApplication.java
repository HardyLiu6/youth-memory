package com.youthmemory;

import java.time.Clock;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.Bean;
import org.springframework.scheduling.annotation.EnableScheduling;

/**
 * 青春档案馆后端应用启动入口。
 *
 * @author LJD
 */
@SpringBootApplication
@EnableScheduling
public class YouthMemoryApplication {

    /**
     * 提供统一 UTC 应用时钟，便于业务服务注入和测试替换。
     *
     * @return UTC 系统时钟
     * @author LJD
     */
    @Bean
    public Clock applicationClock() {
        return Clock.systemUTC();
    }

    /**
     * 启动 Spring Boot 应用。
     *
     * @param args 命令行参数
     */
    public static void main(String[] args) {
        SpringApplication.run(YouthMemoryApplication.class, args);
    }
}
