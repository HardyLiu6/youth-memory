# 青春档案馆

> 把大学存档，把未来连起来。

青春档案馆（`youth-memory`）是面向大学毕业同学的小范围纪念与联系平台。它帮助经过审核的同学维护自愿公开的近况，并通过城市级“蹭饭地图”找到愿意联系的人。项目默认保护隐私：成员内容不对游客开放，登录邮箱不外泄，位置默认只做城市级展示；个人中心可由用户主动触发一次性定位来辅助填充地址。

首发平台是响应式 H5，前端采用 uni-app + Vue 3 + TypeScript，后端采用 Spring Boot 3.5 + Java 21，数据与私有媒体分别由 PostgreSQL 和 MinIO 承载。当前仓库已提供 P0 代码能力及候选验收工具，但工具和测试存在不代表当前 `HEAD` 已完成发布候选验收。

## 当前状态

| 范围 | 仓库当前具备的代码与入口 |
|---|---|
| 前端 H5 | 认证、成员主页、资料与联系方式、同学录、蹭饭地图、成员动态、私有媒体和后台治理通过 `/api/v1` 客户端接线；成员主页各区块独立处理加载、空、失败与重试，生产业务 API 失败时不回退演示业务数据。公开首页的统计、城市和地图点是已标注的静态示例，不读取真实成员数据 |
| 后端 P0 | `auth`、`invite`、`user`、`foodmap`、`activity`、`media`、`admin` 按 Controller → Service → Repository 实现，覆盖准入、资料、地图、受控成员动态、私有媒体与治理；Flyway 提供对应 P0 数据迁移 |
| 服务端名片 | V7 的 `user_card_styles` 让样式、展示开关和私有背景绑定跨设备一致；公开成员页分别读取用户详情与蹭饭资料，任何一侧失败不会使另一侧回退为演示数据 |
| 地图与隐私 | 地图渲染和一次性地址辅助分别经 `platform/map`、`platform/location` 隔离；地图 SDK 加载失败时保留城市列表，后端负责成员可见性和联系方式授权 |
| 自动化 | 前端提供类型检查、单元测试、覆盖率、H5 构建和 Playwright 视觉回归；后端提供 Maven 测试、Testcontainers 集成测试和覆盖率门禁。视觉回归的数据夹具只位于测试目录，不证明真实后端联通 |
| 候选验收入口 | 仓库提供隔离 Compose、五个真实 API E2E 覆盖域、性能、恢复、依赖安全和发布证据校验入口；每个最终候选仍须在同一完整 SHA、干净工作树上实际执行并留证 |

## 快速启动

以下命令均从仓库根目录执行。

### 前置条件

- Docker 与 Docker Compose
- Node.js 22.13+ 与 pnpm 11.15.1（前端本地开发，版本由 `frontend/package.json` 固定）
- JDK 21+ 与 Maven 3.9+（后端本地开发）

### 预览设计稿（可选）

仓库内的静态设计稿统一收录在 [`docs/design`](docs/design/index.html)。一键启动本地
预览并自动打开浏览器：

```bash
node deploy/scripts/preview-design.mjs
```

脚本默认只监听 `127.0.0.1:4173`，不会占用后端的 `8080` 端口；保持当前终端运行，
按 `Ctrl+C` 即可停止。
自定义设计稿目录、监听地址、端口或关闭自动打开行为时查看：

```bash
node deploy/scripts/preview-design.mjs --help
```

CNB 等需要端口转发的远程开发环境应显式扩大监听范围，并关闭本机浏览器启动：

```bash
node deploy/scripts/preview-design.mjs --host 0.0.0.0 --no-open
```

非回环监听会把设计稿服务暴露到对应网络边界，只能在受控开发环境中使用。

### 1. 生成本地环境变量

```bash
bash deploy/scripts/prepare-local-env.sh
```

脚本生成仅供本机使用且权限为 `600` 的根目录 `.env`；已有文件不会被默认覆盖。迁移或重建已有环境的参数见脚本帮助，真实 `.env` 不得提交。

### 2. 启动基础设施

```bash
docker compose up -d
bash deploy/scripts/verify-local-infra.sh
```

默认只启动 PostgreSQL 和 MinIO，开发端口仅绑定回环地址。

### 3. 导入本地调试账号（可选）

先按第 4 节刷新完整应用容器，或按第 2、6 节启动基础设施与本机后端，并等待 Flyway
完成迁移，然后执行：

```bash
bash deploy/scripts/seed-local-debug-data.sh
```

脚本幂等写入管理员、正常成员、隐私关闭、地图隐藏、待审核、被拒绝、被禁用和
已删除等本地测试场景，并为成员主页写入不含联系方式、留言或位置详情的确定性
受控动态；已存在的动态事件不会被重写或解除抑制。脚本不会清空已有数据。所有账号共用一份首次随机生成的密码，
本地邀请码与密码仅保存在权限为 `600` 且被 Git、Docker 忽略的
`.local/local-debug-accounts.env`。需要查看时在自己的终端执行
`cat .local/local-debug-accounts.env`，不要将内容复制到日志、截图或提交。

常用登录邮箱：

| 场景 | 邮箱 |
|---|---|
| 管理员 | `admin.debug@example.test` |
| 正常成员 | `linqing.debug@example.test` |
| 主动关闭公开资料 | `private.debug@example.test` |
| 地图资料被管理员隐藏 | `hiddenmap.debug@example.test` |
| 待审核 / 被拒绝 / 被禁用 | `pending.debug@example.test` / `rejected.debug@example.test` / `disabled.debug@example.test` |

固定数据 SQL 存档在
[`2026-07-29_seed_local_debug_accounts.sql`](deploy/postgres/dev-data/2026-07-29_seed_local_debug_accounts.sql)；
它是开发辅助脚本，不属于 Flyway，生产环境不得执行。自定义环境文件或凭据位置可查看：

```bash
bash deploy/scripts/seed-local-debug-data.sh --help
```

### 4. 一键刷新完整应用容器（按需）

拉取代码、切换分支、合并功能或修改前后端源码后，如需通过
`http://127.0.0.1:<FRONTEND_PORT>` 运行生产式容器，执行（样例环境默认端口为 `80`，
本机 `.env` 可自定义，例如 `18080`）：

```bash
bash deploy/scripts/refresh-local-app.sh
```

脚本会从**当前工作树**重新构建 backend、frontend，复用 Docker 构建缓存，启动完整
Compose 应用栈并等待 PostgreSQL、MinIO、backend、frontend 全部健康。应用镜像会记录
构建时的 Git 提交和 `clean` / `dirty` 工作树状态，启动后脚本还会核对容器标签，帮助识别
提交版本漂移；`up --build` 负责根据当前构建上下文和缓存失效规则刷新实际镜像内容。已有
`postgres_data`、`minio_data` 命名卷会保留；脚本不会清库，也不会执行 `docker compose down -v`。

较慢机器可延长健康等待时间；自定义环境文件或完整 Compose 文件时使用：

```bash
bash deploy/scripts/refresh-local-app.sh --wait-timeout 360
bash deploy/scripts/refresh-local-app.sh \
  --env-file .env.local \
  --compose-file docker-compose.yml
```

完整参数见：

```bash
bash deploy/scripts/refresh-local-app.sh --help
```

本地运行方式按场景选择：

| 场景 | 推荐入口 | 原因 |
|---|---|---|
| 高频开发、需要热更新 | `docker compose up -d`，再分别启动前后端开发服务 | 避免每次源码修改都重建生产式镜像 |
| 拉取、合并、切换分支后验证完整容器 | `bash deploy/scripts/refresh-local-app.sh` | 自动重建、等待健康并校验代码版本标签 |
| 只需要 PostgreSQL、MinIO | `docker compose up -d` | 不启动应用容器，资源占用更低 |
| 正式候选验收与证据留存 | [`acceptance-up.mjs`](deploy/scripts/acceptance-up.mjs) | 使用隔离 project、端口、卷、凭据和冻结候选上下文 |

`dirty` 标签只说明构建发生时仓库存在未提交改动，不是工作树内容指纹；它适合开发提示，
不能作为干净提交的发布候选证据。
脚本不会自动导入本地调试账号；需要调试数据时仍应单独执行第 3 节的种子脚本。

若 Docker Desktop 报错 `/forwards/expose returned unexpected status: 500`，且宿主机没有其他
进程占用 5432，可在根目录 `.env` 中改用其他宿主机端口后重新刷新：

```dotenv
POSTGRES_PORT=15432
```

该变量只改变宿主机访问 PostgreSQL 的端口；应用容器仍通过 Compose 内部网络连接
`postgres:5432`，`youth-memory_postgres_data` 命名卷及已有数据不会因此改变。

### 5. 启动前端开发服务

```bash
pnpm --dir frontend install
pnpm --dir frontend dev:h5
```

### 6. 启动后端服务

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

### Compose profile

唯一的 `docker-compose.yml` 按用途启用服务：

| 用途 | 入口 | 服务边界 |
|---|---|---|
| 默认基础设施 | `docker compose up -d` | PostgreSQL、MinIO |
| 完整应用 | `bash deploy/scripts/refresh-local-app.sh` | 默认基础设施、backend、frontend；重建后等待健康并核对当前代码版本 |
| 本地数据库管理 | `docker compose --profile dev up -d` | 默认基础设施、pgAdmin |
| 隔离候选验收 | 由 [`acceptance-up.mjs`](deploy/scripts/acceptance-up.mjs) 按[隔离验收环境](docs/隔离验收环境.md)启动 | PostgreSQL、MinIO、minio-init、Mailpit、backend、frontend |

`acceptance` profile 只供验收脚本管理，不手工复用日常开发 volume。

## 环境变量边界

变量样例见 [.env.example](.env.example)。关键约束：

- 根目录 `.env` 仅用于本地运行，必须被 Git 忽略；生产密钥由部署环境的安全密钥源注入，不复用样例或本地生成值。
- SMTP 凭据、管理员引导密码、JWT 密钥、邀请码 Pepper、联系方式加密密钥及 MinIO 管理凭据只存在于运行环境，不进入前端、日志、提交或发布证据。
- 本地 Compose 默认设置 `MANAGEMENT_HEALTH_MAIL_ENABLED=false`，避免未配置的外部 SMTP 阻断应用健康；生产接入并验证 SMTP 后可显式设为 `true`。
- `MINIO_ENDPOINT` 用于后端内部存取，`MINIO_PUBLIC_ENDPOINT` 只用于生成浏览器可达的短时 URL；容器生产部署必须显式设置真实外部入口，bucket 保持私有。
- 名片背景使用独立私有 bucket：`MEDIA_CARD_BACKGROUND_BUCKET`（默认 `youth-memory-card-background`）、`MEDIA_CARD_BACKGROUND_MAX_BYTES` 和 `MEDIA_CARD_BACKGROUND_MAX_PIXELS`；后端识别、净化并经授权签发最长 300 秒的访问链接。bucket、对象 key、MinIO 管理凭据和短链都不得进入前端持久化、日志或证据。Compose 的 `minio-init` 与 backend 共用这些变量，改名时必须同时检查 bucket 初始化。
- 高德 Web Key 必须配置域名/Referer 限制；Docker 与 Vite 共用根 `.env` 中的 `AMAP_ENABLED`、`AMAP_WEB_KEY` 和 `AMAP_SECURITY_CODE_FILE`。安全码只存在于该路径指向的只读文件，并仅由 Nginx/Vite 同源代理读取，不得进入客户端变量、运行时公开对象或日志；启用安全码代理时，既有 Cloud Studio 所需的 `0.0.0.0` / `allowedHosts: all` 开发服务必须置于受控访问边界。
- 令牌、密码、邀请码、验证码、登录邮箱、完整联系方式、对象键和预签名 URL 不得写入日志或验收证据。

本地 Vite 与生产式容器启用高德时，在根目录 `.env` 设置 `AMAP_ENABLED=true`、
`AMAP_WEB_KEY=<受域名限制的公开 Web Key>` 和
`AMAP_SECURITY_CODE_FILE=<宿主机只读安全码文件路径>`。Compose 只把安全码
文件挂载到 `/run/secrets/amap_security_code`；前端镜像在启动时生成不缓存的
公开 `/runtime-config.js`，Nginx 从 secret 文件生成同源 `/_AMapService`
代理配置。安全码不经过 Docker build args、镜像环境、前端 bundle 或公开运行时对象。
未启用时保持 `AMAP_ENABLED=false`，地图自动使用城市列表兜底。

从旧版 `frontend/.env.development.local` 迁移已有本机配置：

```bash
node deploy/scripts/configure-local-amap.mjs --remove-source
```

脚本原子更新根 `.env`，把安全码写入权限为 `600` 的
`.secrets/amap-security-code`，并且不会输出凭据。迁移后根 `.env.example` 是唯一
受版本控制的环境模板；Vite 只加载 `VITE_`、`API_PROXY_TARGET` 和 `AMAP_` 前缀，
数据库、JWT、MinIO 等服务端变量不会进入客户端环境。

仓库与产物边界可执行：

```bash
node deploy/scripts/scan-amap-secret-boundary.mjs
node deploy/scripts/scan-amap-secret-boundary.mjs \
  --secret-file /absolute/path/to/amap-security-code \
  --artifact frontend/dist/build/h5 \
  --image youth-memory-frontend
```

当前曾提交过的高德凭据必须在控制台撤销并轮换；代码扫描通过不能证明该外部动作已完成。

## 文档入口

### 产品

- [需求与 P0 验收场景](docs/requirements.md)

### 工程

- [人机协作入口](AGENTS.md)
- [架构与目录规范](docs/architecture.md)
- [数据库设计](docs/database-design.md)
- [前端 UI 技术体系](docs/frontend.md)
- [前端开发说明](frontend/README.md)
- [项目质量保证与验收标准](docs/项目质量保证与验收标准.md)

### 运行

- [隔离验收环境](docs/隔离验收环境.md)
- [P0 合成探测](docs/P0合成探测.md)
- [P0 性能基线](docs/P0性能基线.md)
- [P0 联合备份恢复与回滚](docs/P0联合备份恢复与回滚.md)
- [依赖与供应链安全](docs/依赖与供应链安全.md)

### 发布证据

- [发布证据目录与校验流程](docs/release-evidence/README.md)
- [发布候选证据模板](docs/release-evidence/发布候选证据模板.md)
- [P0 首发真实浏览器与真机验收清单](docs/release-evidence/P0首发真实浏览器与真机验收清单.md)

## 验证入口

代码级验证按变更范围执行：

```bash
# 前端
pnpm --dir frontend test:run
pnpm --dir frontend type-check
pnpm --dir frontend build:h5
pnpm --dir frontend exec playwright install chromium # 首次运行视觉回归时需要
pnpm --dir frontend test:visual

# 后端
mvn -f backend/pom.xml test
mvn -f backend/pom.xml test -Pcoverage-check
mvn -f backend/pom.xml package

# 基础设施
docker compose ps
bash deploy/scripts/verify-local-infra.sh
```

需要业务数据的视觉回归使用 `frontend/tests/visual/fixtures/api-routes.ts` 测试路由夹具，不启动真实后端；成员主页视觉通过只证明夹具下的布局与交互，不证明资料、地图、同城成员或动态接口已经真实联通。真实 API E2E 套件覆盖准入、资料与同学录、地图、媒体、后台治理/会话失效五个域；正式执行入口和安全边界见[隔离验收环境](docs/隔离验收环境.md)，完整业务判定以[需求 §13.2](docs/requirements.md#132-p0-验收场景)为准。

专项 acceptance、性能、恢复、供应链和发布证据分别按上方运行手册执行。入口存在或历史结果均不能证明当前候选通过；正式结果必须绑定同一完整 SHA、干净工作树及门禁专属原始证据。

## 已知后续工作

- 在最终干净候选上执行 Testcontainers、Compose 空库迁移、健康检查、镜像构建和五个真实 API E2E 覆盖域，并把结果逐项映射到需求 §13.2。
- 按同一候选 SHA 补齐性能、恢复、依赖安全、真实浏览器/真机和发布/回滚证据；未执行项目保持 `NOT_RUN`。
- P1 回忆墙尚未实现；启动时新增独立 `memory` / `memories` 模块和 Flyway 迁移，不并入现有用户或地图模块。
