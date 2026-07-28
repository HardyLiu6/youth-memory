# 青春档案馆

> 把大学存档，把未来连起来。

青春档案馆（`youth-memory`）是面向大学毕业同学的小范围纪念与联系平台。它帮助经过审核的同学维护自愿公开的近况，并通过城市级“蹭饭地图”找到愿意联系的人。项目默认保护隐私：成员内容不对游客开放，登录邮箱不外泄，位置默认只做城市级展示；个人中心可由用户主动触发一次性定位来辅助填充地址。

首发平台是响应式 H5。当前仓库处于 P0 发布候选准备阶段：前端认证、资料、同学录、蹭饭地图、媒体和后台治理已按真实 `/api/v1` 契约接线，后端 P0 业务 API 已按模块落地；这些生产业务请求不使用演示响应，也不在 API 失败时回退演示业务数据。五条独立真实浏览器 E2E 已贯通 Spring Boot、PostgreSQL、MinIO 与 Mailpit，覆盖准入、资料与同学录、地图、媒体以及后台治理/会话失效闭环。公开首页仍是静态产品说明与示例展示，其中统计标注为“示例数据”，城市和地图点明确标注为非实时静态示意，画廊只使用仓库内受控图片，均不属于成员业务数据。代码级自动化门禁与真实运行验收是两层证据；在 Compose/Testcontainers、13 项 P0 场景逐项映射、性能和恢复证据全部完成前，不能宣称 MVP 可交付或已上线。

## 当前状态

| 模块 | 状态 |
|---|---|
| 前端 H5 | 公开首页为静态产品说明和示例展示，城市分布具有非实时标识、图片来自仓库内受控资源且不读取成员数据；认证、资料、同学录、地图业务操作、媒体和五类后台治理的服务端动作已接入真实 API 客户端，失败时呈现错误/重试，不用测试数据替代生产响应 |
| 认证与准入 | 前后端已对接邀请码、邮箱验证码注册、登录、当前账号状态、重审与路由准入；真实浏览器 E2E 已通过 Mailpit 验证 SMTP 验证码、待审核隔离、管理员审核、邀请码停用、账号停用和既有 JWT 即时失效 |
| 蹭饭地图 | 前后端已对接城市目录、聚合、分页成员、筛选、我的地图资料和关闭展示；高德 SDK 失败时保留正式城市列表视图，业务 API 失败不回退演示数据 |
| 同学录 / 个人资料 / 系统设置 | 同学录、资料、头像、联系方式查看与可见性、删除请求已接入 API；外观与减少动效属于本地设备偏好，不作为服务端业务完成证据 |
| 媒体 / 后台治理 | 私有媒体上传与短时访问、成员/邀请码/地图/媒体/审计五类后台查询和治理操作均已在 H5 接线；真实 E2E 已验证 MinIO 私有对象/短时授权，以及普通成员后台 403、四类脱敏审计和禁用账号会话清理 |
| 后端 P0 | 已实现 `auth`、`invite`、`user`、`foodmap`、`media`、`admin` 模块，包括成员审核与启停、城市和地图治理、邀请码治理、共享审计以及媒体上传、短时授权和临时对象清理 |
| 数据库 | Flyway 迁移已覆盖用户、城市、蹭饭地图、媒体、邀请码、审计等 P0 数据结构 |
| 测试数据边界 | 需要业务数据的视觉回归通过 `frontend/tests/visual/fixtures/api-routes.ts` 注入确定性 API 响应；夹具只在 Playwright 测试目录，不进入生产业务依赖或 H5 构建。公开首页视觉回归直接验证静态示例边界、本地图片请求和双视口布局，不把示例展示当作 API 响应或真实成员数据 |
| 容器化 | PostgreSQL、MinIO、backend、frontend 的 Compose 编排和 Dockerfile 已存在；配置存在不等于本次候选已真实启动或验收 |

## 仓库结构

```text
youth-memory/
├── backend/               # Spring Boot 服务、Flyway 迁移、后端测试
├── frontend/              # uni-app + Vue 3 + TypeScript H5 客户端
├── deploy/                # Nginx / PostgreSQL / MinIO 配置与运维脚本
├── docs/                  # 产品、架构、数据库、前端规范与设计稿
├── config/                # 辅助配置
├── docker-compose.yml     # 单机运行基线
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
- Node.js 22.13+ 与 pnpm 11.15.1（前端本地开发，版本由 `frontend/package.json` 固定）
- JDK 21+ 与 Maven 3.9+（后端本地开发）

## 快速启动

### 1. 生成本地环境变量

推荐使用脚本生成仅本机使用的 `.env`：

```bash
bash deploy/scripts/prepare-local-env.sh
```

新生成的 `.env` 使用 `POSTGRES_HOST=localhost`，并为本地开发生成随机密钥；不再写入旧版 Compose 文件选择变量。已有 `.env` 可使用无损迁移模式：它只移除旧 `COMPOSE_FILE`、补齐缺失的邀请码 Pepper 与联系方式加密变量并将权限收紧为 `600`，不会轮换或输出已有密钥：

```bash
bash deploy/scripts/prepare-local-env.sh --migrate-existing
```

不带迁移参数时脚本仍会拒绝覆盖已有文件。确需完整重建并重新生成全部本地密钥时：

```bash
bash deploy/scripts/prepare-local-env.sh --force
```

重建后需要同步或重建本地 PostgreSQL / MinIO 凭据。真实 `.env` 不得提交。

### 2. 启动基础设施

使用 `prepare-local-env.sh` 生成 `.env` 后，唯一的 `docker-compose.yml` 默认启动 PostgreSQL 和 MinIO。`5432`、`9000`、`9001` 仅绑定至回环地址，供本机开发访问，不代表对公网发布：

```bash
docker compose up -d
bash deploy/scripts/verify-local-infra.sh
```

如果还需要 pgAdmin，启用同一文件的 `dev` profile：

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

`pnpm test:visual` 使用 Playwright API 路由夹具固定截图数据，只验证前端视觉与交互；它不启动 Spring Boot，也不能替代真实 API E2E。

前端说明见 [frontend/README.md](frontend/README.md)，UI 规范见 [docs/frontend.md](docs/frontend.md)。

### 4. 启动后端服务

后端全量测试包含 Testcontainers 集成测试，需要本机 Docker 可用：

```bash
mvn -f backend/pom.xml test
mvn -f backend/pom.xml test -Pcoverage-check
```

覆盖率门禁统计核心业务包，要求 LINE 和 BRANCH 均不低于 90%；报告生成在 `backend/target/site/jacoco/`。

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

注意：只有实际执行该命令并保留健康检查、迁移、API 和浏览器证据，才能证明对应候选环境可运行。代码已接线不等于真实链路已完成；仍需执行 P0 端到端、性能和恢复验收。

### 6. 隔离候选环境

空库、空对象存储和全应用 Compose 验收仍不复用开发 volume，但只使用候选提交经 `git archive` 导出的运行上下文内的唯一 `docker-compose.yml`：

```bash
node deploy/scripts/acceptance-up.mjs --run-id rc1
node deploy/scripts/acceptance-verify.mjs --state /absolute/path/to/state.json
node deploy/scripts/acceptance-down.mjs --state /absolute/path/to/state.json
```

启动和验证要求 Docker Compose `2.24.4+`、候选已提交且工作树完全干净；成功环境会保持运行，直至执行 `acceptance-down.mjs`。具体隔离、安全和证据边界见 [隔离验收环境](docs/隔离验收环境.md)。

## 环境变量

变量样例见 [.env.example](.env.example)。关键约束：

- `.env` 必须被 Git 忽略，不得包含在提交中。
- `deploy/scripts/prepare-local-env.sh` 会为本地开发生成 `INVITE_CODE_PEPPER`；生产环境必须从密钥管理器或等价的安全密钥源注入，不得复用样例值或提交到仓库。
- 邮箱验证码发送使用 Spring Boot Mail，需要在运行环境提供 `SPRING_MAIL_HOST`、`SPRING_MAIL_PORT`、`SPRING_MAIL_USERNAME`、`SPRING_MAIL_PASSWORD`、`SPRING_MAIL_PROPERTIES_MAIL_SMTP_AUTH`、`SPRING_MAIL_PROPERTIES_MAIL_SMTP_STARTTLS_ENABLE` 和 `APP_ADMISSION_EMAIL_FROM`；SMTP 凭据属于 runtime-only secrets，本地 `.env` 生成脚本不会生成真实 SMTP 配置。
- 媒体 bucket、上传上限、像素上限、短时 URL 有效期和临时对象清理参数均通过 `MEDIA_*` 变量配置；`MINIO_ENDPOINT` 用于后端内部存取，`MINIO_PUBLIC_ENDPOINT` 仅用于生成浏览器可达的预签名 URL，未配置时兼容回退内部端点。`MINIO_REGION` 默认为 MinIO 兼容的 `us-east-1`，预签名客户端通过该受控 region 本地完成签名，不向公开端点探测 Bucket region。容器部署必须显式设置真实外部媒体入口，MinIO bucket 保持私有。
- 管理员引导默认关闭，`.env.example` 与 Compose 的默认空密码不会创建管理员。`deploy/scripts/prepare-local-env.sh` 会为本地开发写入随机管理员密码并显式开启引导；请仅从权限为 `600` 的本地 `.env` 获取该密码，不要写入日志或提交到仓库。首次创建管理员后，应关闭 `ADMIN_BOOTSTRAP_ENABLED`，并移除 `ADMIN_BOOTSTRAP_PASSWORD`。
- `VITE_AMAP_WEB_KEY` 需在高德后台配置域名/Referer 限制；H5 地图渲染和用户主动定位辅助都会使用它。
- `VITE_AMAP_SECURITY_CODE` 如用于开发环境，不得写入仓库；生产优先使用 `VITE_AMAP_SERVICE_HOST` 代理方式。
- 令牌、密码、邀请码、联系方式、图片访问链接不得进入日志。

## 文档入口

- [人机协作入口](AGENTS.md)
- [需求文档](docs/requirements.md)
- [宏观架构与目录规范](docs/architecture.md)
- [数据库设计书](docs/database-design.md)
- [前端 UI 技术体系](docs/frontend.md)
- [项目质量保证与验收标准](docs/项目质量保证与验收标准.md)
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
mvn -f backend/pom.xml test -Pcoverage-check
mvn -f backend/pom.xml package

# 基础设施
docker compose ps
bash deploy/scripts/verify-local-infra.sh
```

文档变更至少检查 Markdown 链接、命令是否与脚本/package 配置一致，并用 `git diff --check` 排查空白问题。

## 已知后续工作

- 在 Docker 可用的候选环境执行 Testcontainers、Compose 空库迁移、PostgreSQL/MinIO 健康检查与应用镜像验证。
- 在每个发布候选上执行并归档五条真实浏览器 E2E，继续把结果逐项映射到 `requirements.md` §13.2，而不是把“已接线”或历史通过记录当作当前候选证据。
- 对 `docs/requirements.md` §13.2 的 13 项场景逐项留证，并补齐性能基线、备份恢复、依赖风险和发布/回滚证据。
