# Backend P0 Test Foundation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add the backend quality and test foundation required before implementing P0 business modules.

**Architecture:** The backend keeps its existing Spring Boot, MyBatis-Plus, and unified API patterns. This plan adds JaCoCo report generation, an explicit `coverage-check` profile for 90% enforcement, a real PostgreSQL Flyway migration test, shared test fixtures, a current-account guard service, and a page response DTO used by later API modules.

**Tech Stack:** Java 21, Spring Boot 3.5, Maven, MyBatis-Plus, JUnit 5, AssertJ, Mockito, Testcontainers PostgreSQL, Flyway, JaCoCo.

---

## File Structure

- Modify `backend/pom.xml`: add JaCoCo Maven plugin and coverage rules.
- Create `backend/src/main/java/com/youthmemory/common/api/PageResponse.java`: shared page envelope matching frontend `PageData<T>`.
- Create `backend/src/main/java/com/youthmemory/common/security/CurrentUser.java`: authenticated user snapshot for business services.
- Create `backend/src/main/java/com/youthmemory/common/security/CurrentUserService.java`: loads current user from DB and enforces `ACTIVE` / role rules.
- Create `backend/src/test/java/com/youthmemory/common/api/PageResponseTest.java`: tests page metadata normalization.
- Create `backend/src/test/java/com/youthmemory/common/security/CurrentUserServiceTest.java`: tests status and role guards.
- Create `backend/src/test/java/com/youthmemory/database/PostgresMigrationIntegrationTest.java`: runs Flyway against real PostgreSQL and validates P0 schema guards.
- Create `backend/src/test/java/com/youthmemory/support/PostgresTestContainerSupport.java`: shared PostgreSQL container helper.

## Task 1: Add JaCoCo Coverage Gate

**Files:**
- Modify: `backend/pom.xml`

- [ ] **Step 1: Write the failing coverage expectation**

Run the existing Maven test command first so the worker records the pre-change evidence:

```bash
mvn -f backend/pom.xml test
```

Expected before this task: tests pass, but no `backend/target/site/jacoco/jacoco.xml` exists and no explicit coverage threshold command is available.

- [ ] **Step 2: Add JaCoCo plugin**

Add this property under existing Maven properties:

```xml
<jacoco.version>0.8.12</jacoco.version>
```

Add this plugin inside `<build><plugins>` after `maven-surefire-plugin`:

```xml
<plugin>
    <groupId>org.jacoco</groupId>
    <artifactId>jacoco-maven-plugin</artifactId>
    <version>${jacoco.version}</version>
    <executions>
        <execution>
            <id>prepare-agent</id>
            <goals>
                <goal>prepare-agent</goal>
            </goals>
            <configuration>
                <append>false</append>
                <excludes>
                    <exclude>net.sf.jsqlparser.parser.*</exclude>
                </excludes>
            </configuration>
        </execution>
        <execution>
            <id>report</id>
            <phase>test</phase>
            <goals>
                <goal>report</goal>
            </goals>
        </execution>
    </executions>
</plugin>
```

Add this `coverage-check` profile before `</project>`:

```xml
<profiles>
    <profile>
        <id>coverage-check</id>
        <build>
            <plugins>
                <plugin>
                    <groupId>org.jacoco</groupId>
                    <artifactId>jacoco-maven-plugin</artifactId>
                    <version>${jacoco.version}</version>
                    <executions>
                        <execution>
                            <id>check</id>
                            <phase>test</phase>
                            <goals>
                                <goal>check</goal>
                            </goals>
                            <configuration>
                                <rules>
                                    <rule>
                                        <element>BUNDLE</element>
                                        <limits>
                                            <limit>
                                                <counter>LINE</counter>
                                                <value>COVEREDRATIO</value>
                                                <minimum>0.90</minimum>
                                            </limit>
                                            <limit>
                                                <counter>BRANCH</counter>
                                                <value>COVEREDRATIO</value>
                                                <minimum>0.90</minimum>
                                            </limit>
                                        </limits>
                                    </rule>
                                </rules>
                                <excludes>
                                    <exclude>com/youthmemory/YouthMemoryApplication.class</exclude>
                                    <exclude>com/youthmemory/config/**/*.class</exclude>
                                    <exclude>com/youthmemory/modules/**/config/**/*.class</exclude>
                                    <exclude>com/youthmemory/modules/**/*Properties.class</exclude>
                                    <exclude>com/youthmemory/modules/**/*Mapper.class</exclude>
                                    <exclude>com/youthmemory/modules/**/dto/**/*.class</exclude>
                                    <exclude>com/youthmemory/modules/**/entity/**/*.class</exclude>
                                    <exclude>com/youthmemory/common/persistence/**/*.class</exclude>
                                </excludes>
                            </configuration>
                        </execution>
                    </executions>
                </plugin>
            </plugins>
        </build>
    </profile>
</profiles>
```

Update the existing surefire plugin so its `argLine` preserves JaCoCo's agent arg:

```xml
<argLine>${argLine} -javaagent:${settings.localRepository}/org/mockito/mockito-core/${mockito.version}/mockito-core-${mockito.version}.jar -Xshare:off</argLine>
```

- [ ] **Step 3: Run coverage gate**

Run:

```bash
mvn -f backend/pom.xml test
```

Expected after this task: Maven tests pass and `backend/target/site/jacoco/jacoco.xml` exists. The explicit command `mvn -f backend/pom.xml test -Pcoverage-check` should reach `jacoco:check`; it may fail until later tasks add focused tests, but the threshold must remain 0.90.

- [ ] **Step 4: Commit**

```bash
git add backend/pom.xml
git commit -m "test(backend): 添加覆盖率门禁"
```

## Task 2: Add PostgreSQL Flyway Migration Test

**Files:**
- Create: `backend/src/test/java/com/youthmemory/support/PostgresTestContainerSupport.java`
- Create: `backend/src/test/java/com/youthmemory/database/PostgresMigrationIntegrationTest.java`

- [ ] **Step 1: Write shared PostgreSQL container support**

Create `PostgresTestContainerSupport.java`:

```java
package com.youthmemory.support;

import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

/**
 * PostgreSQL Testcontainers base class for integration tests that must run real Flyway DDL.
 *
 * @author LJD
 */
@Testcontainers
public abstract class PostgresTestContainerSupport {

    @Container
    protected static final PostgreSQLContainer<?> POSTGRES =
            new PostgreSQLContainer<>("postgres:16-alpine")
                    .withDatabaseName("youth_memory_test")
                    .withUsername("test_user")
                    .withPassword("test_password");
}
```

- [ ] **Step 2: Write failing migration contract test**

Create `PostgresMigrationIntegrationTest.java`:

```java
package com.youthmemory.database;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.youthmemory.support.PostgresTestContainerSupport;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.util.UUID;
import javax.sql.DataSource;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.springframework.boot.jdbc.DataSourceBuilder;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;

class PostgresMigrationIntegrationTest extends PostgresTestContainerSupport {

    private static JdbcTemplate jdbcTemplate;

    @BeforeAll
    static void migrateSchema() {
        DataSource dataSource = DataSourceBuilder.create()
                .url(POSTGRES.getJdbcUrl())
                .username(POSTGRES.getUsername())
                .password(POSTGRES.getPassword())
                .driverClassName(POSTGRES.getDriverClassName())
                .build();
        Flyway.configure()
                .dataSource(dataSource)
                .locations("classpath:db/migration")
                .load()
                .migrate();
        jdbcTemplate = new JdbcTemplate(dataSource);
    }

    @Test
    void flywayCreatesP0TablesAndDirectoryView() {
        Integer tableCount = jdbcTemplate.queryForObject("""
                SELECT count(*)
                FROM information_schema.tables
                WHERE table_schema = 'public'
                  AND table_name IN (
                    'users',
                    'user_contacts',
                    'city_catalog',
                    'food_map_profiles',
                    'food_map_profile_tags',
                    'media_assets',
                    'invite_codes',
                    'admin_audit_logs',
                    'contact_view_logs'
                  )
                """, Integer.class);
        Integer viewCount = jdbcTemplate.queryForObject("""
                SELECT count(*)
                FROM information_schema.views
                WHERE table_schema = 'public'
                  AND table_name = 'v_directory_users'
                """, Integer.class);

        assertThat(tableCount).isEqualTo(9);
        assertThat(viewCount).isEqualTo(1);
    }

    @Test
    void foodMapTagTriggerRejectsMoreThanFiveActiveTags() {
        UUID userId = UUID.fromString("10000000-0000-0000-0000-000000000001");
        UUID profileId = UUID.fromString("20000000-0000-0000-0000-000000000001");
        seedCity("110100", "北京", "北京市");
        seedUser(userId, "tag-owner@example.com", "ACTIVE");
        jdbcTemplate.update("""
                INSERT INTO food_map_profiles (
                    id, user_id, city_code, availability_status, visible,
                    privacy_policy_version, privacy_confirmed_at
                ) VALUES (?, ?, '110100', 'OPEN_TO_MEET', true, 'v1', current_timestamp)
                """, profileId, userId);

        for (String tag : new String[]{"COFFEE", "MILK_TEA", "HOT_POT", "BBQ", "CITY_WALK"}) {
            jdbcTemplate.update(
                    "INSERT INTO food_map_profile_tags (id, profile_id, tag) VALUES (?, ?, ?)",
                    UUID.randomUUID(), profileId, tag);
        }

        assertThatThrownBy(() -> jdbcTemplate.update(
                "INSERT INTO food_map_profile_tags (id, profile_id, tag) VALUES (?, ?, 'OTHER')",
                UUID.randomUUID(), profileId))
                .isInstanceOf(DataAccessException.class);
    }

    @Test
    void appendOnlyAuditLogRejectsUpdate() {
        UUID adminId = UUID.fromString("10000000-0000-0000-0000-000000000002");
        UUID targetId = UUID.fromString("10000000-0000-0000-0000-000000000003");
        UUID logId = UUID.fromString("30000000-0000-0000-0000-000000000001");
        seedUser(adminId, "audit-admin@example.com", "ACTIVE", "ADMIN");

        jdbcTemplate.update("""
                INSERT INTO admin_audit_logs (
                    id, actor_id, target_type, target_id, action, reason_summary
                ) VALUES (?, ?, 'USER', ?, 'APPROVE', '初始审核')
                """, logId, adminId, targetId);

        assertThatThrownBy(() -> jdbcTemplate.update(
                "UPDATE admin_audit_logs SET reason_summary = 'changed' WHERE id = ?",
                logId))
                .isInstanceOf(DataAccessException.class);
    }

    @Test
    void directoryViewDoesNotExposeEmailOrPasswordColumns() throws Exception {
        try (Connection connection = jdbcTemplate.getDataSource().getConnection();
             PreparedStatement statement = connection.prepareStatement(
                     "SELECT * FROM v_directory_users LIMIT 0");
             ResultSet resultSet = statement.executeQuery()) {
            int columnCount = resultSet.getMetaData().getColumnCount();

            for (int index = 1; index <= columnCount; index++) {
                assertThat(resultSet.getMetaData().getColumnName(index))
                        .isNotIn("email_normalized", "password_hash");
            }
        }
    }

    private static void seedCity(String cityCode, String cityName, String provinceName) {
        jdbcTemplate.update("""
                INSERT INTO city_catalog (
                    city_code, city_name, province_name, province_adcode,
                    city_adcode, longitude, latitude
                ) VALUES (?, ?, ?, ?, ?, 116.407526, 39.904030)
                ON CONFLICT (city_code) DO NOTHING
                """, cityCode, cityName, provinceName, cityCode.substring(0, 2) + "0000", cityCode);
    }

    private static void seedUser(UUID userId, String email, String accountStatus) {
        seedUser(userId, email, accountStatus, "USER");
    }

    private static void seedUser(UUID userId, String email, String accountStatus, String role) {
        jdbcTemplate.update("""
                INSERT INTO users (
                    id, real_name, email_normalized, password_hash, role, account_status
                ) VALUES (?, ?, ?, 'hash', ?, ?)
                ON CONFLICT DO NOTHING
                """, userId, "测试用户", email, role, accountStatus);
    }
}
```

- [ ] **Step 3: Run the focused PostgreSQL migration test**

Run:

```bash
mvn -f backend/pom.xml -Dtest=PostgresMigrationIntegrationTest test
```

Expected: PASS if Docker/Testcontainers is available. If Docker is unavailable, report the environment blocker and do not claim PostgreSQL migration coverage is verified.

- [ ] **Step 4: Run full backend tests**

Run:

```bash
mvn -f backend/pom.xml test
```

Expected: PASS with JaCoCo report generated.

- [ ] **Step 5: Commit**

```bash
git add backend/src/test/java/com/youthmemory/support/PostgresTestContainerSupport.java backend/src/test/java/com/youthmemory/database/PostgresMigrationIntegrationTest.java
git commit -m "test(backend): 验证 PostgreSQL 迁移约束"
```

## Task 3: Add Page Response Contract

**Files:**
- Create: `backend/src/main/java/com/youthmemory/common/api/PageResponse.java`
- Create: `backend/src/test/java/com/youthmemory/common/api/PageResponseTest.java`

- [ ] **Step 1: Write failing tests**

Create `PageResponseTest.java`:

```java
package com.youthmemory.common.api;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import org.junit.jupiter.api.Test;

class PageResponseTest {

    @Test
    void ofNormalizesInvalidPageAndPageSize() {
        PageResponse<String> response = PageResponse.of(List.of("a"), 0, 0, 1);

        assertThat(response.items()).containsExactly("a");
        assertThat(response.page()).isEqualTo(1);
        assertThat(response.pageSize()).isEqualTo(20);
        assertThat(response.total()).isEqualTo(1);
    }

    @Test
    void ofCapsPageSizeAtFifty() {
        PageResponse<String> response = PageResponse.of(List.of(), 2, 99, 0);

        assertThat(response.page()).isEqualTo(2);
        assertThat(response.pageSize()).isEqualTo(50);
        assertThat(response.total()).isZero();
    }
}
```

- [ ] **Step 2: Run test and verify red**

Run:

```bash
mvn -f backend/pom.xml -Dtest=PageResponseTest test
```

Expected: compile failure because `PageResponse` does not exist.

- [ ] **Step 3: Implement PageResponse**

Create `PageResponse.java`:

```java
package com.youthmemory.common.api;

import java.util.List;

/**
 * 分页响应数据，字段名对齐前端 PageData 契约。
 *
 * @param items 当前页数据
 * @param page 当前页码，从 1 开始
 * @param pageSize 每页数量，最大 50
 * @param total 总记录数
 * @param <T> 列表元素类型
 * @author LJD
 */
public record PageResponse<T>(List<T> items, int page, int pageSize, long total) {

    private static final int DEFAULT_PAGE = 1;
    private static final int DEFAULT_PAGE_SIZE = 20;
    private static final int MAX_PAGE_SIZE = 50;

    /**
     * 创建分页响应并规范化分页参数。
     *
     * @param items 当前页数据
     * @param page 请求页码
     * @param pageSize 请求每页数量
     * @param total 总记录数
     * @param <T> 列表元素类型
     * @return 分页响应
     */
    public static <T> PageResponse<T> of(List<T> items, int page, int pageSize, long total) {
        int normalizedPage = page < DEFAULT_PAGE ? DEFAULT_PAGE : page;
        int normalizedPageSize = normalizePageSize(pageSize);
        long normalizedTotal = Math.max(0, total);
        return new PageResponse<>(
                items == null ? List.of() : List.copyOf(items),
                normalizedPage,
                normalizedPageSize,
                normalizedTotal);
    }

    private static int normalizePageSize(int pageSize) {
        if (pageSize <= 0) {
            return DEFAULT_PAGE_SIZE;
        }
        return Math.min(pageSize, MAX_PAGE_SIZE);
    }
}
```

- [ ] **Step 4: Run test and verify green**

Run:

```bash
mvn -f backend/pom.xml -Dtest=PageResponseTest test
```

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add backend/src/main/java/com/youthmemory/common/api/PageResponse.java backend/src/test/java/com/youthmemory/common/api/PageResponseTest.java
git commit -m "feat(backend): 增加分页响应模型"
```

## Task 4: Add Current User Guard

**Files:**
- Create: `backend/src/main/java/com/youthmemory/common/security/CurrentUser.java`
- Create: `backend/src/main/java/com/youthmemory/common/security/CurrentUserService.java`
- Create: `backend/src/test/java/com/youthmemory/common/security/CurrentUserServiceTest.java`

- [ ] **Step 1: Write failing tests**

Create `CurrentUserServiceTest.java`:

```java
package com.youthmemory.common.security;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.when;

import com.youthmemory.common.api.ApiResultCode;
import com.youthmemory.common.exception.BusinessException;
import com.youthmemory.modules.user.service.UserAccountService;
import com.youthmemory.modules.user.service.UserAccountSnapshot;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

@ExtendWith(MockitoExtension.class)
class CurrentUserServiceTest {

    private static final UUID USER_ID = UUID.fromString("00000000-0000-0000-0000-000000000101");

    @Mock
    private UserAccountService userAccountService;

    @Test
    void requireActiveReturnsCurrentUserForActiveAccount() {
        when(userAccountService.findById(USER_ID))
                .thenReturn(Optional.of(new UserAccountSnapshot(USER_ID, "hash", "USER", "ACTIVE", null)));

        CurrentUser currentUser = new CurrentUserService(userAccountService).requireActive(USER_ID);

        assertThat(currentUser.userId()).isEqualTo(USER_ID);
        assertThat(currentUser.role()).isEqualTo("USER");
        assertThat(currentUser.admin()).isFalse();
    }

    @Test
    void requireActiveRejectsPendingAccount() {
        when(userAccountService.findById(USER_ID))
                .thenReturn(Optional.of(new UserAccountSnapshot(USER_ID, "hash", "USER", "PENDING", null)));

        assertThatThrownBy(() -> new CurrentUserService(userAccountService).requireActive(USER_ID))
                .isInstanceOfSatisfying(BusinessException.class, exception ->
                        assertThat(exception.getResultCode()).isEqualTo(ApiResultCode.ACCOUNT_NOT_ACTIVE));
    }

    @Test
    void requireAdminRejectsNonAdminAccount() {
        when(userAccountService.findById(USER_ID))
                .thenReturn(Optional.of(new UserAccountSnapshot(USER_ID, "hash", "USER", "ACTIVE", null)));

        assertThatThrownBy(() -> new CurrentUserService(userAccountService).requireAdmin(USER_ID))
                .isInstanceOfSatisfying(BusinessException.class, exception ->
                        assertThat(exception.getResultCode()).isEqualTo(ApiResultCode.FORBIDDEN));
    }

    @Test
    void requireAdminReturnsAdminAccount() {
        when(userAccountService.findById(USER_ID))
                .thenReturn(Optional.of(new UserAccountSnapshot(USER_ID, "hash", "ADMIN", "ACTIVE", null)));

        CurrentUser currentUser = new CurrentUserService(userAccountService).requireAdmin(USER_ID);

        assertThat(currentUser.admin()).isTrue();
    }
}
```

- [ ] **Step 2: Run test and verify red**

Run:

```bash
mvn -f backend/pom.xml -Dtest=CurrentUserServiceTest test
```

Expected: compile failure because `CurrentUser` and `CurrentUserService` do not exist.

- [ ] **Step 3: Implement current user types**

Create `CurrentUser.java`:

```java
package com.youthmemory.common.security;

import java.util.UUID;

/**
 * 当前认证用户的业务侧快照。
 *
 * @param userId 用户主键
 * @param role 当前角色
 * @param accountStatus 当前账号状态
 * @author LJD
 */
public record CurrentUser(UUID userId, String role, String accountStatus) {

    /**
     * 判断当前用户是否为管理员。
     *
     * @return 是管理员返回 true
     */
    public boolean admin() {
        return "ADMIN".equals(role);
    }
}
```

Create `CurrentUserService.java`:

```java
package com.youthmemory.common.security;

import com.youthmemory.common.api.ApiResultCode;
import com.youthmemory.common.exception.BusinessException;
import com.youthmemory.modules.user.service.UserAccountService;
import com.youthmemory.modules.user.service.UserAccountSnapshot;
import java.util.UUID;
import org.springframework.stereotype.Service;

/**
 * 当前用户校验服务，确保受保护业务接口按数据库最新账号状态裁决权限。
 *
 * @author LJD
 */
@Service
public class CurrentUserService {

    private static final String ACTIVE = "ACTIVE";

    private final UserAccountService userAccountService;

    public CurrentUserService(UserAccountService userAccountService) {
        this.userAccountService = userAccountService;
    }

    /**
     * 要求当前用户处于 ACTIVE 状态。
     *
     * @param userId 当前用户主键
     * @return 当前用户快照
     */
    public CurrentUser requireActive(UUID userId) {
        UserAccountSnapshot account = userAccountService.findById(userId)
                .orElseThrow(() -> new BusinessException(ApiResultCode.UNAUTHORIZED));
        if (!ACTIVE.equals(account.accountStatus())) {
            throw new BusinessException(ApiResultCode.ACCOUNT_NOT_ACTIVE);
        }
        return new CurrentUser(account.id(), account.role(), account.accountStatus());
    }

    /**
     * 要求当前用户是 ACTIVE 管理员。
     *
     * @param userId 当前用户主键
     * @return 当前管理员快照
     */
    public CurrentUser requireAdmin(UUID userId) {
        CurrentUser currentUser = requireActive(userId);
        if (!currentUser.admin()) {
            throw new BusinessException(ApiResultCode.FORBIDDEN);
        }
        return currentUser;
    }
}
```

- [ ] **Step 4: Run test and verify green**

Run:

```bash
mvn -f backend/pom.xml -Dtest=CurrentUserServiceTest test
```

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add backend/src/main/java/com/youthmemory/common/security/CurrentUser.java backend/src/main/java/com/youthmemory/common/security/CurrentUserService.java backend/src/test/java/com/youthmemory/common/security/CurrentUserServiceTest.java
git commit -m "feat(backend): 增加当前账号状态校验"
```

## Task 5: Final Foundation Verification

**Files:**
- No new production files.

- [ ] **Step 1: Run full backend test suite**

Run:

```bash
mvn -f backend/pom.xml test
```

Expected: PASS. The output must include JaCoCo report generation and `Tests run` summary.

- [ ] **Step 2: Verify coverage report exists**

Run:

```bash
test -f backend/target/site/jacoco/jacoco.xml
```

Expected: command exits 0.

- [ ] **Step 3: Run explicit coverage check**

Run:

```bash
mvn -f backend/pom.xml test -Pcoverage-check
```

Expected for final P0 completion: PASS with line and branch coverage at least 0.90. During this foundation task it is acceptable for the command to fail with a coverage shortfall, as long as the profile reaches `jacoco:check` and keeps the 0.90 threshold.

- [ ] **Step 4: Run package**

Run:

```bash
mvn -f backend/pom.xml package
```

Expected: PASS.

- [ ] **Step 5: Check whitespace**

Run:

```bash
git diff --check
```

Expected: no output.

- [ ] **Step 6: Commit any final plan updates**

If implementation discoveries required updating this plan or the design, commit those docs:

```bash
git add docs/superpowers/specs/2026-07-08-backend-p0-business-modules-design.md docs/superpowers/plans/2026-07-08-backend-p0-test-foundation.md
git commit -m "docs(backend): 规划 P0 测试底座"
```

If docs were already committed with earlier task commits, this step can be skipped after `git status --short` shows no doc changes.

## Self-Review

- Spec coverage: this plan covers the design's first subproject: coverage report generation, explicit coverage gate, PostgreSQL migration verification, current user status guard, shared pagination contract, and verification commands.
- Placeholder scan: no placeholder markers or vague deferred-test entries are present.
- Type consistency: `PageResponse`, `CurrentUser`, and `CurrentUserService` names match across test and implementation snippets.
- Deferred scope: registration, profiles, food map, media, and admin business modules are intentionally implemented by follow-up plans after this foundation lands.
