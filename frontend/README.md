# 青春档案馆 · 前端

uni-app + Vue 3 + TypeScript 客户端，首发构建响应式 H5。

## 技术栈

- uni-app（Vue 3）+ TypeScript
- Vite 构建
- Pinia 状态管理
- Wot Design Uni 主组件库
- uni-ui 官方生态补充
- UnoCSS 原子化布局样式
- SCSS 主题与复杂视觉
- 高德地图 JS API（H5 渲染经 `platform/map` 隔离，一次性地址辅助经 `platform/location` 隔离）

## 目录结构

```
src/
├── api/            # 请求客户端、鉴权头、统一错误映射与按域 API
├── components/     # 无页面归属的通用展示组件
├── modules/        # 业务域（页面状态、领域组件、用例编排）
│   ├── admin/      # 后台治理
│   ├── auth/       # 注册、登录、审核状态
│   ├── classmates/ # 同学录
│   ├── dashboard/  # 登录后成员主页跨域数据编排
│   ├── feedback/   # 用户反馈
│   ├── food-map/   # 蹭饭地图
│   ├── profile/    # 我的资料
│   └── settings/   # 系统设置
├── pages/          # uni-app 路由入口（保持薄）
├── platform/
│   ├── location/   # 用户主动触发的一次性地址填充辅助
│   └── map/        # MapRenderer 适配接口与 H5 高德实现
├── stores/         # 跨页面状态（认证态、当前用户）
├── styles/         # 主题变量、全局样式、动画
├── types/          # API DTO、领域枚举、跨模块类型
├── utils/          # 无业务语义工具（存储、格式化）
├── App.vue
├── main.ts
├── manifest.json
├── pages.json
└── uni.scss        # uni-app SCSS 变量入口
```

依赖方向：`pages → modules/components → api/platform/stores/types/utils`。

## 环境变量

前端不再维护独立环境文件。Docker Compose 与 Vite H5 开发统一使用仓库根目录
被 Git 忽略的 `.env`，根 `.env.example` 是唯一受版本控制的模板：

```bash
bash deploy/scripts/prepare-local-env.sh
```

| 变量 | 说明 |
|---|---|
| `VITE_API_BASE_URL` | API 基础地址，默认 `/api/v1` |
| `API_PROXY_TARGET` | H5 开发服务器的 `/api/v1` 代理目标，默认 `http://127.0.0.1:8080`，仅服务端配置读取，不进入客户端 `import.meta.env` |
| `AMAP_ENABLED` | Docker 与 Vite 共用的高德开关，只接受 `true` / `false` |
| `AMAP_WEB_KEY` | 公开的高德地图 H5 Web Key，只接受 8–128 位字母、数字、下划线或连字符，并需配置域名/Referer 限制 |
| `AMAP_SECURITY_CODE_FILE` | 高德安全码文件路径，文件须为普通文件且建议权限 `600`；安全码不写入 `.env` |
| `VITE_AMAP_DEBUG` | 是否输出高德脚本加载调试日志，默认关闭 |

开发时若未注入运行时配置，Vite 把根 `AMAP_WEB_KEY` 映射为公开客户端配置，并
从 `AMAP_SECURITY_CODE_FILE` 读取安全码后注册 `/_AMapService` 代理；代理只放行
`GET` / `HEAD`，并由服务端追加 `jscode`。显式运行时配置始终优先，字段类型、
Web Key token 或严格等于
`/_AMapService` 的 `amapServiceHost` 任一无效时都会拒绝加载，不回退构建变量。
生产入口通过以下公开对象注入地图开关和公开连接信息，安全码不进入该对象：

```js
window.__YM_RUNTIME_CONFIG__ = {
  amapEnabled: true,
  amapWebKey: 'your_public_amap_web_key',
  amapServiceHost: '/_AMapService',
}
```

Docker Compose 生产运行时使用根环境变量 `AMAP_ENABLED`、公开的
`AMAP_WEB_KEY` 和只保存路径的 `AMAP_SECURITY_CODE_FILE`。安全码文件以
只读 secret 挂载到 Nginx 容器；启动脚本生成同源代理配置和不缓存的
`runtime-config.js`。`AMAP_ENABLED=true` 时缺少或非法的 Web Key/安全码会使
前端容器启动失败；`false` 时不要求凭据，`/_AMapService` 返回不可用并由页面
保持城市列表兜底。

Vite 的 `host: 0.0.0.0` 与 `allowedHosts: all` 是既有 Cloud Studio 转发需求，
不能作为互联网开放部署配置。启用 `AMAP_SECURITY_CODE_FILE` 的开发服务必须置于
受控访问边界内，例如仅可信开发网络、访问控制后的工作区或受限端口转发；
不得把携带代理安全码的开发服务直接暴露到不受信任网络。

不要在 `frontend/` 下创建 `.env` 或模式环境文件。生产构建的 API 路径使用代码
默认值或 Docker build arg，地图开关与公开 Web Key 由 `/runtime-config.js`
注入，安全码由只读 secret 注入 Nginx。

## 常用命令

前置版本与 `package.json` 一致：Node.js `>=22.13`、pnpm `11.15.1`。

```bash
pnpm install
pnpm dev:h5
```

| 命令 | 用途 |
|---|---|
| `pnpm dev:h5` | 启动 H5 开发服务 |
| `pnpm dev:h5:proxy` | 在 HTTPS 代理后启动 H5 开发服务 |
| `pnpm build:h5` | 构建 H5 |
| `pnpm type-check` | 执行 Vue、TypeScript 与视觉测试配置类型检查 |
| `pnpm test:run` | 执行 Vitest 单元测试 |
| `pnpm test:coverage` | 执行 Vitest 并生成覆盖率 |
| `pnpm test:visual` | 执行 Playwright 视觉回归 |
| `pnpm test:visual:update` | 更新视觉快照，更新前后必须人工核对差异 |
| `pnpm test:e2e` | 启动真实 API E2E 的底层 Playwright runner |
| `pnpm test:release:smoke` | 执行发布浏览器模拟冒烟 |

其他平台开发和构建脚本以 [`package.json`](package.json) 为准。组件、样式与交互规范见 [`docs/frontend.md`](../docs/frontend.md)。

## 视觉回归

首次使用或 Playwright 浏览器缓存缺失时安装 Chromium：

```bash
pnpm exec playwright install chromium
```

```bash
pnpm test:visual
```

默认会自动启动 H5 开发服务。若要复用已启动的服务，可先运行 `pnpm dev:h5`，再通过 `PLAYWRIGHT_BASE_URL=http://127.0.0.1:5173 pnpm test:visual` 指定地址。

视觉测试通过 [`tests/visual/fixtures/api-routes.ts`](tests/visual/fixtures/api-routes.ts) 注入确定性测试路由响应，只验证前端视觉与交互。成员主页覆盖桌面数据态、移动端重排和资料不完整状态，但夹具不启动 Spring Boot，也不证明浏览器已连接真实后端、PostgreSQL 或 MinIO。

## 真实成员 E2E

真实 E2E 使用独立 Playwright 配置和 Chromium，不加载视觉测试路由夹具，也不自行读取、解析或 `source` acceptance 凭据文件。正式候选先按[隔离验收环境](../docs/隔离验收环境.md)启动并验证预置基础设施，再从仓库根目录执行：

```bash
node deploy/scripts/run-acceptance-e2e.mjs \
  --state /absolute/path/to/state.json
```

`--state` 必须是绝对路径。父环境仅按显式白名单继承 `PATH`、`HOME`、`TMPDIR`、`LANG`、`LC_ALL`、`TZ`，并固定设置 `CI=1`；`NODE_OPTIONS`、`PLAYWRIGHT_*`、`VITE_*`、任意 secret/token 和未知键不传入。wrapper 在执行前后依次检查工作树干净、当前 `HEAD` 等于 state 绑定的完整候选 SHA、运行上下文完整，任一漂移都失败且不能由测试进程的退出码覆盖；收到 `SIGINT`、`SIGTERM` 或 `SIGHUP` 时会转发给 child，等待 child 结算和 post-check 后再传播原信号，post-check 失败优先于原信号。底层 `pnpm test:e2e` 只供该受控入口调用，不作为正式候选的独立证明。

五个真实 API E2E 覆盖域为：

- 准入；
- 资料与同学录；
- 蹭饭地图；
- 私有媒体；
- 后台治理与会话失效。

覆盖域不是完整发布判定清单。业务验收以 [`docs/requirements.md` §13.2](../docs/requirements.md#132-p0-验收场景) 为唯一来源，执行与清理方式以[隔离验收环境](../docs/隔离验收环境.md)为准。

成员主页的真实链路证据必须来自未启用视觉路由夹具的候选环境，并覆盖资料/地图变更后返回 `/pages/dashboard/index` 读取真实数据和 `/api/v1/activities` 新事件，以及关闭公开或治理隐藏后旧事件不再可见。套件中没有对应场景或本候选未实际执行时，该链路保持 `NOT_RUN`。

桥接仅向 Playwright/Vite 映射 E2E 管理员、动态 Mailpit URL、backend 代理目标和本地浏览器地址；PostgreSQL、MinIO、JWT 等运行密钥不进入前端子进程。父环境中的任意 token/secret、未知变量和非白名单测试控制项也不会继承。

不带高德参数时，桥接显式传入 `AMAP_ENABLED=false`；`@amap` 用例只因这一项明确的外部前置缺失记录为 `NOT_RUN`。需要为同一候选形成真实高德证据时，先在仓库外准备两个权限不宽于 `0600` 的普通文件，分别只含公开 Web Key 和安全码（均不含引号），再执行：

```bash
node deploy/scripts/run-acceptance-e2e.mjs \
  --state /absolute/path/to/state.json \
  --amap-web-key-file /absolute/private/path/amap-web-key \
  --amap-security-code-file /absolute/private/path/amap-security-code
```

两个参数必须成对出现且只能接受绝对路径。wrapper 通过不跟随符号链接的同一文件描述符校验普通文件、当前用户所有权、精确 `0600` 权限、大小和 token，所以符号链接、占位值、非法 token、空文件、过宽权限或读取期间漂移都会在启动 Playwright 前失败。验证后，wrapper 在系统临时目录中创建自有 `0700` 目录和两个独占写入的 `0600` 稳定副本；子进程环境只得到稳定副本路径，不得到凭据正文或原路径。Vite 服务端从稳定副本读入内存；公开 Web Key 按 JS SDK 约定进入浏览器，安全码正文不进入浏览器、Playwright、environment、`acceptance.env`、报告或日志。成功、失败、部分创建失败或收到父进程信号时，wrapper 都会在结算前清理稳定副本和临时目录。父环境里的 `AMAP_*` 不能暗中启用该入口。配置明确启用后，脚本加载、代理、插件/Geocoder 调用、超时、异常、返回契约错误或非六位受控码都记为 `FAIL`，不得降级成 `NOT_RUN`。执行前后的干净工作树、完整候选 SHA 和运行上下文复核与普通入口完全相同。

```bash
node deploy/scripts/run-acceptance-e2e.mjs \
  --state /absolute/path/to/state.json \
  --base-url http://127.0.0.1:43174
```

`--base-url` 只用于默认回环端口被占用时选择另一个空闲回环端口。普通套件的外部地图保持明确禁用；只有上述显式双文件入口可启用真实 SDK。测试控制面包含 Mailpit 邮件查询和普通地图用例的确定性失败注入；`/api/v1` 不使用路由 mock。真实 E2E 关闭 screenshot、video、trace 和页面可访问性快照，且不得输出令牌、密码、邀请码、验证码、完整测试邮箱、位置、联系方式明文、对象键或预签名 URL。

`pnpm test:release:smoke` 是发布浏览器模拟冒烟入口，不等同于 Chrome 桌面、Android Chrome 或 iOS Safari 真机验收；执行与证据边界见[发布证据目录](../docs/release-evidence/README.md)。
