package com.youthmemory.modules.user.repository;

import static org.assertj.core.api.Assertions.assertThat;

import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.youthmemory.modules.user.entity.UserEntity;
import java.util.Optional;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.jdbc.Sql;

@SpringBootTest
@Sql(scripts = "/db/testdata/user-repository.sql")
class UserRepositoryIntegrationTest {

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private UserMapper userMapper;

    @Test
    void findByEmailNormalizedReturnsNonDeletedUser() {
        Optional<UserEntity> user = userRepository.findByEmailNormalized("student@example.com");

        assertThat(user).isPresent();
        assertThat(user.get().getRealName()).isEqualTo("张三");
        assertThat(user.get().getAccountStatus()).isEqualTo("ACTIVE");
        assertThat(user.get().getGraduationYear()).isEqualTo((short) 2024);
    }

    @Test
    void findByEmailNormalizedIgnoresSoftDeletedUser() {
        Optional<UserEntity> user = userRepository.findByEmailNormalized("deleted@example.com");

        assertThat(user).isEmpty();
    }

    @Test
    void mapperSupportsPagination() {
        Page<UserEntity> page = userMapper.selectPage(
                Page.of(1, 1),
                Wrappers.lambdaQuery(UserEntity.class)
                        .isNull(UserEntity::getDeletedAt)
                        .orderByAsc(UserEntity::getEmailNormalized));

        assertThat(page.getTotal()).isEqualTo(2);
        assertThat(page.getRecords()).hasSize(1);
        assertThat(page.getRecords().getFirst().getEmailNormalized()).isEqualTo("another@example.com");
    }
}
