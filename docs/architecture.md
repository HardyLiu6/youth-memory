# 青春档案馆宏观架构与目录规范

> 文档版本：v1.0
> 状态：已确认的目录基线
> 对应需求文档：[requirements.md](requirements.md)
> 首发范围：响应式 H5 MVP

---

## 1. 目的与范围

本文定义 `youth-memory` 的仓库边界、代码归属和依赖方向，用于在项目从空仓库进入实现阶段时保持前后端、部署与文档的职责清晰。

目录结构服务于当前 MVP：成员准入、个人资料、蹭饭地图、同学录、文件授权与后台治理。它不提前引入微服务、共享包仓库、复杂脚手架或 P1 页面实现；未来新增能力应遵守本文的边界，而非随意堆放到通用目录。

## 2. 总体架构

```mermaid
flowchart LR
    U[已验证用户] --> F[uni-app H5 前端]
    F -->|/api/v1| B[Spring Boot 后端]
    F -->|地图渲染 / 用户主动定位辅助| A[高德 JS API]
    B --> P[(PostgreSQL)]
    B --> M[(MinIO 私有对象)]
    N[Nginx] --> F
    N --> B
```

关键边界：

1. 前端只通过后端 API 读取业务数据和申请媒体访问链接，不能直连 PostgreSQL 或持有 MinIO 管理凭据。
2. 高德地图用于 H5 底图、城市标记渲染，以及个人中心由用户主动触发的一次性地址填充辅助；城市目录、筛选、聚合与权限判断均由后端负责。
3. 后端是身份、隐私、地图可见性和媒体授权的唯一裁决点。
4. Nginx 是外部入口；PostgreSQL、MinIO API 与 MinIO Console 不直接暴露到生产公网。

## 3. 仓库目录

```text
youth-memory/
├── backend/                       # Spring Boot 服务
│   ├── src/
│   │   ├── main/
│   │   │   ├── java/com/youthmemory/
│   │   │   │   ├── YouthMemoryApplication.java
│   │   │   │   ├── common/            # 跨域能力（响应模型、错误码、异常处理）
│   │   │   │   ├── config/            # Spring Security、CORS、MinIO、序列化
│   │   │   │   └── modules/           # 业务域（按需创建子目录）
│   │   │   │       ├── auth/
│   │   │   │       ├── invite/
│   │   │   │       ├── user/
│   │   │   │       ├── foodmap/
│   │   │   │       ├── media/
│   │   │   │       └── admin/
│   │   │   └── resources/
│   │   │       ├── application.yml
│   │   │       └── db/migration/      # Flyway 版本化迁移
│   │   └── test/
│   │       ├── java/com/youthmemory/
│   │       └── resources/
│   ├── pom.xml                    # Maven 构建文件
│   └── Dockerfile                  # 后端镜像定义
├── deploy/                        # 仅部署运行所需的配置与脚本
│   ├── minio/
│   ├── nginx/
│   ├── postgres/
│   └── scripts/
├── docs/                          # 产品、架构、接口与运行文档
│   ├── architecture.md
│   ├── requirements.md
│   └── superpowers/               # 实现计划与设计文档
│       ├── plans/
│       └── specs/
├── frontend/                      # uni-app + Vue 3 + TypeScript 客户端
│   ├── src/
│   │   ├── api/
│   │   ├── components/
│   │   ├── modules/
│   │   │   ├── admin/
│   │   │   ├── auth/
│   │   │   ├── classmates/
│   │   │   ├── food-map/
│   │   │   ├── profile/
│   │   │   └── settings/
│   │   ├── pages/
│   │   ├── platform/
│   │   │   ├── amap-loader.ts
│   │   │   ├── location/
│   │   │   └── map/
│   │   ├── stores/
│   │   ├── static/                   # 本地静态资源
│   │   ├── types/
│   │   ├── utils/
│   │   ├── App.vue
│   │   ├── main.ts
│   │   ├── manifest.json
│   │   ├── pages.json
│   │   └── uni.scss                  # 全局 SCSS 变量与 uni-app 样式入口
│   ├── package.json
│   ├── tests/visual/                 # Playwright 视觉用例与测试专用 API 路由夹具
│   ├── vite.config.ts
│   ├── tsconfig.json
│   └── Dockerfile                  # H5 构建与 Nginx 镜像定义
├── .cnb.yml                       # CNB CI 流水线（前端类型检查/单测/视觉回归/构建 + 后端 Maven 测试/打包）
├── .env.example                   # 仅变量名和安全占位符
├── .gitignore
├── docker-compose.dev.yml         # 本地开发覆盖配置
├── docker-compose.yml             # 单机运行基线
└── README.md                      # 项目入口、启动与开发说明
```

`memory`（回忆墙）属于 P1：在开始该功能时才在 `backend/src/main/java/com/youthmemory/modules/memory/` 和 `frontend/src/modules/memories/` 中创建，避免空目录和未使用依赖长期留在 P0 骨架中。

## 4. 顶层目录职责

| 目录/文件 | 职责 | 不应放置的内容 |
|---|---|---|
| `frontend/` | 所有 uni-app 页面、状态、组件、平台适配和 API 客户端 | 后端业务规则、数据库访问、生产密钥 |
| `backend/` | API、鉴权、业务规则、数据访问、媒体授权 | 页面样式、前端构建产物、Compose 编排 |
| `deploy/` | Nginx、PostgreSQL、MinIO 的运行配置及运维脚本 | Java/Vue 业务代码、机密值 |
| `docs/` | 可版本化的产品、架构、API、数据库和部署说明 | 密码、私钥、真实成员数据、运行日志 |
| `.cnb.yml` | CNB CI 流水线（前端类型检查/单测/视觉回归/构建、后端 Maven 测试/打包、PR 检查） | 部署环境的真实凭据 |
| 根目录 Compose 文件 | 服务编排、网络、volume 与环境变量引用 | 业务逻辑和硬编码密钥 |

## 5. 后端模块边界

后端按“业务域优先、域内分层”的方式组织。每个稳定业务域可包含 `controller`、`service`、`repository`、`entity`、`dto` 子目录；只有确有对应实现时才创建子目录。

| 模块 | 职责 | 允许依赖 |
|---|---|---|
| `common` | 响应模型、错误码、异常处理、基础安全工具 | 不依赖任何业务模块 |
| `config` | Spring Security、CORS、MinIO、序列化与运行配置 | `common`；不放业务判断 |
| `auth` | 注册、登录、JWT、邀请码校验、账号状态入口 | `user` 的受控服务接口、`common` |
| `invite` | 邀请码校验、次数核销与注册准入协作 | `common` |
| `user` | 个人资料、隐私开关、同学录、联系方式 | `common`、`media` 的受控接口 |
| `foodmap` | 城市目录、地图资料、聚合、成员查询、隐私确认 | `user` 的展示策略、`common` |
| `media` | 上传校验、EXIF 清除、MinIO 对象、短时访问授权 | `common`、配置接口 |
| `admin` | 审核、禁用、邀请码治理、地图与媒体治理、审计日志 | 各业务模块暴露的应用服务和安全 DTO，不直接访问其他模块的 Entity / Repository |
| `memory`（P1） | 回忆发布、查询、删除、内容治理 | `user`、`media`、`common` |

依赖规则：

1. Controller 只完成 HTTP 输入输出、身份上下文提取和 DTO 映射，不直接访问 Repository。
2. Service 承载事务、授权和业务状态转换；Repository 只处理持久化查询，可在内部封装 MyBatis-Plus Mapper。
3. 不允许业务模块互相访问对方 Entity 或 Repository。跨模块协作只调用对方公开的应用服务/查询接口。
4. `common` 只能承载真正跨域、无业务语义的能力；“方便复用”不是将业务代码放入 `common` 的理由。
5. 外部客户端（MinIO、高德服务端接口）只由明确的适配/配置类封装，不能散落在 Controller 或 Entity 中。

## 6. 前端模块边界

| 目录 | 职责 |
|---|---|
| `api/` | 请求客户端、认证头、通用错误映射和按域拆分的 API 调用 |
| `components/` | 无特定页面归属的展示组件；只通过 props/events 或明确 store 协作 |
| `modules/` | 按业务域收纳页面状态、领域组件、表单校验和用例编排 |
| `pages/` | uni-app 路由入口；保持薄，只组装模块和处理页面生命周期 |
| `platform/amap-loader.ts` | 高德 JS API 脚本、插件与安全配置加载；不承载业务规则 |
| `platform/location/` | 用户主动触发的一次性定位与逆地理编码辅助，输出受控地址模型 |
| `platform/map/` | `MapRenderer` 与 H5 高德实现；为 P1 小程序实现预留替换点 |
| `stores/` | 跨页面状态，如认证态和当前用户；不能成为任意业务数据的缓存桶 |
| `types/` | API DTO、领域枚举和跨模块公共类型 |
| `utils/` | 日期、格式化、存储等无业务语义工具；业务规则留在模块内 |
| `uni.scss` | 全局 SCSS 变量、主题覆写与跨页面基础样式；具体页面样式仍就近写在 `lang="scss"` 样式块中 |
| `tests/visual/` | Playwright 视觉回归与确定性 API 路由夹具；不属于生产数据源，不得被 `src/` 导入 |

前端依赖方向为：`pages → modules/components → api/platform/stores/types/utils`。模块之间不直接导入彼此内部组件；确有复用需求时，先抽取为 `components/`、`types/` 或明确的公共 API。

地图页必须同时实现地图视图与城市列表视图，二者共用 `food-map` 模块的数据模型和筛选条件。`platform/map` 不能决定成员可见性、城市聚合或联系方式展示。`platform/location` 只能作为表单填充辅助，不能绕过受控城市目录或替用户开启地图展示。

## 7. 数据与运行数据流

### 7.1 读取地图

1. 前端 `food-map` 模块调用后端 `/api/v1/food-map/cities`。
2. 后端 `foodmap` 服务根据账号状态、用户展示开关、管理员隐藏状态和隐私版本过滤数据，并从 PostgreSQL 聚合城市结果。
3. 前端将聚合结果传给 `MapRenderer`，同时渲染可访问的城市列表。
4. 用户选择城市后，前端请求分页成员列表；后端只返回调用者有权查看的字段。

### 7.2 上传与读取图片

1. 前端将图片提交至后端 `media` 模块。
2. 后端完成身份验证、内容校验、EXIF 清除和对象写入，并在 PostgreSQL 记录元数据。
3. 展示图片时，前端先向后端申请短时访问链接；后端再次校验资源归属和可见性后才生成链接。
4. MinIO 不暴露管理密钥，也不作为前端持久 URL 的来源。

## 8. 部署目录规则

| 目录 | 内容 |
|---|---|
| `deploy/nginx/` | 反向代理、H5 静态资源、HTTPS 与上传限制配置 |
| `deploy/postgres/` | 仅数据库初始化辅助文件；正式结构由后端迁移脚本维护 |
| `deploy/minio/` | Bucket 初始化与生命周期辅助脚本，不含访问密钥 |
| `deploy/scripts/` | 本地启动、构建、备份、恢复等可参数化脚本 |

脚本必须支持命令行参数或读取环境变量，不能硬编码开发机路径、账号或端口。Compose 中引用环境变量时使用 `.env.example` 说明变量用途，真实 `.env` 必须被 Git 忽略。

## 9. 演进规则

1. 新增业务能力先更新 `requirements.md`；跨模块调整再更新本文和 API 文档。
2. 仅当功能拥有独立路由、状态、服务或数据表时，才新增前后端业务模块。
3. P1 回忆墙开始时新增 `memory` / `memories` 模块，不修改现有 `foodmap` 模块承担其职责。
4. 引入小程序时，只在 `platform/map/` 新增适配实现，不将平台条件判断扩散到业务模块。
5. 引入新的外部服务时，先在后端建立可替换的适配边界，并更新部署与密钥说明。

## 10. 错误处理与测试边界

1. 后端错误码、统一错误响应和全局异常映射位于 `common`；业务模块只抛出具备明确语义的业务异常，不在 Controller 中拼接错误响应。
2. 前端请求失败由 `api/` 统一映射为可展示的错误类型。页面只决定提示位置；`food-map` 在地图 SDK 异常时切换城市列表，不把第三方错误原样暴露给用户。
3. 后端测试目录镜像 `main/java/com/youthmemory` 的模块结构：业务规则归模块单元测试，鉴权、迁移、MinIO 与 HTTP 契约归集成测试。
4. 前端测试在选定测试工具后与模块代码同置，使用 `*.spec.ts` 或 `*.spec.vue`；不单独创建一个与实现脱节的根级测试目录。
   Playwright 视觉回归例外放在 `frontend/tests/visual/`，其 API 路由夹具只服务浏览器测试，不进入生产依赖图，也不作为真实后端联调证据。
5. 新增模块的最小提交应同时包含实现、对应测试和必要的 API/架构文档更新，不能只建立空目录后长期搁置。

## 11. 当前实现状态

本节记录当前实现边界。前后端契约接线完成不代表整个 H5 MVP 已完成；真实基础设施和端到端验收仍是交付前置条件。

### 11.1 目录骨架

- `frontend/src` 下的 `api`、`components`、`modules/{admin,auth,classmates,food-map,profile,settings}`、`pages`、`platform/{amap-loader.ts,location,map}`、`stores`、`types`、`utils`；
- `backend/src/main/java/com/youthmemory` 下的应用入口 `YouthMemoryApplication`，以及 `common`、`config`、`modules/{admin,auth,invite,foodmap,media,user}`；
- `backend/src/main/resources/db/migration` 与 `backend/src/test/java/com/youthmemory`；
- `deploy/{minio,nginx,postgres,scripts}`；
- `.cnb.yml` 定义前端与后端的 CI 流水线。

Git 不记录空目录。创建目录骨架时会为无内容的叶目录放置 `.gitkeep`，仅用于保留结构；当真实文件进入该目录后可删除该占位文件。

### 11.2 根目录运行文件

根目录运行编排与说明文件已初始化，使仓库具备可重复启动的基础设施与统一的开发入口：

- `.gitignore`：忽略依赖、构建产物、真实环境变量、IDE 与操作系统文件；
- `.env.example`：仅含变量名与安全占位符（对应需求文档 §11.2），真实 `.env` 由本地/部署创建且被忽略；
- `docker-compose.yml`：单机运行基线，默认启动 `postgres` + `minio` 并带健康检查；`backend`/`frontend` 服务经 `--profile app` 启用；
- `docker-compose.dev.yml`：本地开发覆盖，附加 `pgadmin` 并暴露端口，不进入生产；
- `docker-compose.acceptance.yml`：只由验收脚本以候选 SHA 和随机后缀创建独立 project、动态回环端口与独立 volume，加入 Mailpit 和私有 Bucket 初始化；不复用开发环境数据；
- `.cnb.yml`：CNB CI 流水线，覆盖前端类型检查、单测、视觉回归、构建与后端 Maven 测试/打包，PR 含提交信息校验与覆盖率上报；
- `README.md`：项目入口、启动与开发说明；
- `AGENTS.md`：面向 AI 编程助手的项目级工作指引。

### 11.3 业务实现进度

- `frontend/`：认证、地图、同学录、个人资料、媒体访问、系统设置中的服务端操作和五类后台治理均调用 `src/api/` 的真实 `/api/v1` 契约；生产业务请求失败进入明确错误/重试状态，不使用演示响应或业务数据兜底。公开首页是静态产品说明和示例展示，其中统计标注为“示例数据”，城市与地图点是静态示意且页面明确标注“非实时成员数据”，不读取真实成员；画廊只使用仓库内受控本地图片，不热链第三方图片。
- `frontend/tests/visual/fixtures/api-routes.ts` 为视觉回归提供类型化、确定性的响应；该测试夹具不进入生产业务依赖或 H5 构建，也不能证明 Spring Boot、PostgreSQL、MinIO 或邮件服务可用。
- `backend/`：P0 业务模块已实现，包括邀请码与邮箱验证码注册、登录/重审、成员审核和启停、个人资料与联系方式审计、同学录、城市目录与蹭饭地图、媒体上传与短时授权、邀请码、地图和媒体后台治理、共享审计。
- `media` 使用 `TEMPORARY -> ACTIVE/PENDING_DELETE/DELETED` 生命周期管理临时对象，并由定时任务按保留期和批次清理；MinIO 对象保持私有。
- MinIO 内部存取端点与预签名 URL 的浏览器可达公开端点在配置层分离；公开端点未配置时兼容回退内部端点，容器验收环境必须显式注入回环公开端点。两个客户端使用同一受控 region（默认 `us-east-1`），避免预签名客户端为发现 region 而访问公开端点。
- `backend`/`frontend` 的 Dockerfile 与 Compose `app` profile 已存在；应用级交付仍需在 Docker 可用环境完成空库迁移、真实浏览器到后端/数据库/对象存储/邮件的联调、13 项 P0 场景、性能与恢复验证。
