# AGENTS.md · 青春档案馆人机协作入口

> 本文件是仓库的人机入口文档，面向项目维护者、协作开发者和 AI 编程助手。进入本仓库后，先读本文件，再按任务范围阅读 `README.md` 与 `docs/` 下的基线文档。

## 1. 项目一眼看懂

**青春档案馆**（`youth-memory`）是面向大学毕业同学的小范围纪念与联系平台。核心闭环是：经过审核的同学自愿维护资料，并以城市级信息加入“蹭饭地图”；其他已验证同学可以按城市发现愿意联系的人，同时用户可随时关闭展示。

首发平台是响应式 H5。产品原则是最小可运行、成员可信、隐私默认保护、后续可扩展到小程序。

关键文档：

- 需求基线：[docs/requirements.md](docs/requirements.md)
- 架构与目录规范：[docs/architecture.md](docs/architecture.md)
- 数据库设计：[docs/database-design.md](docs/database-design.md)
- 前端 UI 技术体系：[docs/frontend.md](docs/frontend.md)
- 本地运行入口：[README.md](README.md)

## 2. 当前工程状态

请以本节作为接手时的现实状态，不要把未完成能力当成已上线能力。

### 2.1 前端

`frontend/` 已具备 H5 应用骨架和一批可交互页面：

- 已有页面：公开首页、登录/注册/审核中、仪表盘、蹭饭地图、城市成员、我的蹭饭资料、同学录、我的资料、编辑资料、系统设置，以及用户、邀请码、地图、媒体、审计五类后台治理页面。
- 认证、资料与联系方式、同学录、蹭饭地图、媒体访问和后台治理均通过 `frontend/src/api/` 调用真实 `/api/v1` 契约；认证状态与路由准入由 Pinia 和页面守卫协作处理。
- 蹭饭地图 API 失败时展示错误/重试状态；只有高德 SDK 加载失败时按产品要求保留城市列表正式视图，不以演示数据代替业务响应。
- 生产业务 API 不使用 `VITE_USE_MOCK`、演示响应或业务数据 fallback。公开首页是静态产品说明和示例展示，其中统计标注为“示例数据”，城市与地图点是静态示意且页面明确标注“非实时成员数据”，不读取真实成员；画廊只使用仓库内受控本地图片，不热链第三方图片。Playwright 视觉数据仅位于 `frontend/tests/visual/fixtures/api-routes.ts`，由测试路由拦截注入，不进入生产业务依赖或 H5 构建。
- 已有类型检查、Vitest 单测与覆盖率门禁、Playwright 视觉回归和 H5 构建；这些自动化门禁不等于真实浏览器到后端与基础设施的端到端验收。

### 2.2 后端

`backend/` 当前是 Spring Boot 3.5 + Java 21 基础服务：

- 已有应用入口、Maven 构建、SecurityConfig、统一 API/错误响应、JWT 与账号状态校验、Actuator 健康检查及模块测试。
- `auth`、`invite`、`user`、`foodmap`、`media`、`admin` 已按 Controller → Service → Repository 落地 P0 API，覆盖准入、资料与联系方式、同学录、地图、私有媒体和后台治理。
- 已配置 PostgreSQL、MyBatis-Plus、Flyway 与 MinIO；迁移覆盖用户、城市、地图资料、媒体、邀请码、审计和联系方式查看日志等 P0 数据结构。当前不存在 `memories` 表；P1 回忆墙启动时应通过新增 Flyway 迁移建表，并保持独立 `memory` / `memories` 模块边界。
- 代码和非容器自动化通过不代表真实 PostgreSQL、MinIO、SMTP 或 Compose 环境已完成联调，仍须以候选环境证据为准。

### 2.3 部署与运行

- 唯一的根目录 `docker-compose.yml` 默认启动 PostgreSQL + MinIO，`5432`、`9000`、`9001` 仅回环可达；这不代表服务对公网发布。
- 同一文件的 `--profile app` 会构建并启动 backend/frontend，`--profile dev` 启动 pgAdmin；`acceptance` profile 的 `minio-init`、Mailpit、backend、frontend 只由验收脚本使用。是否可交付必须由实际执行的 Compose 健康检查、空库迁移和真实业务链路证明，不能只根据配置文件存在推断。
- `.env.example` 只含占位符；本机可用 `deploy/scripts/prepare-local-env.sh` 生成真实 `.env`，真实 `.env` 不得提交。
- `backend/Dockerfile` 与 `frontend/Dockerfile` 已存在。
- `.cnb.yml` 已定义 CNB 开发环境和前后端 CI 检查。

## 3. 技术栈

| 层级 | 选型 |
|---|---|
| 前端 | uni-app + Vue 3 + TypeScript + Pinia + Vite + Wot Design Uni + uni-ui + UnoCSS + SCSS |
| 后端 | Spring Boot 3.5 + Java 21 + Maven（REST API，`/api/v1` 前缀） |
| 数据库 | PostgreSQL + Flyway 版本化迁移 |
| 对象存储 | MinIO（私有对象，短时预签名访问） |
| 地图 | 高德 JS API（H5 渲染经 `platform/map` 隔离，地址辅助经 `platform/location` 隔离） |
| 部署 | Docker / Docker Compose / CNB |

## 4. 仓库结构

```text
youth-memory/
├── backend/               # Spring Boot 服务、Flyway 迁移、后端测试
├── frontend/              # uni-app H5 客户端、页面、模块、组件、前端测试
├── deploy/                # Nginx / PostgreSQL / MinIO 运行配置与脚本
├── docs/                  # 产品、架构、数据库、前端规范、设计稿与计划
├── config/                # 项目辅助配置
├── docker-compose.yml     # 单机运行基线
├── README.md              # 人类开发者入口
└── AGENTS.md              # 人机协作入口
```

详细目录职责和依赖方向以 [docs/architecture.md](docs/architecture.md) 为准。

## 5. 模块边界

### 5.1 前端依赖方向

`pages → modules/components → api/platform/stores/types/utils`

- `pages/` 保持薄，只组装模块和处理页面生命周期。
- 业务状态、表单校验、用例编排优先放在 `modules/`。
- 通用展示沉淀到 `components/`，项目组件使用 `ym-*` 前缀。
- `platform/map` 只负责地图渲染，不决定成员可见性、城市聚合或联系方式展示。
- `platform/location` 只负责用户主动触发的一次性地址填充辅助，不替用户开启地图展示或绕过受控城市目录。
- `stores/` 只放跨页面状态，例如认证态和当前用户，不做业务数据缓存桶。
- `utils/` 只放无业务语义工具；业务规则留在对应模块内。

### 5.2 后端依赖方向

Controller → Service → Repository。

- Controller 只做 HTTP 输入输出、身份上下文和 DTO 映射，不直接访问 Repository。
- Service 承载事务、授权、隐私过滤和状态转换。
- Repository 只处理持久化查询。
- 业务模块不互相访问对方 Entity / Repository；跨模块协作只调用对方公开应用服务。
- `common` 只承载无业务语义的跨域能力。

## 6. 硬性约定

### 6.1 安全与隐私

1. 后端是唯一权限裁决者；前端隐藏按钮只做展示控制。
2. 登录邮箱永不外泄，只用于认证，不出现在同学录、地图或公开接口。
3. 令牌、密码、邀请码原文、邮箱验证码、完整联系方式、图片访问链接不得写入日志或异常响应。
4. MinIO 对象默认私有；前端不得持有 MinIO 管理密钥。
5. 文件访问必须由后端授权后返回有效期不超过 5 分钟的预签名 URL。
6. 真实密钥不进仓库；`.env`、令牌、密钥、真实成员数据不得提交。
7. 联系方式与登录邮箱分离，系统不得默认复制登录邮箱作为公开联系方式。

### 6.2 地图

- 业务层只依赖 `MapRenderer` 接口，地图渲染与业务可见性解耦。
- 城市目录由后端版本化提供，使用受控 `city_code`，不以城市中文名作主键。
- 地图 SDK 加载失败时必须回退城市列表。
- 位置采集精度（城市级 / 区级 / 精确标记点）与聚合策略的产品边界见 [docs/requirements.md](docs/requirements.md) 蹭饭地图章节；数据库字段见 [docs/database-design.md](docs/database-design.md)。

### 6.3 数据与演进

1. 所有数据库变更通过 Flyway 版本化迁移提交，禁止人工改生产库。
2. 项目规范要求业务主键使用 UUID；修改现有迁移或新增迁移前，先核对 [docs/database-design.md](docs/database-design.md) 与实际 SQL 是否一致。
3. 枚举由后端统一校验，前端类型与后端 DTO 在同一次变更中更新。
4. 新增业务能力先更新 `docs/requirements.md`；跨模块调整再更新 `docs/architecture.md`。
5. 仅当功能拥有独立路由、状态、服务或数据表时才新增业务模块。
6. P1 回忆墙开始时应新增独立 `memory` / `memories` 模块，不把职责塞进 `foodmap` 或 `user`。

## 7. 常用命令

### 7.1 环境变量

```bash
bash deploy/scripts/prepare-local-env.sh
```

脚本默认写入根目录 `.env`，使用 `POSTGRES_HOST=localhost` 和随机本地密钥，不再写入旧版 Compose 文件选择变量。已有 `.env` 使用 `--migrate-existing` 可无损移除旧 `COMPOSE_FILE`、补齐缺失的邀请码 Pepper 与联系方式加密变量并将权限收紧为 `600`；该模式不会轮换或输出已有密钥。需要完整重建时才使用 `--force`，并同步或重建本地数据库和 MinIO 凭据。

### 7.2 基础设施

使用 `prepare-local-env.sh` 生成 `.env` 后，唯一 Compose 文件默认启动 PostgreSQL / MinIO 并将其开发端口仅绑定到回环地址：

```bash
docker compose up -d
bash deploy/scripts/verify-local-infra.sh
```

### 7.3 本地开发工具

需要 pgAdmin 时启用同一 Compose 文件的 `dev` profile：

```bash
docker compose --profile dev up -d
bash deploy/scripts/verify-local-infra.sh
```

### 7.4 前端

```bash
cd frontend
pnpm install
pnpm dev:h5
pnpm test:run
pnpm type-check
pnpm build:h5
```

### 7.5 后端

```bash
mvn -f backend/pom.xml test
mvn -f backend/pom.xml package
```

本地运行后端：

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

## 8. 工作流程

1. 先读 `AGENTS.md`、`README.md` 和任务相关的 `docs/` 文档。
2. 用 `git status --short` 确认工作区状态，避免覆盖他人改动。
3. 先理解现有实现，再选择最小可运行方案。
4. 不做无关重构；必要的小幅重构要能解释其收益。
5. 后端保持 DTO 与 Entity 分离；前端保持 API 类型、模块状态和页面展示分层。
6. 所有后端 Java 生产代码的 public 类型、公开接口和关键业务方法必须添加规范 JavaDoc；类型注释统一包含 `@author LJD`。
7. 前端页面不得把调试信息、联调说明、mock/fallback 标识或“后端接通后...”这类工程说明写入用户可见界面；演示数据可存在于代码或测试中，但页面必须呈现最终产品效果。
8. 新增或修改业务行为时，同步更新需求、架构、数据库或前端规范中受影响的部分。
9. 提交前按影响范围运行验证：前端至少 `pnpm type-check` 和相关 `pnpm test:run`；后端至少 `mvn -f backend/pom.xml test`。
10. 不提交 `node_modules`、`dist`、`target`、`.env`、`.idea`、真实日志或本地缓存。

### 8.1 P0 收口与验收防错规则

以下规则来自 P0 前后端联调与候选验收中反复出现的问题；进入收口阶段后必须逐条遵守：

1. 用户可见的城市、人数、徽标、未读数、授权状态、模块状态和“已公开/已保存”等业务结论只能来自当前权威 API、持久化响应或本次真实草稿；静态展示必须明确标注为示例，不得用硬编码或视觉夹具冒充真实状态。
2. “页面存在”“接口已定义”“mock/视觉夹具通过”和“真实浏览器经前端代理调用候选后端成功”是四个不同结论。只有绑定候选 SHA 的浏览器到后端原始证据才能证明真实联通。
3. 蹭饭地图资料必须区分服务端已持久化状态、本地未保存草稿、本次候选选点、用户明确确认、展示关闭和治理隐藏；不得因清理临时视觉状态而把未保存候选显示成“已保存”，也不得把服务端旧坐标当成本次确认。非城市级位置文本须能通过受控城市与区县目录稳定回填。
4. P0 核心链路的无障碍检查必须覆盖完整操作序列，不只检查单个按钮。交互控件优先使用原生 `button`/`input`；键盘应能完成精度选择、选点、展示开关、隐私确认和保存；模态框须具备语义、入口焦点、Tab/Shift+Tab 焦点约束、Escape 关闭和触发器焦点恢复。普通文本对比度至少 4.5:1，焦点指示和 UI 图形至少 3:1。
5. 公开预览、模块标题和状态戳必须与当前表单及服务端状态共用同一套派生逻辑，禁止另写固定精度、固定城市、固定公开状态或固定就绪文案。
6. 源码字符串断言、工程文案扫描和静态正则只是补充防线，不能代替组件行为测试、真实 DOM 键盘测试、计算样式检查和浏览器级业务回归；扫描规则还必须测试误报和等价绕过。
7. 更新视觉快照前必须人工对比 expected、actual 和 diff，确认差异只来自已批准的产品变化；不得用批量更新快照掩盖布局、文案或隐私状态回归。
8. 子代理共享同一工作区。分派任务时要明确文件所有权，避免多个代理同时改同一文件；任一代理处于 RED 周期或仍在写文件时不得运行最终门禁。所有代理停止后必须由主代理重跑完整测试和覆盖率，不能拼接各代理的局部绿灯。
9. pnpm 11 使用共享 store 与 SQLite 索引；本项目的 `pnpm` 安装、构建、测试和视觉门禁应串行执行。出现 store 数据库不可写或锁冲突时先按环境故障处理并串行复验，不得直接归因于产品代码。
10. 正式验收只能针对干净工作树的完整候选 SHA。任何代码、测试、文档或快照提交都会产生新 SHA，并使旧 SHA 的构建、E2E、性能、恢复、安全和浏览器证据失效；不得把不同 SHA 或不同门禁的日志拼成一个发布结论。
11. 本地自动化通过不等于发布通过。远程 CNB、缺陷 ledger 与负责人签署、Chrome 桌面/Android Chrome/iOS Safari 实体三端未完成时，对应 `CQ-02`、`DQ-01`、`DQ-05`、`UX-01` 必须保持 `NOT_RUN`。

## 9. 文档维护规则

- `README.md` 面向新开发者，回答“这是什么、怎么跑、怎么验证、当前完成到哪”。
- `AGENTS.md` 面向人机协作，回答“怎么安全地改这个仓库”。
- `docs/requirements.md` 是产品与验收边界。
- `docs/architecture.md` 是目录和依赖边界。
- `docs/database-design.md` 是数据库结构变更前的对照基线。
- `docs/frontend.md` 是 H5 UI 技术和视觉规范。

文档必须描述当前事实。演示数据、mock、占位页和未实现后端接口要明确标注，不能写成已完成能力。

## 10. 提交信息

提交信息使用中文，格式为：

```text
类型(范围): 概括描述
```

常用类型：`feat`、`fix`、`build`、`chore`、`docs`、`test`、`ci`、`refactor`、`perf`。

示例：

```text
docs: 更新项目入口文档
feat(frontend): 增加蹭饭地图城市筛选
fix(backend): 修复健康检查配置
```
