# 后端基础骨架 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** 初始化一个以 Maven 构建、可连接本地 PostgreSQL 的 Spring Boot 基础服务，并启动本地 PostgreSQL 与 MinIO。

**Architecture:** `backend/` 只承载 Spring Boot 应用入口、外部化数据库配置、Flyway 迁移目录和健康检查；业务模块暂不创建。根目录 `.env` 只保存本机运行密钥且被 Git 忽略，现有 Docker Compose 只启动 PostgreSQL 与 MinIO。测试采用 H2 内存库，使 Maven 测试不依赖 Docker 状态。

**Tech Stack:** Java 21、Maven、Spring Boot 3.5.0、Spring Web、Validation、Actuator、Spring Data JPA、Flyway、PostgreSQL、H2、JUnit 5。

---

### Task 0: 为后续大型需求预留隔离工作区目录

**Files:**
- Modify: `.gitignore`

- [x] **Step 1: 忽略项目内 worktree 根目录**

在 `.gitignore` 的 IDE/编辑器段添加：

```gitignore
.worktrees/
```

并在构建产物段添加：

```gitignore
target/
```

- [x] **Step 2: 验证未来 worktree 根目录不会被 Git 跟踪**

Run: `git check-ignore -q .worktrees`

Run: `git check-ignore -q backend/target`

Expected: 两条命令均退出码为 0。

- [x] **Step 3: 提交 worktree 目录约定**

```bash
git add .gitignore
git commit -m "chore: reserve ignored worktree directory"
```

---

### Task 1: 建立 Maven 项目描述与本地运行配置

**Files:**
- Create: `backend/pom.xml`
- Create: `backend/src/main/resources/application.yml`
- Create: `backend/src/main/resources/db/migration/.gitkeep`

- [x] **Step 1: 创建 Maven 构建文件**

```xml
<?xml version="1.0" encoding="UTF-8"?>
<project xmlns="http://maven.apache.org/POM/4.0.0"
         xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
         xsi:schemaLocation="http://maven.apache.org/POM/4.0.0 https://maven.apache.org/xsd/maven-4.0.0.xsd">
    <modelVersion>4.0.0</modelVersion>

    <parent>
        <groupId>org.springframework.boot</groupId>
        <artifactId>spring-boot-starter-parent</artifactId>
        <version>3.5.0</version>
        <relativePath/>
    </parent>

    <groupId>com.youthmemory</groupId>
    <artifactId>youth-memory-backend</artifactId>
    <version>0.0.1-SNAPSHOT</version>
    <name>youth-memory-backend</name>
    <description>青春档案馆后端服务</description>

    <properties>
        <java.version>21</java.version>
    </properties>

    <dependencies>
        <dependency>
            <groupId>org.springframework.boot</groupId>
            <artifactId>spring-boot-starter-web</artifactId>
        </dependency>
        <dependency>
            <groupId>org.springframework.boot</groupId>
            <artifactId>spring-boot-starter-validation</artifactId>
        </dependency>
        <dependency>
            <groupId>org.springframework.boot</groupId>
            <artifactId>spring-boot-starter-actuator</artifactId>
        </dependency>
        <dependency>
            <groupId>org.springframework.boot</groupId>
            <artifactId>spring-boot-starter-data-jpa</artifactId>
        </dependency>
        <dependency>
            <groupId>org.flywaydb</groupId>
            <artifactId>flyway-core</artifactId>
        </dependency>
        <dependency>
            <groupId>org.flywaydb</groupId>
            <artifactId>flyway-database-postgresql</artifactId>
        </dependency>
        <dependency>
            <groupId>org.postgresql</groupId>
            <artifactId>postgresql</artifactId>
            <scope>runtime</scope>
        </dependency>
        <dependency>
            <groupId>com.h2database</groupId>
            <artifactId>h2</artifactId>
            <scope>test</scope>
        </dependency>
        <dependency>
            <groupId>org.springframework.boot</groupId>
            <artifactId>spring-boot-starter-test</artifactId>
            <scope>test</scope>
        </dependency>
    </dependencies>

    <build>
        <plugins>
            <plugin>
                <groupId>org.springframework.boot</groupId>
                <artifactId>spring-boot-maven-plugin</artifactId>
            </plugin>
        </plugins>
    </build>
</project>
```

- [x] **Step 2: 添加生产运行配置与受版本控制的迁移目录占位文件**

```yaml
spring:
  application:
    name: youth-memory
  datasource:
    url: jdbc:postgresql://${POSTGRES_HOST:localhost}:${POSTGRES_PORT:5432}/${POSTGRES_DB:youth_memory}
    username: ${POSTGRES_USER}
    password: ${POSTGRES_PASSWORD}
  jpa:
    hibernate:
      ddl-auto: validate
    open-in-view: false
  flyway:
    enabled: true

management:
  endpoints:
    web:
      exposure:
        include: health,info
  endpoint:
    health:
      probes:
        enabled: true

server:
  port: ${SERVER_PORT:8080}
```

`db/migration/.gitkeep` 为空文件，仅保留后续版本化迁移的目录。

- [x] **Step 3: 验证 Maven 项目模型可以解析**

Run: `mvn -f backend/pom.xml -q help:evaluate -Dexpression=project.artifactId -DforceStdout`

Expected: 输出 `youth-memory-backend`，退出码为 0。

- [x] **Step 4: 提交项目描述和运行配置**

```bash
git add backend/pom.xml backend/src/main/resources/application.yml backend/src/main/resources/db/migration/.gitkeep
git commit -m "build: initialize spring boot backend"
```

### Task 2: 以测试先行建立健康检查契约

**Files:**
- Create: `backend/src/test/java/com/youthmemory/HealthEndpointIntegrationTest.java`
- Create: `backend/src/test/resources/application.yml`
- Create: `backend/src/main/java/com/youthmemory/YouthMemoryApplication.java`

- [x] **Step 1: 编写会因应用入口缺失而无法编译的健康检查集成测试**

```java
package com.youthmemory;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class HealthEndpointIntegrationTest {

    @LocalServerPort
    private int port;

    @Autowired
    private TestRestTemplate restTemplate;

    @Test
    void healthEndpointReportsUp() {
        ResponseEntity<Map> response = restTemplate.getForEntity(
                "http://localhost:" + port + "/actuator/health", Map.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(response.getBody()).containsEntry("status", "UP");
    }
}
```

```yaml
spring:
  datasource:
    url: jdbc:h2:mem:youth_memory;MODE=PostgreSQL;DB_CLOSE_DELAY=-1
    username: sa
    password: ""
  flyway:
    enabled: false
```

- [x] **Step 2: 运行测试并确认它因缺少 `YouthMemoryApplication` 而失败**

Run: `mvn -f backend/pom.xml test`

Expected: FAIL，编译错误指向无法找到 `com.youthmemory.YouthMemoryApplication` 或 Spring Boot 配置类。

- [x] **Step 3: 写入最小 Spring Boot 应用入口**

```java
package com.youthmemory;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;

@SpringBootApplication
public class YouthMemoryApplication {

    public static void main(String[] args) {
        SpringApplication.run(YouthMemoryApplication.class, args);
    }
}
```

- [x] **Step 4: 重新运行健康检查测试并确认通过**

Run: `mvn -f backend/pom.xml test`

Expected: PASS，`HealthEndpointIntegrationTest` 请求 `/actuator/health` 得到 `200 OK` 与 `status=UP`。

- [x] **Step 5: 提交应用入口和健康检查契约**

```bash
git add backend/src/main/java/com/youthmemory/YouthMemoryApplication.java backend/src/test/java/com/youthmemory/HealthEndpointIntegrationTest.java backend/src/test/resources/application.yml
git commit -m "test: cover backend health endpoint"
```

### Task 3: 建立本机密钥配置并启动 Docker 基础设施

**Files:**
- Create: `deploy/scripts/prepare-local-env.sh`
- Test: `deploy/scripts/prepare-local-env.spec.sh`
- Create (ignored): `.env`

- [x] **Step 1: 编写本机环境文件生成脚本的失败测试**

创建 `deploy/scripts/prepare-local-env.spec.sh`，它将脚本输出定向到临时目录，并验证输出文件存在、权限为 `600`，`POSTGRES_HOST=localhost`，且 `POSTGRES_PASSWORD`、`MINIO_ACCESS_KEY`、`MINIO_SECRET_KEY`、`JWT_SECRET`、`CONTACT_ENCRYPTION_KEY`、`ADMIN_BOOTSTRAP_PASSWORD` 均不保留 `.env.example` 的 `change_me` 占位值。

Run: `bash deploy/scripts/prepare-local-env.spec.sh`

Expected: FAIL，提示找不到 `deploy/scripts/prepare-local-env.sh`。

- [x] **Step 2: 实现可参数化环境文件生成脚本**

脚本默认写入仓库根目录 `.env`，接受 `--output <path>` 和 `--force`；若目标已存在且没有 `--force` 则失败。它必须使用 `openssl rand` 生成秘密值、以权限 `600` 原子写入目标文件、不在标准输出或标准错误中打印秘密值。

- [x] **Step 3: 运行生成脚本测试并创建本机 `.env`**

Run: `bash deploy/scripts/prepare-local-env.spec.sh`

Expected: PASS。

Run:

```bash
bash deploy/scripts/prepare-local-env.sh
```

Expected: 根目录出现仅本机使用的 `.env`，且命令不输出秘密值。

- [x] **Step 4: 验证 Compose 配置可以解析**

Run: `docker compose config --quiet`

Expected: 退出码为 0，且不打印缺少必填环境变量的错误。

- [x] **Step 5: 启动 PostgreSQL 与 MinIO 并读取健康状态**

Run: `docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d postgres minio`

Run: `docker compose ps`

Expected: `postgres` 与 `minio` 均显示 `running`，健康检查最终显示 `healthy`，并分别发布本机 `5432`、`9000` 和 `9001` 端口。

### Task 4: 打包并进行端到端本地健康验证

**Files:**
- Modify: `README.md`

- [x] **Step 1: 补充后端本地运行命令**

在 README 的“快速启动”后增加：

```bash
set -a
source .env
set +a
mvn -f backend/pom.xml spring-boot:run
```

并注明另一终端使用 `curl -fsS http://localhost:8080/actuator/health` 验证；不得回显或记录 `.env` 中的值。

- [x] **Step 2: 打包服务**

Run: `mvn -f backend/pom.xml package`

Expected: PASS，产生 `backend/target/youth-memory-backend-0.0.1-SNAPSHOT.jar`。

- [x] **Step 3: 使用本机环境变量启动服务并验证健康端点**

Run: `set -a; source .env; set +a; mvn -f backend/pom.xml spring-boot:run`

Run (another terminal): `curl -fsS http://localhost:8080/actuator/health`

Expected: HTTP 200 和 JSON 字段 `"status":"UP"`。完成后以 Ctrl+C 正常停止仅由本次启动的 Maven 进程。

- [x] **Step 4: 执行最终仓库卫生检查**

Run: `git status --short`

Run: `git diff --check`

Expected: `.env`、`target/` 与 IDE 临时文件不会作为待提交改动出现，且 diff 没有空白错误。

- [x] **Step 5: 提交运行说明**

```bash
git add README.md docs/superpowers/specs/2026-06-24-backend-bootstrap-design.md docs/superpowers/plans/2026-06-24-backend-bootstrap.md
git commit -m "docs: document backend local startup"
```

---

## 审阅与验证记录（2026-06-24）

### 验证结果

| 验证项 | 命令 | 结果 |
|---|---|---|
| Maven 项目模型解析 | `mvn -f backend/pom.xml help:evaluate -Dexpression=project.artifactId` | `youth-memory-backend` |
| 健康检查集成测试 | `mvn -f backend/pom.xml test` | 1 test, 0 failures |
| 打包可执行 JAR | `mvn -f backend/pom.xml package` | `youth-memory-backend-0.0.1-SNAPSHOT.jar` 生成 |
| 本机环境脚本测试 | `bash deploy/scripts/prepare-local-env.spec.sh` | exit 0 |

### 审阅修复项

1. **计划复选框**：全部从 `- [ ]` 更新为 `- [x]`，与已完成的 git 提交对齐。
2. **README JDK 版本**：前置条件 "JDK 17+" 与 `pom.xml` 的 Java 21 不一致，已修正为 "JDK 21+"。
3. **README 后端状态标注**：仓库结构中 "Spring Boot 服务（待初始化）" 已移除"（待初始化）"。
4. **AGENTS.md 当前状态**：`backend/` 条目从 "待初始化" 更新为已初始化的具体内容描述。
5. **测试脚本可移植性**：`prepare-local-env.spec.sh` 的 `stat -c '%a'` 为 Linux 专用，已改为按 `uname` 检测选择 `stat -f '%Lp'`（macOS）或 `stat -c '%a'`（Linux）。
6. **`.cnb.yml` 后端 CI**：原有流水线仅覆盖前端，已新增后端 Maven CI（`maven:3.9-eclipse-temurin-21` 镜像，test + package），与前端流水线并行执行。
