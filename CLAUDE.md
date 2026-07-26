# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## 项目概览

青春档案馆（youth-memory）：面向大学毕业同学的小范围纪念与联系平台，核心功能是审核制成员准入、个人资料、城市级"蹭饭地图"和同学录。首发响应式 H5，隐私默认保护。

仓库为前后端 monorepo：`frontend/`（uni-app + Vue 3 + TypeScript + Pinia + Vite + Wot Design Uni + UnoCSS）、`backend/`（Spring Boot 3.5 + Java 21 + Maven + MyBatis-Plus，REST API 前缀 `/api/v1`）、PostgreSQL + Flyway、MinIO 对象存储、高德地图 JS API。文档与提交信息均使用中文。

**当前分支（`feat/p0-frontend-integration`）状态**：P0 前后端真实联调收口阶段。前端认证、资料、同学录、地图、媒体和后台治理均已通过 `frontend/src/api/` 调用真实 `/api/v1` 契约；生产业务 API 不使用 `VITE_USE_MOCK`、演示响应或业务数据 fallback（地图 API 失败展示错误/重试状态）。Playwright 视觉数据仅存在于 `frontend/tests/visual/fixtures/api-routes.ts`，由测试路由拦截注入，不进入生产构建。本分支 AGENTS.md 已同步现状，其 §8.1「P0 收口与验收防错规则」是收口阶段的硬约束，改动前必读。

## 常用命令

### 前端（在 `frontend/` 下执行，pnpm / Node 22.13+）

```bash
pnpm install
pnpm dev:h5                          # 开发服务器
pnpm type-check                      # vue-tsc + tsc -p tsconfig.visual.json
pnpm test:run                        # Vitest 全量单测
pnpm test:run src/api/auth.spec.ts   # 运行单个测试文件
pnpm test:coverage                   # 覆盖率
pnpm build:h5
pnpm exec playwright install chromium  # 首次视觉/E2E 前
pnpm test:visual                     # Playwright 视觉回归（tests/visual/）
pnpm test:visual:update              # 更新视觉快照（见下方快照规则）
pnpm test:e2e                        # 真实 E2E（tests/e2e/real-*.spec.ts，playwright.e2e.config.ts，需候选后端环境）
pnpm test:release:smoke              # 发布冒烟，支持 --base-url / --api-target / --project，证据绑定候选 SHA
```

单测文件为 `src/**/*.spec.ts`，与被测代码同目录；vitest 配置独立于 uni-app 构建（jsdom + `@` 别名指向 `src/`）。本项目的 pnpm 安装、构建、测试和视觉门禁应**串行执行**，store 锁冲突先按环境故障处理。

### 后端（JDK 21 / Maven 3.9+；全量测试含 Testcontainers，需本机 Docker）

```bash
mvn -f backend/pom.xml test
mvn -f backend/pom.xml test -Dtest=SomeTest        # 运行单个测试类
mvn -f backend/pom.xml test -Pcoverage-check       # JaCoCo 门禁：核心业务包 LINE/BRANCH ≥ 90%
mvn -f backend/pom.xml package
```

本地运行后端（依赖根目录 `.env`）：

```bash
set -a; source .env; set +a
mvn -f backend/pom.xml spring-boot:run
curl -fsS http://localhost:8080/actuator/health    # 期望 "status":"UP"
```

### 基础设施

```bash
bash deploy/scripts/prepare-local-env.sh   # 生成本机 .env（已存在则拒绝，--force 重建）
docker compose up -d                       # PostgreSQL + MinIO（.env 中 COMPOSE_FILE 已含 dev 覆盖）
bash deploy/scripts/verify-local-infra.sh
docker compose --profile app up -d --build # 附带构建 backend/frontend 镜像
```

## 架构与模块边界

### 前端依赖方向：`pages → modules/components → api/platform/stores/types/utils`

- `pages/` 保持薄，只组装模块、处理页面生命周期；业务状态、表单校验、用例编排放 `modules/`（admin / auth / classmates / food-map / profile / settings）。
- 项目组件用 `ym-*` 前缀放 `components/`。
- `platform/map` 只负责地图渲染（业务层只依赖 `MapRenderer` 接口），不决定成员可见性、城市聚合或联系方式展示；SDK 加载失败必须回退城市列表正式视图。
- `platform/location` 只负责用户主动触发的一次性地址填充辅助。
- `stores/` 只放跨页面状态（认证态、当前用户），不做业务数据缓存。

### 后端：`com.youthmemory` 下 `common` / `config` / `modules`

- 业务模块：`auth`、`invite`、`user`、`foodmap`、`media`、`admin`；各模块内 Controller → Service → Repository。
- Controller 只做 HTTP 输入输出、身份上下文、DTO 映射，不直接访问 Repository；Service 承载事务、授权、隐私过滤；DTO 与 Entity 分离。
- 模块间不互相访问对方 Entity / Repository，跨模块只调用对方公开应用服务；`common` 只放无业务语义的跨域能力。
- P1 回忆墙功能启动时新建独立 `memory` 模块和 Flyway 迁移（当前无 `memories` 表），不塞进 `foodmap` 或 `user`。

### 数据库

- 所有变更通过 Flyway 版本化迁移（`backend/src/main/resources/db/migration/`）提交；业务主键使用 UUID。
- 改动迁移前先对照 [docs/database-design.md](docs/database-design.md)。
- 城市目录由后端版本化提供，使用受控 `city_code`，不以城市中文名作主键。

## 硬性约定

- 后端是唯一权限裁决者，前端隐藏按钮只是展示控制。
- 登录邮箱永不外泄：只用于认证，不出现在同学录、地图或任何公开接口；系统不得默认复制登录邮箱作为公开联系方式。
- 令牌、密码、邀请码原文、邮箱验证码、完整联系方式、图片访问链接不得写入日志或异常响应。
- MinIO 对象默认私有；文件访问必须由后端授权后返回有效期 ≤ 5 分钟的预签名 URL；前端不得持有 MinIO 管理密钥。
- `.env`、真实密钥、真实成员数据不得提交。
- 枚举由后端统一校验；前端 API 类型与后端 DTO 必须在同一次变更中同步更新。
- 后端 Java 生产代码的 public 类型、公开接口和关键业务方法必须有规范 JavaDoc，类型注释统一含 `@author LJD`。
- 前端页面不得把调试信息、mock/fallback 标识或"后端接通后…"等工程说明写进用户可见界面。
- 新增或修改业务行为时同步更新受影响文档：需求先改 `docs/requirements.md`，跨模块调整再改 `docs/architecture.md`；文档只描述当前事实。

## P0 收口阶段关键规则（完整清单见 AGENTS.md §8.1）

- 用户可见的业务结论（城市、人数、徽标、授权状态、"已公开/已保存"等）只能来自权威 API、持久化响应或本次真实草稿；静态展示必须明确标注为示例，不得用硬编码或视觉夹具冒充真实状态。
- "页面存在"、"接口已定义"、"mock/视觉夹具通过"、"真实浏览器调通候选后端"是四个不同结论，只有绑定候选 SHA 的浏览器到后端原始证据才能证明真实联通。
- 蹭饭地图资料必须区分服务端已持久化、本地未保存草稿、本次候选选点、用户明确确认、展示关闭和治理隐藏等状态，不得混淆。
- 公开预览、模块标题和状态戳必须与当前表单及服务端状态共用同一套派生逻辑，禁止另写固定文案。
- 更新视觉快照（`test:visual:update`）前必须人工对比 expected / actual / diff，确认差异只来自已批准的产品变化。
- P0 核心链路无障碍检查覆盖完整操作序列：原生控件优先、键盘可完成全部操作、模态框焦点约束与恢复、文本对比度 ≥ 4.5:1、焦点指示 ≥ 3:1。
- 正式验收只针对干净工作树的完整候选 SHA；任何提交都会使旧 SHA 的证据失效，不得拼接不同 SHA 的日志。
- 验收证据与缺陷登记位于 [docs/release-evidence/](docs/release-evidence/)。

## 提交信息

中文，格式 `类型(范围): 概括描述`，如 `feat(frontend): 增加蹭饭地图城市筛选`。常用类型：feat、fix、build、chore、docs、test、ci、refactor、perf。提交前按影响范围验证：前端至少 `pnpm type-check` + 相关 `pnpm test:run`；后端至少 `mvn -f backend/pom.xml test`。

## 关键文档

- [AGENTS.md](AGENTS.md) — 人机协作入口（本分支已同步现状，§8.1 为收口硬约束）
- [docs/requirements.md](docs/requirements.md) — 需求与验收边界
- [docs/architecture.md](docs/architecture.md) — 目录与依赖边界
- [docs/database-design.md](docs/database-design.md) — 数据库变更前的对照基线
- [docs/frontend.md](docs/frontend.md) — H5 UI 技术与视觉规范
- [docs/项目质量保证与验收标准.md](docs/项目质量保证与验收标准.md) — 质量门禁与验收标准
- [docs/release-evidence/](docs/release-evidence/) — 候选缺陷审计清单、真机验收清单、证据模板
