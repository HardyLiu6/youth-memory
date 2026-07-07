package com.youthmemory;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.ApplicationContext;
import org.springframework.util.ClassUtils;

@SpringBootTest
class PersistenceStackIntegrationTest {

    @Autowired
    private ApplicationContext applicationContext;

    @Test
    void applicationUsesMybatisPlusInsteadOfJpa() {
        ClassLoader classLoader = getClass().getClassLoader();

        assertThat(ClassUtils.isPresent(
                "com.baomidou.mybatisplus.autoconfigure.MybatisPlusAutoConfiguration", classLoader))
                .isTrue();
        assertThat(ClassUtils.isPresent("org.hibernate.Session", classLoader)).isFalse();

        Class<?> sqlSessionFactoryClass = ClassUtils.resolveClassName(
                "org.apache.ibatis.session.SqlSessionFactory", classLoader);
        assertThat(applicationContext.getBeanNamesForType(sqlSessionFactoryClass)).isNotEmpty();
    }
}
