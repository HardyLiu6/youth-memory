# AGENTS.md

> 本文件是面向 AI 编程助手的项目级工作指引。在为本仓库编写或修改代码前，请先阅读本文件与 `docs/` 下的规范文档。

## 项目概述

**青春档案馆**（`youth-memory`）：面向大学毕业同学的轻量级纪念与联系平台。核心闭环是经过审核的同学自愿以城市级信息加入"蹭饭地图"，其他已验证同学据此建立联系，并可随时撤回展示。首发平台为响应式 H5。

- 需求基线：`docs/requirements.md`
- 架构与目录规范：`docs/architecture.md`

## 技术栈

| 层级 | 选型 |
|---|---|
| 前端 | uni-app + Vue 3 + TypeScript + Pinia + Vite + SCSS |
| 后端 | Spring Boot（REST API，`/api/v1` 前缀） |
| 数据库 | PostgreSQL（版本化迁移） |
| 对象存储 | MinIO（私有对象，短时预签名访问） |
| 地图 | 高德 JS API（仅 H5 渲染，经 `platform/map` 适配层隔离） |
| 部署 | Docker / Docker Compose |

## 仓库结构与模块边界

```
backend/    Spring Boot：common / config / modules/{auth,user,foodmap,media,admin}
frontend/   uni-app：api / components / modules / pages / platform/map / stores / types / utils
deploy/     nginx / postgres / minio / scripts 运行配置
docs/       产品与架构文档
```

### 前端依赖方向

`pages → modules/components → api/platform/stores/types/utils`

- `pages/` 保持薄，只组装模块与处理页面生命周期。
- 模块之间不直接导入彼此内部组件；确有复用先抽取到 `components/`、`types/` 或公共 API。
- `platform/map` 只负责地图渲染，不决定成员可见性、城市聚合或联系方式展示。
- `stores/` 只放跨页面状态（认证态、当前用户），不做业务数据缓存桶。
- 业务规则留在 `modules/` 内；`utils/` 只放无业务语义工具。

### 后端依赖方向

Controller → Service → Repository，分层清晰：

- Controller 只做 HTTP 输入输出与 DTO 映射，不直接访问 Repository。
- Service 承载事务、授权与状态转换。
- 业务模块不互相访问对方 Entity / Repository，跨模块协作只调用对方公开的应用服务。
- `common` 只承载无业务语义的跨域能力。

## 硬性约定（必须遵守）

### 安全与隐私

1. **后端是唯一权限裁决者**：前端隐藏按钮不算权限控制；任何列表、详情、文件访问均须后端应用可见性过滤。
2. **登录邮箱永不外泄**：只用于认证，不出现在同学录、地图或公开接口。
3. **敏感数据不进日志**：令牌、密码、邀请码原文、完整联系方式、图片访问链接不得写入浏览器日志、服务端普通日志或异常响应。
4. **私有对象**：前端永不持有 MinIO 管理密钥；文件经后端授权后返回有效期 ≤5 分钟的预签名 URL。
5. **真实密钥不进仓库**：`.env`、密钥、令牌不得写入 Compose、镜像或 Git；`.env.example` 只含占位符。
6. **联系方式与登录邮箱分离**：用户公开的联系邮箱需单独填写，系统不得默认复制登录邮箱。

### 地图

- 业务层只依赖 `MapRenderer` 接口，输入为城市中心点与聚合统计，输出为城市选择事件。
- 城市目录由后端版本化提供，使用受控 `city_code`，不以城市中文名作主键。
- 地图 SDK 加载失败时必须回退城市列表，业务不依赖特定地图 SDK。

### 数据与演进

1. 所有数据库变更通过版本化迁移提交，禁止人工改生产库。
2. 所有主键使用 UUID；业务表有 `created_at`、`updated_at`。
3. 枚举由后端统一校验，前端以配置/类型共享，不接受任意字符串。
4. 新增业务能力先更新 `requirements.md`；跨模块调整再更新 `architecture.md`。
5. 仅当功能拥有独立路由、状态、服务或数据表时才新增业务模块。
6. P1 回忆墙（`memory`/`memories`）开始时新增独立模块，不修改现有模块承担其职责。

## 开发命令

### 前端（`frontend/`）

```bash
pnpm install
pnpm dev:h5          # 本地开发
pnpm build:h5        # 构建
pnpm type-check      # 类型检查
```

### 后端（`backend/`）

```bash
mvn -f backend/pom.xml test          # 运行测试（H2 内存库，不依赖 Docker）
mvn -f backend/pom.xml package       # 打包可执行 JAR
mvn -f backend/pom.xml spring-boot:run   # 本地启动（需先 source .env）
```

### 基础设施

```bash
bash deploy/scripts/prepare-local-env.sh          # 生成仅本机使用的 .env
docker compose up -d             # 启动 postgres + minio
docker compose --profile app up -d   # 启动全部（需先有 Dockerfile）
```

## 工作准则

1. **不伪造"项目可运行"**：未实现的模块不要假装完成；占位页需明确标注"待实现"。
2. **不长期搁置空目录**：新增模块的最小提交应同时包含实现、测试与必要文档更新。
3. **先读文档再动手**：跨模块或边界相关改动先对照 `docs/architecture.md` 的模块边界与依赖规则。
4. **保持 DTO 与实体分离**：后端 DTO 与实体分离，前端 API 类型与后端 DTO 在同一次变更中更新。
5. **提交前自检**：前端 `pnpm type-check` 通过；后端 `mvn -f backend/pom.xml test` 通过；不提交 `node_modules`、`dist`、`target`、`.env`、`.idea` 等。
6. **测试同置**：前端测试用 `*.spec.ts`/`*.spec.vue` 与模块代码同置；后端测试目录镜像 `main/java` 模块结构。
7. **提交信息使用中文**：采用 `类型(范围): 概括描述` 格式，描述用中文。类型包括 `feat`（新功能）、`fix`（修复）、`build`（构建/依赖）、`chore`（杂项）、`docs`（文档）、`test`（测试）、`ci`（流水线）、`refactor`（重构）、`perf`（性能）。范围可选，如 `feat(frontend)`、`fix(backend)`。描述为概括式短句，不加句号，一 commit 一主旨。

## 当前状态

- `frontend/`：已初始化（API 客户端、类型系统、Pinia 状态、地图适配层、路由与首页、TabBar 占位页）。业务页面待在 `modules/` 逐步实现。
- `backend/`：已初始化（Spring Boot 3.5 骨架、Maven 构建、Actuator 健康检查集成测试、Flyway 迁移目录占位、本机环境生成脚本）。业务模块待按 `architecture.md` 逐步实现。
- 根目录运行编排（`docker-compose.yml`、`docker-compose.dev.yml`、`.env.example`）已就绪；`backend`/`frontend` 的 Dockerfile 待对应模块初始化后创建。
