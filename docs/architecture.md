# 青春档案馆宏观架构与目录规范

> 文档版本：v1.2
> 状态：长期架构基线
> 对应需求文档：[requirements.md](requirements.md)
> 首发范围：响应式 H5 MVP

---

## 1. 目的与范围

本文定义 `youth-memory` 的仓库边界、代码归属、依赖方向和运行边界，作为实现、评审与演进时的长期架构基线。

目录结构服务于 MVP 的成员准入、个人资料、蹭饭地图、同学录、文件授权与后台治理。仓库不为尚未实现的能力提前引入微服务、共享包仓库、复杂脚手架或空业务模块；未来新增能力仍须遵守本文边界。

## 2. 总体架构

```mermaid
flowchart LR
    U[已验证用户] --> F[uni-app H5 前端]
    F -->|/api/v1| B[Spring Boot 后端]
    F -->|公开 Web Key 加载地图 SDK| A[高德 JS API]
    F -->|同源 /_AMapService| N
    N -->|运行时追加安全码| A
    B --> P[(PostgreSQL)]
    B --> M[(MinIO 私有对象)]
    N[Nginx] --> F
    N --> B
```

关键边界：

1. 前端只通过后端 API 读取业务数据和申请媒体访问链接，不能直连 PostgreSQL 或持有 MinIO 管理凭据。
2. 当前高德地图用于 H5 底图、省/城市聚合标记、选中城市后的已授权成员 `PRECISE` 标记层、两个资料入口共用的手动选点，以及用户主动触发的一次性地址填充辅助；城市/区县目录、筛选、聚合、成员坐标过滤与权限判断均由后端负责。
3. 后端是身份、隐私、地图可见性和媒体授权的唯一裁决点。
4. Nginx 是外部入口；高德安全码仅由其运行时 secret 文件生成同源代理配置，不进入前端 bundle、公开运行时对象或日志。PostgreSQL、MinIO API 与 MinIO Console 不直接暴露到生产公网。

## 3. 仓库目录

```text
youth-memory/
├── backend/                  # Spring Boot API、业务模块、Flyway 与后端测试
├── frontend/                 # uni-app H5、前端模块、平台适配与前端测试
├── deploy/                   # Nginx、PostgreSQL、MinIO 配置及运维/验收脚本
├── config/                   # 性能、安全等仓库级验证配置
├── docs/                     # 产品、架构、数据库、前端与验收文档
├── docker-compose.yml        # 默认基础设施及 app/dev/acceptance profiles
├── .cnb.yml                  # CNB CI 流水线
├── .env.example              # 环境变量名与安全占位符
├── README.md                 # 人类开发者的运行与验证入口
└── AGENTS.md                 # 人机协作入口与修改约束
```

业务模块只在出现独立路由、状态、服务或数据表时创建。`memory`（回忆墙）属于 P1：启动该功能时才新增后端 `memory`、前端 `memories` 和对应 Flyway 迁移，避免未实现职责混入 P0 模块。

## 4. 顶层目录职责

| 目录/文件 | 职责 | 不应放置的内容 |
|---|---|---|
| `frontend/` | 所有 uni-app 页面、状态、组件、平台适配和 API 客户端 | 后端业务规则、数据库访问、生产密钥 |
| `backend/` | API、鉴权、业务规则、数据访问、媒体授权 | 页面样式、前端构建产物、Compose 编排 |
| `deploy/` | Nginx、PostgreSQL、MinIO 的运行配置及运维脚本 | Java/Vue 业务代码、机密值 |
| `config/` | 性能、安全等验证工具的版本化配置 | 业务实现、候选运行产物、真实密钥 |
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
| `user` | 个人资料、隐私开关、同学录、联系方式、服务端名片样式与背景绑定 | `common`、`media`、`activity` 的受控接口 |
| `foodmap` | 城市与受控区县目录、地图资料、聚合、成员查询、隐私确认；非 `CITY` 公开文本由区县目录裁决 | `user` 的展示策略、`activity` 的受控接口、`common` |
| `activity` | 受控成员事件写入、当前公开表面读取投影与永久抑制 | `common`；以只读白名单投影联合 `users`、`user_contacts`、`food_map_profiles`、`city_catalog`、`district_catalog` 判断当前可见性 |
| `media` | 上传校验、EXIF 清除、MinIO 对象、短时访问授权与待清理资源回收 | `common`、配置接口 |
| `admin` | 审核、禁用、邀请码治理、地图与媒体治理、审计日志 | 各业务模块暴露的应用服务和安全 DTO，不直接访问其他模块的 Entity / Repository |
| `memory`（P1） | 回忆发布、查询、删除、内容治理 | `user`、`media`、`common` |

域内依赖方向为 `Controller → Service → Repository`。具体规则：

1. Controller 只完成 HTTP 输入输出、身份上下文提取和 DTO 映射，不直接访问 Repository。
2. Service 承载事务、授权和业务状态转换；Repository 只处理持久化查询，可在内部封装 MyBatis-Plus Mapper。
3. 不允许业务模块互相访问对方 Entity 或 Repository。跨模块协作只调用对方公开的应用服务/查询接口。
4. `common` 只能承载真正跨域、无业务语义的能力；“方便复用”不是将业务代码放入 `common` 的理由。
5. 外部客户端（MinIO、高德服务端接口）只由明确的适配/配置类封装，不能散落在 Controller 或 Entity 中。
6. `activity` 是 P0 的跨域只读投影例外：`user`、`foodmap` 的 Service 只调用其公开应用服务写入或抑制事件；`activity` Repository 可以只读联合当前公开表面来避免返回已收回内容，但不得修改其他模块表、依赖其 Entity/Repository，或保存敏感业务快照。

## 6. 前端模块边界

| 目录 | 职责 |
|---|---|
| `api/` | 请求客户端、认证头、通用错误映射和按域拆分的 API 调用 |
| `components/` | 无特定页面归属的展示组件；只通过 props/events 或明确 store 协作 |
| `modules/` | 按业务域收纳页面状态、领域组件、表单校验和用例编排 |
| `pages/` | uni-app 路由入口；保持薄，只组装模块和处理页面生命周期 |
| `platform/amap-loader.ts` | 高德 JS API 脚本、插件与公开运行时配置加载；浏览器只设置同源 `serviceHost`，不持有高德安全码，不承载业务规则 |
| `platform/location/` | 用户主动触发的一次性定位与逆地理编码辅助，输出受控地址模型 |
| `platform/map/` | `MapRenderer`、独立 `MapPointPicker` 与 H5 高德实现；渲染器分离受控中心点聚合层和后端已授权的成员 `PRECISE` 点层，选点器只产生经受控城市/区县验证的候选，并为 P1 小程序实现预留替换点 |
| `stores/` | 跨页面状态，如认证态和当前用户；不能成为任意业务数据的缓存桶 |
| `types/` | API DTO、领域枚举和跨模块公共类型 |
| `utils/` | 日期、格式化、存储等无业务语义工具；业务规则留在模块内 |
| `uni.scss` | 全局 SCSS 变量、主题覆写与跨页面基础样式；具体页面样式仍就近写在 `lang="scss"` 样式块中 |
| `tests/visual/` | Playwright 视觉回归与确定性 API 路由夹具；不属于生产数据源，不得被 `src/` 导入 |

前端依赖方向为：`pages → modules/components → api/platform/stores/types/utils`。模块之间不直接导入彼此内部组件；确有复用需求时，先抽取为 `components/`、`types/` 或明确的公共 API。

`modules/dashboard` 负责登录后成员主页的跨域数据编排：门禁通过后并行读取资料、地图资料、城市目录、地图选项和动态，再按真实展示城市读取同城成员。页面只消费该模块公开状态；各区块独立失败和重试，不建立 dashboard 专用后端快照，也不以静态业务数据代替 API。

地图页必须同时实现地图视图与城市列表视图，二者共用 `food-map` 模块的数据模型和筛选条件。`platform/map` 区分省/城市聚合层与成员点层：前者只使用受控行政区中心点，后者只接收用户选中城市后由后端过滤并授权的 `PRECISE` 点；`DISTRICT` 只展示受控区县文本，不返回门牌号或经纬度，也不进入点层。浏览用 `MapRenderer` 与编辑用 `MapPointPicker` 是独立适配器，前者不能决定成员可见性、城市聚合或联系方式展示，后者不能旁路城市/区县目录和保存确认。`platform/location` 只能作为表单填充辅助，不能自动持续采集位置或替用户开启地图展示。

## 7. 数据与运行数据流

### 7.1 读取地图

1. 前端 `food-map` 模块调用后端 `/api/v1/food-map/cities`。
2. 后端 `foodmap` 服务根据账号状态、用户展示开关、管理员隐藏状态和隐私版本过滤数据，并从 PostgreSQL 生成省/城市聚合结果；聚合坐标只取受控行政区中心点，不读取成员坐标。
3. 前端将聚合结果传给 `MapRenderer` 的聚合层，同时渲染可访问的城市列表。
4. 用户选择城市后，前端请求分页成员列表；后端再次应用账号、可见性、治理、隐私版本和位置精度过滤。`CITY` 只返回城市；`DISTRICT` 只公开受控区县文本且不返回门牌号或经纬度，其用户确认坐标仅内部保存，不进入成员响应、聚合或地图点层；只有用户明确确认的 `PRECISE` 可返回成员坐标。
5. 前端业务模块仅将当前已加载页中与选中城市相同、坐标成对且在合法范围内的成员传给 `MapRenderer.setMemberMarkers`；城市切换、筛选、翻页和卸载先清理旧点。标记 DOM 只含无文本图形，点击通过内存 `memberId` 联动当前成员卡，不旁路加载全城成员。
6. “我的蹭饭资料”和“个人中心”共用 `MapPointPicker`：地图点击/拖动/键盘微调后读取中心点，经 `platform/location` 逆地理编码映射受控城市/区县；第一次确认只生成候选，第二次确认才写入页面草稿。选择变化、迟到响应、失败或卸载均以 generation 失效并销毁地图监听，不能覆盖已保存状态。

### 7.2 上传与读取图片

1. 前端将图片提交至后端 `media` 模块。
2. 后端完成身份验证、内容校验、EXIF 清除和对象写入，并在 PostgreSQL 记录元数据。
3. 展示图片时，前端先向后端申请短时访问链接；后端再次校验资源归属和可见性后才生成链接。
4. MinIO 不暴露管理密钥，也不作为前端持久 URL 的来源。

### 7.3 读取成员主页与动态

1. `dashboard` 模块并行调用 `/api/v1/users/me`、`/api/v1/food-map/me`、`/api/v1/cities`、`/api/v1/food-map/options` 和 `/api/v1/activities?page=1&pageSize=4`，每个区块独立维护加载、空、失败和重试状态。
2. 资料、地图与城市解析完成后，以地图城市优先、本人当前城市兜底，调用 `/api/v1/food-map/members?...&excludeSelf=true&page=1&pageSize=4`；后端同时从项目和 `total` 排除当前用户。
3. `activity` 服务只返回当前仍在公开表面可见的受控事件投影。事件写入与业务变化处于同一事务；关闭公开、治理隐藏、禁用或删除通过永久抑制使旧事件不可恢复。
4. 页面把已加载的本人资料传给 `ym-topnav`，避免重复请求及欢迎语/头像名称不一致；其他页面未传入时保留顶栏的兼容加载路径。
5. Playwright API 路由夹具只为布局与交互提供确定性响应，不能证明上述浏览器—后端—PostgreSQL 链路真实联通。
6. `pages/profile/public` 通过 `modules/profile/use-public-profile` 并行读取 `/api/v1/users/{userId}` 和 `/api/v1/food-map/members/{userId}`，不建立跨域详情聚合接口。用户资料按同学录可见性裁决，地图资料按其独立公开谓词裁决；两者均以 `404` 隐藏不满足条件的目标存在性。任一域失败只影响自身区块，背景短链也不得阻塞其余资料。
7. 名片背景由 `user` 服务锁定样式记录后调用 `media` 的公开应用服务暂存、激活和回收；`user` 不访问 `media` Repository。替换、切回内置背景、账号删除或管理员媒体治理会解除旧绑定并把旧资源调度为 `PENDING_DELETE`，因此包括原所有者在内的所有查看者都不能再取链；清理后资源进入 `DELETED`。关闭同学录不解绑、不回收，只撤销非所有者的公开授权；账号禁用也不解绑、不回收，但账号状态会阻止公开查看者和所有者以 `ACTIVE` 身份取链。短链授权始终校验资源为 `ACTIVE` 以及查看者和目标账号状态；非所有者还必须通过当前背景绑定与资料公开状态校验。

## 8. 部署目录规则

| 目录 | 内容 |
|---|---|
| `deploy/nginx/` | 反向代理、H5 静态资源、HTTPS 与上传限制配置 |
| `deploy/postgres/` | 仅数据库初始化辅助文件；正式结构由后端迁移脚本维护 |
| `deploy/minio/` | Bucket 初始化与生命周期辅助脚本，不含访问密钥 |
| `deploy/scripts/` | 本地启动、构建、备份、恢复等可参数化脚本 |

脚本必须支持命令行参数或读取环境变量，不能硬编码开发机路径、账号或端口。Compose 中引用环境变量时使用 `.env.example` 说明变量用途，真实 `.env` 必须被 Git 忽略。

根目录只保留一个 `docker-compose.yml`，profile 边界如下：

| 入口 | 服务边界 |
|---|---|
| 默认 | PostgreSQL、MinIO；开发端口只绑定回环地址 |
| `app` | 在默认基础设施之上构建并启动 backend、frontend |
| `dev` | 在默认基础设施之上启动 pgAdmin |
| `acceptance` | 由隔离验收脚本管理 PostgreSQL、MinIO、minio-init、Mailpit、backend、frontend，不复用为日常开发环境 |

具体启动命令见仓库 [README](../README.md)；候选环境、端口和数据隔离规则见[隔离验收环境](隔离验收环境.md)。任何 profile 或脚本的存在都不等于候选已部署或已通过验收。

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
6. 成员动态测试必须覆盖事件与业务事务一致性、no-op 不写入、当前可见性、永久抑制、非 `ACTIVE` 拒绝和 DTO 敏感字段白名单；成员主页测试按区块验证真实 API 来源、竞态、独立失败和重试。

## 11. 实现映射与差异边界

- 已实现后端业务域以 `backend/src/main/java/com/youthmemory/modules/` 为准，前端路由以 `frontend/src/pages.json` 为准，数据库结构以 `backend/src/main/resources/db/migration/` 中的 Flyway 迁移为准；本文不维护易漂移的版本号或完整库存快照。
- 当前仓库尚无 P1 `memory` / `memories` 模块、表或迁移；P1 启动前不得把回忆墙职责塞入 `user` 或 `foodmap`。
- `MapRenderer` 已实现独立成员 `PRECISE` 标记层，`MapPointPicker` 已在两个资料入口复用；后端已用受控区县目录规范化公开文本，并在公开地图与成员动态读取时重校验非 `CITY` 资料的区县启用状态和同城归属。
- 上述是代码能力，不是候选执行结论。在同一干净提交 SHA 上缺少真实浏览器、真实后端或真实高德 SDK 任一证据时，P0 场景 5 保持 `NOT_RUN`；可信执行命中隐私、候选确认、成员层或清理缺口时为 `FAIL`。
- 视觉测试夹具只属于测试依赖图；前后端页面、API 契约、Compose profile 或验收脚本存在，均不能替代真实浏览器到候选后端及基础设施的同 SHA 证据。
- 成员主页生产实现通过 `modules/dashboard` 调用真实业务 API；顶部导航保持液态玻璃胶囊和功能/页面级搜索，搜索不承担同学或城市业务检索，也不显示数字角标。
