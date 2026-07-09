# 青春档案馆

> 把大学存档，把未来连起来。

青春档案馆（`youth-memory`）是面向大学毕业同学的小范围纪念与联系平台。它帮助经过审核的同学维护自愿公开的近况，并通过城市级“蹭饭地图”找到愿意联系的人。项目默认保护隐私：成员内容不对游客开放，登录邮箱不外泄，位置默认只做城市级展示；个人中心可由用户主动触发一次性定位来辅助填充地址。

首发平台是响应式 H5。当前仓库处于 MVP 开发阶段：前端已有可交互页面和 mock/兜底演示，后端已完成基础服务、数据库迁移、健康检查和 JWT 登录骨架，业务 API 仍需继续实现。

## 当前状态

| 模块 | 状态 |
|---|---|
| 前端 H5 | 已有首页、认证页、蹭饭地图、同学录、个人资料、系统设置、后台入口等页面；Vitest 单测已覆盖 API、模块、组件与样式基础规则 |
| 认证 | 后端已支持 `/api/v1/auth/login` 与 `/api/v1/auth/me` 的 JWT 登录闭环；前端 `use-auth` 当前仍为 mock 流程，真实注册、审核接口待后端实现 |
| 蹭饭地图 | 前端已支持地图/列表视图、区域下钻、筛选、我的蹭饭资料和一次性定位辅助填地址；API 失败或 `VITE_USE_MOCK=true` 时回退演示数据 |
| 同学录 / 个人资料 / 系统设置 | 同学录与个人资料前端已按真实 API 形态编排；系统设置已按设计稿实现本地开关、保存和页面跳转；后端业务接口未实现时仅展示错误、空状态或本地草稿 |
| 后端 | Spring Boot 3.5 骨架、MyBatis-Plus 基础配置与用户持久化模板、Flyway、SecurityConfig、JWT 登录、统一 API/错误响应、Actuator 健康检查和集成测试已就绪 |
| 数据库 | `V1__init_schema.sql` 已包含用户、城市、蹭饭地图、媒体、邀请码、审计等基础表结构草案 |
| 容器化 | PostgreSQL、MinIO、backend、frontend 的 Compose 编排和 Dockerfile 已存在 |

## 仓库结构

```text
youth-memory/
├── backend/               # Spring Boot 服务、Flyway 迁移、后端测试
├── frontend/              # uni-app + Vue 3 + TypeScript H5 客户端
├── deploy/                # Nginx / PostgreSQL / MinIO 配置与运维脚本
├── docs/                  # 产品、架构、数据库、前端规范与设计稿
├── config/                # 辅助配置
├── docker-compose.yml     # 单机运行基线
├── docker-compose.dev.yml # 本地开发覆盖
├── AGENTS.md              # 人机协作入口
└── README.md              # 项目入口
```

详细目录职责与模块边界见 [docs/architecture.md](docs/architecture.md)。AI 助手或协作开发者请先阅读 [AGENTS.md](AGENTS.md)。

## 技术栈

| 层级 | 选型 |
|---|---|
| 前端 | uni-app + Vue 3 + TypeScript + Pinia + Vite + Wot Design Uni + uni-ui + UnoCSS + SCSS |
| 后端 | Spring Boot 3.5 + Java 21 + Maven（REST API，`/api/v1` 前缀） |
| 数据库 | PostgreSQL + Flyway |
| 对象存储 | MinIO（私有头像、回忆图片、站点资源） |
| 地图 | 高德地图 JavaScript API（H5 渲染经 `platform/map` 隔离，地址辅助经 `platform/location` 隔离） |
| 部署 | Docker / Docker Compose / CNB |

## 前置条件

- Docker 与 Docker Compose
- Node.js 20+ 与 pnpm 10（前端本地开发）
- JDK 21+ 与 Maven 3.9+（后端本地开发）

## 快速启动

### 1. 生成本地环境变量

推荐使用脚本生成仅本机使用的 `.env`：

```bash
bash deploy/scripts/prepare-local-env.sh
```

生成的 `.env` 会写入 `COMPOSE_FILE=docker-compose.yml:docker-compose.dev.yml`，让本地 `docker compose` 命令默认加载开发覆盖并暴露 PostgreSQL 端口。

如果 `.env` 已存在，脚本会拒绝覆盖。确需重建时：

```bash
bash deploy/scripts/prepare-local-env.sh --force
```

重建后需要同步或重建本地 PostgreSQL / MinIO 凭据。真实 `.env` 不得提交。

### 2. 启动基础设施

使用 `prepare-local-env.sh` 生成 `.env` 后，默认会加载本地开发覆盖配置并暴露 PostgreSQL / MinIO 开发端口：

```bash
docker compose up -d
bash deploy/scripts/verify-local-infra.sh
```

如果还需要 pgAdmin，启用 `dev` profile：

```bash
docker compose --profile dev up -d
bash deploy/scripts/verify-local-infra.sh
```

如果刚修改过 PostgreSQL 用户名或密码，先同步本地持久卷中的数据库角色：

```bash
bash deploy/scripts/sync-postgres-credentials.sh
```

### 3. 启动前端开发服务

```bash
cd frontend
pnpm install
pnpm dev:h5
```

常用前端验证：

```bash
pnpm test:run
pnpm type-check
pnpm build:h5
pnpm test:visual
```

地图演示可通过环境变量启用 mock 数据：

```bash
VITE_USE_MOCK=true pnpm dev:h5
```

前端说明见 [frontend/README.md](frontend/README.md)，UI 规范见 [docs/frontend.md](docs/frontend.md)。

### 4. 启动后端服务

后端测试不依赖 Docker，使用测试配置运行：

```bash
mvn -f backend/pom.xml test
```

本地连接 PostgreSQL 运行：

```bash
set -a
source .env
set +a
mvn -f backend/pom.xml spring-boot:run
```

健康检查：

```bash
curl -fsS http://localhost:8080/actuator/health
```

预期返回 JSON 中的 `"status":"UP"`。

### 5. 容器方式启动应用

构建并启动 PostgreSQL、MinIO、后端和前端：

```bash
docker compose --profile app up -d --build
```

注意：该命令可验证镜像构建、容器编排和静态 H5 入口；当前后端业务 API 尚未完整实现，业务闭环不能视为已完成。

## 环境变量

变量样例见 [.env.example](.env.example)。关键约束：

- `.env` 必须被 Git 忽略，不得包含在提交中。
- `deploy/scripts/prepare-local-env.sh` 会为本地开发生成 `INVITE_CODE_PEPPER`；生产环境必须从密钥管理器或等价的安全密钥源注入，不得复用样例值或提交到仓库。
- 邮箱验证码发送使用 Spring Boot Mail，需要在运行环境提供 `SPRING_MAIL_HOST`、`SPRING_MAIL_PORT`、`SPRING_MAIL_USERNAME`、`SPRING_MAIL_PASSWORD`、`SPRING_MAIL_PROPERTIES_MAIL_SMTP_AUTH`、`SPRING_MAIL_PROPERTIES_MAIL_SMTP_STARTTLS_ENABLE` 和 `APP_ADMISSION_EMAIL_FROM`；SMTP 凭据属于 runtime-only secrets，本地 `.env` 生成脚本不会生成真实 SMTP 配置。
- 本地默认引导管理员为 `admin@example.com` / `admin123456`；`ADMIN_BOOTSTRAP_PASSWORD` 仅首次初始化管理员使用，创建后应从运行环境移除或关闭 `ADMIN_BOOTSTRAP_ENABLED`。
- `VITE_AMAP_WEB_KEY` 需在高德后台配置域名/Referer 限制；H5 地图渲染和用户主动定位辅助都会使用它。
- `VITE_AMAP_SECURITY_CODE` 如用于开发环境，不得写入仓库；生产优先使用 `VITE_AMAP_SERVICE_HOST` 代理方式。
- 令牌、密码、邀请码、联系方式、图片访问链接不得进入日志。

## 文档入口

- [人机协作入口](AGENTS.md)
- [需求文档](docs/requirements.md)
- [宏观架构与目录规范](docs/architecture.md)
- [数据库设计书](docs/database-design.md)
- [前端 UI 技术体系](docs/frontend.md)
- [前端说明](frontend/README.md)

## 开发约定

- 权限裁决在后端，前端隐藏按钮仅做展示控制。
- 登录邮箱只用于认证，不能出现在同学录、地图或公开接口。
- 所有数据库变更通过 Flyway 版本化迁移提交。
- 前后端 DTO / API 类型需要在同一次变更中保持一致。
- 新增业务模块要同时包含实现、测试和必要文档更新，不长期保留空目录或假完成页面。
- 提交信息使用中文，格式为 `类型(范围): 概括描述`。

## 验证清单

按变更范围选择验证命令：

```bash
# 前端
cd frontend
pnpm test:run
pnpm type-check
pnpm build:h5
pnpm exec playwright install chromium # 首次运行视觉回归时需要
pnpm test:visual

# 后端
mvn -f backend/pom.xml test
mvn -f backend/pom.xml package

# 基础设施
docker compose ps
bash deploy/scripts/verify-local-infra.sh
```

文档变更至少检查 Markdown 链接、命令是否与脚本/package 配置一致，并用 `git diff --check` 排查空白问题。

## 已知后续工作

- 实现后端 auth、user、foodmap、media、admin 业务模块和 `/api/v1` 接口。
- 对齐 `docs/database-design.md` 与现有 `V1__init_schema.sql` 中的主键、枚举和 P1 预留表策略。
- 将前端认证 mock 替换为真实 API，并补齐路由守卫。
- 完成同学录、个人资料、蹭饭地图与后端接口联调。
- 在后端媒体授权完成后接入头像、图片上传和短时访问链接。
