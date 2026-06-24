# 后端基础骨架设计

## 目标

在不引入具体业务功能的前提下，为 `backend/` 建立可用的 Maven Spring Boot 服务骨架，并让本地 PostgreSQL 与 MinIO 基础设施可重复启动。

## 范围

- 使用 Maven 构建 Spring Boot 项目，目标运行时为当前开发环境的 Java 21。
- 引入 Web、Validation、Actuator、Spring Data JPA、Flyway 与 PostgreSQL 驱动；不提前实现认证、媒体或业务域代码。
- 提供应用入口、外部化配置、Flyway 迁移目录与一条 Actuator 健康检查集成测试。
- 提供可参数化的本机环境文件生成脚本，并用它创建被 Git 忽略的 `.env`；其中的数据库、MinIO 与后续 JWT/加密配置使用随机本地值。
- 使用现有 Compose 开发覆盖启动 PostgreSQL 与 MinIO，并通过 Compose 健康状态验证；开发覆盖仅发布本机调试端口，不改变生产基线。

不在本次范围内：业务模块、数据库业务表、认证实现、首个管理员初始化、后端 Dockerfile、前端改动，以及启动应用容器 profile。

## 方案比较

1. 只生成 Web 项目，不添加持久化与迁移依赖。实现最快，但下一步接入 PostgreSQL 时仍要重做基础配置。
2. 建立与 P0 基础设施一致的服务骨架（推荐）。先固定 Maven、数据库迁移、运行配置和健康检查边界，不创建空业务代码。
3. 同时预建所有业务模块、表结构和容器镜像。表面完整但会形成大量空目录和未验证约定，违背最小可运行原则。

本次采用方案 2。

## 结构与数据流

```text
浏览器或本地检查工具
        │ GET /actuator/health
        ▼
Spring Boot（backend/，Maven）
        │ JDBC + Flyway
        ▼
PostgreSQL（Docker Compose）

MinIO（Docker Compose）
        └─ 本次仅启动和健康检查；尚不由应用访问
```

- `pom.xml` 只声明基础运行依赖和测试依赖；版本交由 Spring Boot BOM 管理。
- `application.yml` 只从环境变量读取 PostgreSQL 连接信息，不包含密码或其他密钥。
- 测试使用独立 H2 内存库，避免运行单元测试时依赖已启动的 Docker 服务或本机密钥。
- 本地 `.env` 由版本控制的生成脚本根据 `.env.example` 建立，且始终保持被 Git 忽略；脚本支持自定义输出路径，不会将其内容输出到终端或提交到版本库。
- Flyway 迁移目录即使暂时没有业务迁移也会随服务骨架一同建立；第一张业务表只能通过后续版本化迁移加入。

## 错误处理与验证

- Compose 因缺少 `.env` 无法解析必填变量时，先建立本地环境文件再启动，不使用示例弱密码直接运行。
- Maven 初始化或依赖下载失败时，保留失败输出并停止后续启动，不伪称项目已可运行。
- 验证顺序为：Compose 配置校验 → 基础设施健康状态 → Maven 测试 → Maven 打包 → 启动后访问 `/actuator/health`。

## 验收条件

1. `docker compose up -d` 后 PostgreSQL 与 MinIO 均为健康状态。
2. `mvn -f backend/pom.xml test` 通过，且健康检查测试得到 HTTP 200 与 `UP` 状态。
3. `mvn -f backend/pom.xml package` 成功产生可执行 Spring Boot JAR。
4. 以根目录 `.env` 中的连接配置启动服务后，`/actuator/health` 返回正常状态。
5. `git status` 不显示 `.env`、构建产物或 IDE 文件的新增改动。
