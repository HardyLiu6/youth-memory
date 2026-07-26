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
- 高德地图 JS API（仅 H5 地图渲染，通过 `platform/map` 适配层隔离）

## 目录结构

```
src/
├── api/            # 请求客户端、鉴权头、统一错误映射与按域 API
├── components/     # 无页面归属的通用展示组件
├── modules/        # 业务域（页面状态、领域组件、用例编排）
│   ├── admin/      # 后台治理
│   ├── auth/       # 注册、登录、审核状态
│   ├── classmates/  # 同学录
│   ├── food-map/   # 蹭饭地图
│   └── profile/    # 我的资料
├── pages/          # uni-app 路由入口（保持薄）
├── platform/map/   # MapRenderer 适配接口与 H5 高德实现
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

复制 `.env.example` 为 `.env` 并按需填写：

| 变量 | 说明 |
|---|---|
| `VITE_API_BASE_URL` | API 基础地址，默认 `/api/v1` |
| `API_PROXY_TARGET` | H5 开发服务器的 `/api/v1` 代理目标，默认 `http://127.0.0.1:8080`，仅服务端配置读取，不进入客户端 `import.meta.env` |
| `VITE_AMAP_WEB_KEY` | 高德地图 H5 Web Key，需配置域名/Referer 限制 |
| `VITE_AMAP_SECURITY_CODE` | 高德 JS API 安全密钥，开发环境使用；2021-12-02 后申请的 key 必填 |
| `VITE_AMAP_SERVICE_HOST` | 生产环境高德代理服务地址，用于避免在前端暴露安全密钥 |
| `VITE_AMAP_DEBUG` | 是否输出高德脚本加载调试日志，默认关闭 |

开发与生产覆盖分别见 `.env.development`、`.env.production`。

## 本地开发

```bash
pnpm install
pnpm dev:h5
```

UI 使用边界：

- Wot Design Uni：按钮、表单、弹窗、卡片、Tag 等主组件。
- uni-ui：文件选择与 uni-app 官方生态补充。
- UnoCSS：普通布局、间距、字号、圆角、阴影工具类。
- SCSS：主题变量、纸张感背景、复杂阴影、动画和组件细节覆盖。
- `ym-*`：沉淀青春档案馆业务组件。

详细规范见根目录 [`docs/frontend.md`](../docs/frontend.md)。

## 构建

```bash
pnpm build:h5
```

## 类型检查

```bash
pnpm type-check
```

## 视觉回归

首次使用或 Playwright 浏览器缓存缺失时安装 Chromium：

```bash
pnpm exec playwright install chromium
```

生成或更新个人中心、个人主页的截图基线：

```bash
pnpm test:visual:update
```

执行视觉回归：

```bash
pnpm test:visual
```

默认会自动启动 H5 开发服务。若要复用已启动的服务，可先运行 `pnpm dev:h5`，再通过 `PLAYWRIGHT_BASE_URL=http://127.0.0.1:5173 pnpm test:visual` 指定地址。

## 真实成员 E2E

真实 E2E 使用独立配置和 Chromium，不加载视觉测试的路由夹具，也不自行读取、解析或 `source` acceptance 凭据文件。正式候选必须先按 [`docs/隔离验收环境.md`](../docs/隔离验收环境.md) 启动并验证预置 acceptance 基础设施，再从仓库根目录用所有者状态桥接：

```bash
node deploy/scripts/run-acceptance-e2e.mjs \
  --state /absolute/path/to/state.json
```

桥接脚本从 `state.json` 绑定的冻结环境快照中只选择 E2E 管理员、动态 Mailpit URL 和动态 backend 代理目标；不会把 PostgreSQL、MinIO、JWT 等密钥交给 Playwright/Vite，也不会让父进程的 `E2E_API_BASE_URL`、`VITE_API_BASE_URL` 或 `VITE_API_PROXY_TARGET` 污染正式路由。Playwright/Vite 默认监听 `http://127.0.0.1:5174`；端口占用时显式指定空闲端口：

父环境仅按显式白名单继承 `PATH`、`HOME`、`TMPDIR`、`LANG`、`LC_ALL`、`TZ`，并固定设置 `CI=1`；父环境中的 `NODE_OPTIONS`、`PLAYWRIGHT_*`、`VITE_*`、任意 token/secret 和未知键均不传入。桥接在执行前后都依次复核工作树干净、当前 `HEAD` 等于候选 SHA、运行上下文完整；任一漂移都固定失败，子进程退出 `0` 也不能覆盖该结论。

父 wrapper 收到 `SIGINT`、`SIGTERM` 或 `SIGHUP` 时，只记录第一个信号并转发给 child，等待 child 结算、完成 post-check、清理临时监听器后再传播原信号。post-check 失败优先于信号传播，必须以候选漂移失败结束，不能被原信号或 child 自身退出信号覆盖。

```bash
node deploy/scripts/run-acceptance-e2e.mjs \
  --state /absolute/path/to/state.json \
  --base-url http://127.0.0.1:43174
```

PostgreSQL、MinIO、Mailpit 和 backend 均由外部 acceptance 环境预先提供；`scripts/run-real-e2e.mjs` 本身只启动 Playwright，Playwright 再启动与 `E2E_BASE_URL` 同 host/port 的本地 Vite，浏览器通过 Vite `/api/v1` 代理间接贯通真实 backend。测试只应在可重置的 acceptance 隔离环境运行。当前五条测试各自创建唯一合成成员且不依赖执行顺序：一条通过浏览器完成管理员登录、一次性邀请码创建、邮箱验证注册、待审核权限隔离、管理员审核与 ACTIVE 仪表盘跳转；第二条从相同真实准入流程开始，验证资料与八类联系方式保存、同学录默认隐藏与主动展示、公开主页脱敏、受控明文查看及服务端时限到期恢复、关闭展示后立即消失；第三条用独立真实成员验证蹭饭地图默认隐藏、城市级隐私确认与精确位置清除、城市聚合/成员筛选分页、仅阻断外部高德 SDK 后的真实城市列表回退，以及用户关闭和管理员隐藏/恢复互不覆盖；第四条使用两个独立普通 ACTIVE 成员，从真实文件选择器上传带 GPS EXIF 的 JPEG，验证服务端重编码净化、私有对象与不超过五分钟的短时授权、头像主动发布和立即关闭、PNG 替换及旧资产撤权，并拒绝伪造 MIME、扩展名错配、假图片、GIF 和超限文件；第五条验证停用邀请码无法注册且响应不可枚举，普通成员页面无法进入后台、五类读取和五类代表性写入均返回 `403/40300` 且 `data=null`，审核/地图隐藏/邀请码停用/账号停用审计只返回白名单字段和脱敏 IP，并验证账号停用后旧 JWT 在下一次 `/auth/me` 返回 `403/40301`、前端清空令牌/过期时间/Pinia 账号，后续无令牌请求返回 `401/40100`，最后恢复验收账号。只有 Mailpit 邮件查询和确定性外部地图 SDK 故障注入属于测试控制面；`/api/v1` 不做路由 mock，也不使用 MinIO 管理凭据直接验证业务结果。失败时不会保留 screenshot、video、trace 或页面可访问性快照，测试也不会输出令牌、密码、邀请码、验证码、完整测试邮箱、位置、联系方式明文、对象键或预签名 URL。

## 约定

- 权限裁决在后端，前端隐藏按钮仅做展示控制。
- 令牌、密码、邀请码、联系方式不得写入日志。
- 地图加载失败时须回退城市列表，业务不依赖特定地图 SDK。
